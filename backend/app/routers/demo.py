import json
import logging
from pathlib import Path
from fastapi import APIRouter, HTTPException
from app.config import DEMO_DIR, DEMO_CACHE_DIR
from app.models.schemas import DemoInfo

logger = logging.getLogger(__name__)
router = APIRouter()

# Demo P&ID metadata (populated when demo PDFs are added)
DEMO_PIDS: list[dict] = []


def _load_demo_registry():
    """Load demo P&ID registry from config file."""
    global DEMO_PIDS
    registry_path = DEMO_DIR / "registry.json"
    if registry_path.exists():
        DEMO_PIDS = json.loads(registry_path.read_text())
    else:
        # Create empty registry
        DEMO_PIDS = []
        registry_path.write_text("[]")


# Load on import
_load_demo_registry()


@router.get("/demos")
async def list_demos():
    """List available demo P&IDs."""
    _load_demo_registry()
    return {"demos": DEMO_PIDS}


@router.get("/demos/{demo_id}/detections")
async def get_demo_detections(demo_id: str):
    """Get cached detection results for a demo P&ID."""
    det_path = DEMO_CACHE_DIR / demo_id / "detections.json"
    if not det_path.exists():
        raise HTTPException(404, "Demo detections not found")

    detections = json.loads(det_path.read_text())
    return {"pid_id": demo_id, "elements": detections, "total_count": len(detections)}
