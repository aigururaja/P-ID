import uuid
import json
import hashlib
import logging
from pathlib import Path
from fastapi import APIRouter, UploadFile, File, HTTPException, BackgroundTasks
from app.config import UPLOAD_DIR, MAX_UPLOAD_SIZE_BYTES
from app.models.schemas import UploadResponse, StatusResponse, PidStatus
from app.services.pdf_processor import process_pdf
from app.services.legend_detector import detect_from_image

logger = logging.getLogger(__name__)
router = APIRouter()

# In-memory status tracking
_status: dict[str, dict] = {}


def _get_status(pid_id: str) -> dict:
    return _status.get(pid_id, {"status": "unknown", "message": "Not found"})


async def _process_pipeline(pid_id: str, pdf_path: Path, output_dir: Path):
    """Background task: PDF -> image -> tiles -> mock detection."""
    try:
        _status[pid_id] = {"status": "processing", "message": "Converting PDF to image..."}
        width, height, page_count = await process_pdf(pdf_path, output_dir)

        # Save metadata
        meta = {"width": width, "height": height, "page_count": page_count}
        (output_dir / "meta.json").write_text(json.dumps(meta))

        # Legend-based detection: extract symbols from legend, template match main area
        _status[pid_id] = {"status": "detecting", "message": "Analyzing P&ID elements..."}
        elements = detect_from_image(pdf_path, dpi=300, output_dir=output_dir)

        detections_data = [e.model_dump() for e in elements]
        (output_dir / "detections.json").write_text(json.dumps(detections_data, indent=2))

        _status[pid_id] = {
            "status": "complete",
            "message": f"Analysis complete! Found {len(elements)} elements.",
            "detection_count": len(elements),
        }
        logger.info(f"Processing complete for {pid_id}: {len(elements)} elements")

    except Exception as e:
        logger.exception(f"Processing failed for {pid_id}")
        _status[pid_id] = {"status": "error", "message": str(e)}


@router.post("/upload", response_model=UploadResponse)
async def upload_pid(background_tasks: BackgroundTasks, file: UploadFile = File(...)):
    """Upload a P&ID PDF for processing."""
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(400, "Only PDF files are accepted")

    content = await file.read()
    if len(content) > MAX_UPLOAD_SIZE_BYTES:
        raise HTTPException(400, f"File too large. Max {MAX_UPLOAD_SIZE_BYTES // (1024*1024)}MB")

    pid_id = str(uuid.uuid4())
    output_dir = UPLOAD_DIR / pid_id
    output_dir.mkdir(parents=True, exist_ok=True)

    pdf_path = output_dir / "original.pdf"
    pdf_path.write_bytes(content)
    (output_dir / "filename.txt").write_text(file.filename)

    _status[pid_id] = {"status": "uploading", "message": "Upload received. Processing..."}
    background_tasks.add_task(_process_pipeline, pid_id, pdf_path, output_dir)

    return UploadResponse(pid_id=pid_id, status=PidStatus.PROCESSING, message="Processing started")


@router.get("/status/{pid_id}", response_model=StatusResponse)
async def get_status(pid_id: str):
    """Get processing status for a P&ID."""
    if pid_id in _status:
        s = _status[pid_id]
        return StatusResponse(
            pid_id=pid_id,
            status=PidStatus(s["status"]),
            message=s["message"],
            detection_count=s.get("detection_count"),
        )

    output_dir = UPLOAD_DIR / pid_id
    detections_path = output_dir / "detections.json"
    if detections_path.exists():
        detections = json.loads(detections_path.read_text())
        return StatusResponse(
            pid_id=pid_id,
            status=PidStatus.COMPLETE,
            message="Detection complete.",
            detection_count=len(detections),
        )

    raise HTTPException(404, "P&ID not found")
