from pydantic import BaseModel
from typing import Optional
from enum import Enum


class ElementType(str, Enum):
    VALVE = "valve"
    INSTRUMENT = "instrument"
    EQUIPMENT = "equipment"
    LINE = "line"
    TEXT = "text"
    CONTROL_LOGIC = "control_logic"
    NOTE = "note"
    LEGEND = "legend"
    LEGEND_ITEM = "legend_item"


ELEMENT_COLORS = {
    ElementType.VALVE: "#E74C3C",
    ElementType.INSTRUMENT: "#3498DB",
    ElementType.EQUIPMENT: "#2ECC71",
    ElementType.LINE: "#E67E22",
    ElementType.TEXT: "#9B59B6",
    ElementType.CONTROL_LOGIC: "#1ABC9C",
    ElementType.NOTE: "#95A5A6",
    ElementType.LEGEND: "#FF4444",
    ElementType.LEGEND_ITEM: "#00CC88",
}


class BBox(BaseModel):
    x: float
    y: float
    w: float
    h: float
    angle: float = 0  # rotation in degrees (0, 90, 180, 270 typical)


class DetectionElement(BaseModel):
    id: str
    type: ElementType
    subtype: Optional[str] = None
    tag: Optional[str] = None
    confidence: float
    bbox: BBox
    description: Optional[str] = None
    corrected: bool = False
    corrected_by_human: bool = False


class PidStatus(str, Enum):
    UPLOADING = "uploading"
    PROCESSING = "processing"
    DETECTING = "detecting"
    COMPLETE = "complete"
    ERROR = "error"


class PidInfo(BaseModel):
    id: str
    filename: str
    status: PidStatus
    width: Optional[int] = None
    height: Optional[int] = None
    page_count: int = 1
    is_demo: bool = False


class DetectionResponse(BaseModel):
    pid_id: str
    elements: list[DetectionElement]
    total_count: int


class UploadResponse(BaseModel):
    pid_id: str
    status: PidStatus
    message: str


class StatusResponse(BaseModel):
    pid_id: str
    status: PidStatus
    message: str
    detection_count: Optional[int] = None


class CorrectionRequest(BaseModel):
    detection_id: Optional[str] = None
    action: str  # "edit", "add", "delete"
    original_data: Optional[dict] = None
    corrected_data: Optional[dict] = None


class QueryRequest(BaseModel):
    question: str


class QueryResponse(BaseModel):
    answer: str
    highlighted_elements: list[str] = []  # element IDs to highlight


class DemoInfo(BaseModel):
    id: str
    name: str
    description: str
    complexity: str  # "Low", "Medium", "High"
    thumbnail_url: str
