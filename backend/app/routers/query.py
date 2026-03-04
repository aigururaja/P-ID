import json
import logging
from fastapi import APIRouter, HTTPException
from app.config import UPLOAD_DIR, DEMO_CACHE_DIR
from app.models.schemas import QueryRequest, QueryResponse, DetectionElement
from app.services.mock_query_engine import mock_query

logger = logging.getLogger(__name__)
router = APIRouter()


@router.post("/query/{pid_id}", response_model=QueryResponse)
async def ask_question(pid_id: str, req: QueryRequest):
    """Ask a natural language question about a P&ID."""
    det_path = UPLOAD_DIR / pid_id / "detections.json"
    if not det_path.exists():
        det_path = DEMO_CACHE_DIR / pid_id / "detections.json"
    if not det_path.exists():
        raise HTTPException(404, "P&ID not found")

    elements = [DetectionElement(**d) for d in json.loads(det_path.read_text())]
    answer, highlighted_ids = mock_query(req.question, elements)
    return QueryResponse(answer=answer, highlighted_elements=highlighted_ids)
