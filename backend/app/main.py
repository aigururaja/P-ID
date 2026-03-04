import logging
from fastapi import FastAPI, Request
from fastapi.responses import Response as FastAPIResponse
from starlette.middleware.base import BaseHTTPMiddleware
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from app.config import CORS_ORIGINS, UPLOAD_DIR, DEMO_CACHE_DIR
from app.routers import upload, detection, corrections, query, export, demo

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)

app = FastAPI(
    title="PIDx API",
    description="AI-Powered P&ID Digitization",
    version="1.0.0",
)


class DziMimeMiddleware(BaseHTTPMiddleware):
    """Ensure .dzi files are served as application/xml for OpenSeadragon."""

    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        if request.url.path.endswith(".dzi"):
            response.headers["content-type"] = "application/xml"
        return response


# Middleware order: added last = outermost (runs first)
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(DziMimeMiddleware)

# Mount tile directories for OpenSeadragon
app.mount("/tiles/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="upload_tiles")
app.mount("/tiles/demos", StaticFiles(directory=str(DEMO_CACHE_DIR)), name="demo_tiles")

# API routers
app.include_router(upload.router, prefix="/api", tags=["Upload"])
app.include_router(detection.router, prefix="/api", tags=["Detection"])
app.include_router(corrections.router, prefix="/api", tags=["Corrections"])
app.include_router(query.router, prefix="/api", tags=["Query"])
app.include_router(export.router, prefix="/api", tags=["Export"])
app.include_router(demo.router, prefix="/api", tags=["Demo"])


@app.get("/api/health")
async def health():
    return {"status": "ok", "service": "PIDx API"}
