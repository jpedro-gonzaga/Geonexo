from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from geonexo.data import load_waid_sample
from geonexo.model import SmallDenoiser

from server.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def mock_runtime(monkeypatch):
    monkeypatch.setattr(app.state, "wells", {}, raising=False)
    monkeypatch.setattr(app.state, "model", None, raising=False)
    monkeypatch.setattr(app.state, "model_revision", "test-weights", raising=False)


def test_lab_compares_same_mask_without_changing_measured_values():
    path = Path(__file__).resolve().parents[1] / "backend/data/samples/tatu22_amp_sample.csv"
    well = load_waid_sample(path, "tatu22")
    app.state.wells = {"tatu22": well}
    app.state.model = SmallDenoiser().cpu()
    response = client.post("/api/v1/workspace/inspect", json={"well_id": "tatu22", "mode": "lab", "row_count": 32})
    assert response.status_code == 200
    data = response.json()
    hidden = np.array(data["artificial_mask"])
    assert hidden.any()
    np.testing.assert_array_equal(np.array(data["reconstruction"])[~hidden], well.values[:32][~hidden])
    assert data["metrics"]["baseline"]["pixels"] == data["metrics"]["model"]["pixels"] == hidden.sum()


def test_csv_natural_gap_has_no_ground_truth_metrics_or_session_storage():
    app.state.model = SmallDenoiser().cpu()
    header = ";".join(["DEPTH", *(f"IMG_AMP[{column}]" for column in range(180))])
    rows = [";".join([str(index), *(["-9999"] + ["20"] * 179)]) for index in range(8)]
    response = client.post(
        "/api/v1/workspace/csv?well_id=local&mode=natural&row_count=8",
        headers={"X-GeoNexo-Well": "Meu%20po%C3%A7o"},
        content="\n".join([header, *rows]).encode(),
    )
    assert response.status_code == 200
    data = response.json()
    assert data["well_name"] == "Meu poço"
    assert response.headers["Cache-Control"] == "no-store"
    assert data["reference"] is None and data["metrics"] is None
    assert data["input"][0][0] is None
    assert data["natural_missing_mask"][0][0]
    assert "local" not in getattr(app.state, "wells", {})


def test_csv_rejects_wrong_header():
    response = client.post("/api/v1/workspace/csv?well_id=local", headers={"X-GeoNexo-Well": "Po%C3%A7o"}, content=b"wrong\n")
    assert response.status_code == 422


def test_csv_can_open_an_initial_interval_with_only_missing_values():
    header = ";".join(["DEPTH", *(f"IMG_AMP[{column}]" for column in range(180))])
    rows = [";".join([str(index), *([str(-9999 if index < 8 else 30)] * 180)]) for index in range(16)]
    response = client.post(
        "/api/v1/workspace/csv?well_id=local&row_count=8",
        headers={"X-GeoNexo-Well": "Po%C3%A7o"},
        content="\n".join([header, *rows]).encode(),
    )
    assert response.status_code == 200
    assert response.json()["counts"]["measured"] == 0


def test_lab_does_not_count_natural_gaps_as_abstentions():
    app.state.model = SmallDenoiser().cpu()
    header = ";".join(["DEPTH", *(f"IMG_AMP[{column}]" for column in range(180))])
    rows = [";".join([str(index), *([str(-9999 if index < 4 else 30)] * 180)]) for index in range(12)]
    response = client.post(
        "/api/v1/workspace/csv?well_id=local&row_count=12&mode=lab&threshold=1",
        headers={"X-GeoNexo-Well": "Po%C3%A7o"},
        content="\n".join([header, *rows]).encode(),
    )
    assert response.status_code == 200
    data = response.json()
    assert data["counts"]["coverage_gap_percent"] == 100
    assert data["counts"]["open"] == data["counts"]["missing"] - data["counts"]["accepted"] == 720
    assert all(region["category"] != "abstained" for region in data["regions"])


def test_unknown_catalog_well_is_rejected():
    app.state.wells = {}
    response = client.post("/api/v1/workspace/inspect", json={"well_id": "missing"})
    assert response.status_code == 404
