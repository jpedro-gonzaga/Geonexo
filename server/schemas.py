from typing import Literal

from pydantic import BaseModel, Field

Mode = Literal["observe", "natural", "lab"]
Matrix = list[list[float | None]]
Mask = list[list[bool]]


class InspectionOptions(BaseModel):
    well_id: str = Field(min_length=1, max_length=64)
    mode: Mode = "observe"
    row_start: int = Field(default=0, ge=0)
    row_count: int = Field(default=64, ge=8, le=256)
    threshold: float = Field(default=0.08, ge=0, le=1)
    mask_type: Literal["blocks", "stripes", "scattered"] = "blocks"
    mask_fraction: float = Field(default=0.18, ge=0.01, le=0.5)
    seed: int = Field(default=7, ge=0, le=2**31 - 1)


class CsvOptions(InspectionOptions):
    sentinel: float = Field(default=-9999, allow_inf_nan=False)
    amplitude_unit: Literal["não informada", "dB"] = "não informada"


class ChatPrompt(BaseModel):
    well_id: str = Field(min_length=1, max_length=64)
    intent: Literal["interval", "uncertainty", "review"]


class Region(BaseModel):
    region_id: str
    label: str
    category: Literal["missing", "abstained", "local_deviation"]
    depth_from: float
    depth_to: float
    azimuth_from: int
    azimuth_to: int
    score: float | None
    pixels: int | None


class Measurements(BaseModel):
    mae: float
    rmse: float
    ssim_global_approx: float
    pixels: int


class ValidationMetrics(BaseModel):
    baseline: Measurements
    model: Measurements


class IntegrityCounts(BaseModel):
    total: int
    measured: int
    missing: int
    produced: int
    accepted: int
    open: int
    missing_image_percent: float
    coverage_gap_percent: float | None
    measured_image_percent: float


class InspectionResponse(BaseModel):
    well_id: str
    well_name: str
    rows: int
    source: str
    depth_unit: str
    value_unit: str
    row_start: int
    depth: list[float]
    columns: int
    original: Matrix
    input: Matrix
    prediction: Matrix | None
    reconstruction: Matrix | None
    reference: Matrix | None
    baseline: Matrix | None
    artificial_mask: Mask | None
    natural_missing_mask: Mask
    uncertainty: list[list[float]] | None
    metrics: ValidationMetrics | None
    latency_ms: float | None
    regions: list[Region]
    mode: Mode
    counts: IntegrityCounts
    settings: InspectionOptions
    waid_revision: str | None
    model_revision: str | None
