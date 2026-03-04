import json
import uuid
import logging
from fastapi import APIRouter, HTTPException
from app.config import UPLOAD_DIR
from app.models.schemas import CorrectionRequest

logger = logging.getLogger(__name__)
router = APIRouter()


@router.post("/corrections/{pid_id}")
async def save_correction(pid_id: str, correction: CorrectionRequest):
    """Save a user correction to a detection."""
    output_dir = UPLOAD_DIR / pid_id
    det_path = output_dir / "detections.json"
    if not det_path.exists():
        raise HTTPException(404, "P&ID not found")

    detections = json.loads(det_path.read_text())

    if correction.action == "edit" and correction.detection_id:
        for d in detections:
            if d["id"] == correction.detection_id and correction.corrected_data:
                d.update(correction.corrected_data)
                d["corrected"] = True
                d["corrected_by_human"] = True
                break

    elif correction.action == "add" and correction.corrected_data:
        new_elem = correction.corrected_data
        new_elem["id"] = str(uuid.uuid4())
        new_elem["corrected"] = True
        new_elem["corrected_by_human"] = True
        new_elem["confidence"] = 1.0
        detections.append(new_elem)

    elif correction.action == "delete" and correction.detection_id:
        detections = [d for d in detections if d["id"] != correction.detection_id]

    # Save updated detections
    det_path.write_text(json.dumps(detections, indent=2))

    # Save correction record
    corrections_path = output_dir / "corrections.json"
    corrections = []
    if corrections_path.exists():
        corrections = json.loads(corrections_path.read_text())
    corrections.append({
        "id": str(uuid.uuid4()),
        "detection_id": correction.detection_id,
        "action": correction.action,
        "original_data": correction.original_data,
        "corrected_data": correction.corrected_data,
    })
    corrections_path.write_text(json.dumps(corrections, indent=2))

    return {"status": "saved", "detection_count": len(detections)}
