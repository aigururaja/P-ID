import fitz  # PyMuPDF
import logging
from pathlib import Path
from PIL import Image
from app.config import PDF_DPI, TILE_SIZE, TILE_OVERLAP, TILE_FORMAT, TILE_QUALITY

logger = logging.getLogger(__name__)


def render_pdf_to_image(pdf_path: Path, output_dir: Path, dpi: int = PDF_DPI) -> tuple[Path, int, int, int]:
    """Convert first page of PDF to high-res PNG. Returns (image_path, width, height, page_count)."""
    doc = fitz.open(str(pdf_path))
    page_count = len(doc)
    page = doc[0]

    # Render at high DPI for quality
    zoom = dpi / 72.0
    mat = fitz.Matrix(zoom, zoom)
    pix = page.get_pixmap(matrix=mat, alpha=False)

    img_path = output_dir / "full.png"
    pix.save(str(img_path))

    width, height = pix.width, pix.height
    doc.close()

    logger.info(f"Rendered PDF to {width}x{height} PNG at {dpi} DPI")
    return img_path, width, height, page_count


def generate_dzi_tiles(image_path: Path, output_dir: Path) -> Path:
    """Generate Deep Zoom Image (DZI) tiles from a high-res image.
    Uses Pillow-based tiling (no pyvips dependency).
    Returns path to the .dzi file.
    """
    tiles_dir = output_dir / "tiles"
    tiles_dir.mkdir(parents=True, exist_ok=True)

    img = Image.open(str(image_path))
    width, height = img.size

    # Write DZI XML descriptor
    # OpenSeadragon uses Format value as file extension, so use "jpg" not "jpeg"
    fmt = "jpg" if TILE_FORMAT == "jpeg" else TILE_FORMAT
    dzi_path = tiles_dir / "output.dzi"
    dzi_xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<Image xmlns="http://schemas.microsoft.com/deepzoom/2008"
       Format="{fmt}"
       Overlap="{TILE_OVERLAP}"
       TileSize="{TILE_SIZE}">
    <Size Width="{width}" Height="{height}"/>
</Image>"""
    dzi_path.write_text(dzi_xml)

    # Generate tile pyramid
    files_dir = tiles_dir / "output_files"
    files_dir.mkdir(exist_ok=True)

    # Calculate max level
    import math
    max_dim = max(width, height)
    max_level = math.ceil(math.log2(max_dim)) if max_dim > 0 else 0

    # Generate each level
    current_img = img.copy()
    for level in range(max_level, -1, -1):
        level_dir = files_dir / str(level)
        level_dir.mkdir(exist_ok=True)

        lw, lh = current_img.size

        # Generate tiles for this level
        cols = math.ceil(lw / TILE_SIZE)
        rows = math.ceil(lh / TILE_SIZE)

        for col in range(cols):
            for row in range(rows):
                # Calculate tile bounds with overlap
                x = col * TILE_SIZE
                y = row * TILE_SIZE
                x2 = min(x + TILE_SIZE + (TILE_OVERLAP if col < cols - 1 else 0), lw)
                y2 = min(y + TILE_SIZE + (TILE_OVERLAP if row < rows - 1 else 0), lh)

                # Add left/top overlap for non-edge tiles
                if col > 0:
                    x = max(x - TILE_OVERLAP, 0)
                if row > 0:
                    y = max(y - TILE_OVERLAP, 0)

                tile = current_img.crop((x, y, x2, y2))
                tile_path = level_dir / f"{col}_{row}.{fmt}"
                if fmt == "jpg":
                    tile = tile.convert("RGB")  # JPEG doesn't support RGBA
                    tile.save(str(tile_path), "JPEG", quality=TILE_QUALITY, optimize=True)
                else:
                    tile.save(str(tile_path), "PNG")

        # Scale down for next level
        if level > 0:
            new_w = max(1, lw // 2)
            new_h = max(1, lh // 2)
            current_img = current_img.resize((new_w, new_h), Image.LANCZOS)

    current_img.close()
    img.close()

    logger.info(f"Generated DZI tiles: {max_level + 1} levels at {tiles_dir}")
    return dzi_path


async def process_pdf(pdf_path: Path, output_dir: Path) -> tuple[int, int, int]:
    """Full pipeline: PDF → PNG → DZI tiles. Returns (width, height, page_count)."""
    output_dir.mkdir(parents=True, exist_ok=True)

    # Step 1: Render PDF to high-res image
    img_path, width, height, page_count = render_pdf_to_image(pdf_path, output_dir)

    # Step 2: Generate DZI tiles
    generate_dzi_tiles(img_path, output_dir)

    return width, height, page_count
