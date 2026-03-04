import json
import logging
from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from app.config import UPLOAD_DIR, DEMO_CACHE_DIR
from app.models.schemas import DetectionElement
from app.services.exporter import EXPORT_GENERATORS

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("/export/{pid_id}/{list_type}")
async def export_list(pid_id: str, list_type: str):
    """Export a list (equipment, valves, instruments, lines) as CSV."""
    if list_type not in EXPORT_GENERATORS:
        raise HTTPException(400, f"Invalid list type. Choose from: {list(EXPORT_GENERATORS.keys())}")

    # Find detections
    det_path = UPLOAD_DIR / pid_id / "detections.json"
    if not det_path.exists():
        det_path = DEMO_CACHE_DIR / pid_id / "detections.json"
    if not det_path.exists():
        raise HTTPException(404, "Detections not found")

    elements = [DetectionElement(**d) for d in json.loads(det_path.read_text())]
    csv_content = EXPORT_GENERATORS[list_type](elements)

    return StreamingResponse(
        iter([csv_content]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={list_type}_{pid_id[:8]}.csv"},
    )
