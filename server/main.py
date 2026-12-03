"""React workspace routes over the pinned GeoNexo Python engine."""

import mimetypes
import os
from functools import lru_cache
from pathlib import Path
from threading import Lock
from typing import Annotated
from urllib.parse import unquote

import httpx
import numpy as np
from fastapi import APIRouter, Header, HTTPException, Query, Request, Response
from starlette.concurrency import run_in_threadpool
from starlette.staticfiles import StaticFiles

from server.schemas import ChatPrompt, CsvOptions, InspectionOptions, InspectionResponse

# Resolve data and model caches independently of the working directory.
ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault("GEONEXO_SAMPLE_DIR", str(ROOT / "backend/data/samples"))
os.environ.setdefault("GEONEXO_MODEL_PATH", str(ROOT / "backend/models/geonexo_cnn_v1.pt"))
os.environ.setdefault("GEONEXO_HF_CACHE_DIR", str(ROOT / ".cache/huggingface"))
os.environ.setdefault("GEONEXO_MODEL_REVISION", "c18d1a24d48373c64ee9c64f471e9a3510178787")
os.environ.setdefault("OMP_NUM_THREADS", "1")

from app.main import app, bounded_values, get_well
from geonexo.data import WAID_REVISION, WellImage, load_natural_gap_example, parse_imported_csv
from geonexo.inspection import inspection_candidates, integrity_counts
from geonexo.service import analyze_interval, evaluate_interval, json_array, review_lab_result


router = APIRouter(prefix="/api/v1/workspace", tags=["workspace"])
inference_lock = Lock()
MAX_CSV_SIZE = 12 * 1024 * 1024
NATURAL_ID = "antilope37-amp09"


@lru_cache(maxsize=1)
def natural_example() -> WellImage:
    return load_natural_gap_example(ROOT / ".cache/waid")


@router.get("/config")
def config():
    return {
        "gemini": bool(os.getenv("GEMINI_API_KEY")),
        "gemini_model": os.getenv("GEMINI_MODEL", "gemini-3.1-flash-lite"),
        "waid_revision": WAID_REVISION,
        "model_revision": app.state.model_revision,
    }


def inspect(well: WellImage, options: InspectionOptions, model):
    depth, values = bounded_values(well, options.row_start, options.row_count)
    missing = ~np.isfinite(values)
    if options.mode != "observe" and missing.all():
        raise HTTPException(422, "O intervalo não tem medições para contextualizar a análise.")
    if options.mode != "observe" and model is None:
        raise HTTPException(503, "CNN v1 indisponível. Confira os pesos do modelo no servidor.")
    if options.mode == "natural" and not missing.any():
        raise HTTPException(422, "Este intervalo não contém lacunas naturais. Use uma máscara simulada para validar.")

    original = json_array(values)
    source_input = original
    reconstructed = None
    raw_prediction = None
    baseline = None
    reference = None
    artificial = None
    metrics = None
    uncertainty = None
    latency = None
    if options.mode == "lab":
        with inference_lock:
            lab = evaluate_interval(well, model, depth, values, options.row_start,
                                    options.mask_type, options.mask_fraction, options.seed)
        reviewed = review_lab_result(lab, options.threshold)
        source_input = lab["masked"]
        reconstructed, raw_prediction = reviewed["reconstruction"], lab["model"]
        artificial, baseline, reference = lab["artificial_mask"], lab["baseline"], lab["reference"]
        metrics, uncertainty, latency = lab["metrics"], lab["uncertainty_score"], lab["inference_ms"]
    elif options.mode == "natural":
        with inference_lock:
            result = analyze_interval(well, model, depth, values, options.row_start, 1.0e9, options.seed)
        reviewed = review_lab_result({
            "masked": original, "model": result["reconstruction"], "uncertainty_score": result["uncertainty_score"],
        }, options.threshold)
        reconstructed, raw_prediction = reviewed["reconstruction"], result["reconstruction"]
        uncertainty, latency = result["uncertainty_score"], result["inference_ms"]

    if options.mode == "lab":
        # Compare methods over the artificial mask and leave original gaps visible.
        for row, column in zip(*np.where(missing)):
            reconstructed[row][column] = raw_prediction[row][column] = baseline[row][column] = None

    candidate_result = reconstructed
    counts = integrity_counts(source_input, raw_prediction, reconstructed)
    if artificial is not None:
        # Original gaps stay open but are outside the Lab's evaluation and abstention policy.
        candidate_result = np.asarray(reconstructed, dtype=float)
        candidate_result[missing] = 0
        counts["coverage_gap_percent"] = 100 * counts["accepted"] / np.count_nonzero(artificial)
    regions, _ = inspection_candidates(source_input, depth, candidate_result, processed=reconstructed is not None)
    return {
        "well_id": options.well_id, "well_name": f"{well.well_name} · AMP09" if options.well_id == NATURAL_ID else well.well_name,
        "rows": len(well.depth),
        "source": well.source, "depth_unit": well.depth_unit, "value_unit": well.value_unit,
        "row_start": options.row_start, "depth": depth.tolist(), "columns": values.shape[1],
        "original": original, "input": source_input, "prediction": raw_prediction, "reconstruction": reconstructed,
        "reference": reference, "baseline": baseline, "artificial_mask": artificial,
        "natural_missing_mask": missing.tolist(), "uncertainty": uncertainty, "metrics": metrics,
        "latency_ms": latency, "regions": regions, "mode": options.mode,
        "counts": counts,
        "settings": options.model_dump(), "waid_revision": WAID_REVISION if well.source.startswith("Petrobras") else None,
        "model_revision": app.state.model_revision if reconstructed is not None else None,
    }


def inspect_or_422(well, options, model):
    try:
        return inspect(well, options, model)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@router.post("/inspect", response_model=InspectionResponse)
def inspect_catalog(options: InspectionOptions, request: Request):
    if options.well_id == NATURAL_ID:
        try:
            well = natural_example()
        except (OSError, ValueError) as exc:
            raise HTTPException(503, "Não foi possível carregar o recorte WAID AMP09.") from exc
    else:
        well = get_well(options.well_id, request)
    return inspect_or_422(well, options, request.app.state.model)


@router.post("/csv", response_model=InspectionResponse)
async def inspect_csv(
    options: Annotated[CsvOptions, Query()], request: Request, response: Response,
    encoded_name: Annotated[str, Header(alias="X-GeoNexo-Well", max_length=720)],
):
    response.headers["Cache-Control"] = "no-store"
    content = bytearray()
    async for chunk in request.stream():
        if len(content) + len(chunk) > MAX_CSV_SIZE:
            raise HTTPException(413, "O CSV deve ter até 12 MiB.")
        content.extend(chunk)
    return await run_in_threadpool(inspect_import, content, unquote(encoded_name), options, request.app.state.model)


def inspect_import(content, well_name, options, model):
    try:
        well = parse_imported_csv(bytes(content), options.well_id, well_name,
                                  (options.sentinel,), options.amplitude_unit)
        if np.isinf(well.values).any():
            raise ValueError("Há valores fora da faixa numérica da matriz acústica.")
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return inspect_or_422(well, options, model)


@router.post("/assistant")
def ask_gemini(prompt: ChatPrompt, request: Request):
    if prompt.well_id != NATURAL_ID:
        get_well(prompt.well_id, request)
    key = os.getenv("GEMINI_API_KEY")
    if not key:
        raise HTTPException(503, "Gemini indisponível neste ambiente.")
    topics = {
        "interval": "como ler profundidade e índice de azimute em uma imagem acústica desenrolada",
        "uncertainty": "por que divergência MC Dropout não é probabilidade de erro e como interpretar abstenção",
        "review": "como revisar uma região acústica marcada, evitando diagnóstico automático",
    }
    user_prompt = (
        f"Explique {topics[prompt.intent]} em até 100 palavras em português brasileiro. "
        "Contexto público: Petrobras WAID e GeoNexo CNN v1 experimental. "
        "Não cite números, não afirme ter visto os dados e não formule diagnóstico."
    )
    try:
        response = httpx.post(
            "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
            headers={"Authorization": f"Bearer {key}"},
            json={"model": os.getenv("GEMINI_MODEL", "gemini-3.1-flash-lite"),
                  "messages": [{"role": "user", "content": user_prompt}], "max_tokens": 400},
            timeout=15,
        )
        response.raise_for_status()
        answer = response.json()["choices"][0]["message"]["content"]
        if not isinstance(answer, str) or not answer.strip():
            raise ValueError("Resposta vazia")
    except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as exc:
        raise HTTPException(503, "Gemini indisponível. Consulte a síntese local.") from exc
    return {"answer": answer}


app.include_router(router)
frontend_dist = ROOT / "frontend/dist"
if (frontend_dist / "index.html").is_file():
    mimetypes.add_type("image/webp", ".webp")
    app.mount("/", StaticFiles(directory=frontend_dist, html=True), name="workspace-ui")
