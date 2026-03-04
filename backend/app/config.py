from pathlib import Path

# Paths
BASE_DIR = Path(__file__).resolve().parent.parent
UPLOAD_DIR = BASE_DIR / "uploads"
DEMO_DIR = BASE_DIR / "demo_pids"
DEMO_CACHE_DIR = DEMO_DIR / "cache"

# Ensure directories exist
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
DEMO_DIR.mkdir(parents=True, exist_ok=True)
DEMO_CACHE_DIR.mkdir(parents=True, exist_ok=True)

# Upload limits
MAX_UPLOAD_SIZE_MB = 50
MAX_UPLOAD_SIZE_BYTES = MAX_UPLOAD_SIZE_MB * 1024 * 1024

# PDF rendering
PDF_DPI = 150  # Screen-quality render (300 only needed for AI detection)
TILE_SIZE = 254  # OpenSeadragon DZI tile size
TILE_OVERLAP = 1  # DZI overlap
TILE_FORMAT = "jpeg"  # jpeg for smaller files, png for lossless
TILE_QUALITY = 75  # JPEG quality (1-100)

# Server
CORS_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173"]
