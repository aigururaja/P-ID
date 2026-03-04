"""One-time script to prepare demo P&ID data.
Run: cd backend && python prepare_demos.py
"""
import sys
import json
import hashlib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from app.services.pdf_processor import process_pdf
from app.services.legend_detector import detect_from_image
from app.config import DEMO_DIR, DEMO_CACHE_DIR
import asyncio

# Add demo PDFs here with metadata
DEMOS = [
    {"file": "demo1.pdf", "name": "Process Unit A-101", "description": "Compressor Station with Cooling Loop", "complexity": "High"},
    {"file": "demo2.pdf", "name": "Tank Farm TF-200", "description": "Storage Tanks with Transfer Pumps", "complexity": "Medium"},
    {"file": "demo3.pdf", "name": "Heat Recovery HR-050", "description": "Shell & Tube Exchanger Network", "complexity": "High"},
    {"file": "demo4.pdf", "name": "Utility System U-300", "description": "Steam and Condensate Distribution", "complexity": "Low"},
]


async def main():
    registry = []

    for demo in DEMOS:
        pdf_path = DEMO_DIR / demo["file"]
        if not pdf_path.exists():
            print(f"  Skipping {demo['file']} -- not found in {DEMO_DIR}")
            continue

        demo_id = hashlib.md5(demo["file"].encode()).hexdigest()[:12]
        output_dir = DEMO_CACHE_DIR / demo_id
        output_dir.mkdir(parents=True, exist_ok=True)

        print(f"Processing {demo['file']} -> {demo_id}...")
        width, height, page_count = await process_pdf(pdf_path, output_dir)

        print(f"  Running legend-based detection...")
        elements = detect_from_image(pdf_path, dpi=300, output_dir=output_dir)

        det_data = [e.model_dump() for e in elements]
        (output_dir / "detections.json").write_text(json.dumps(det_data, indent=2))
        (output_dir / "meta.json").write_text(json.dumps({
            "width": width, "height": height, "page_count": page_count
        }))

        # Use a mid-level tile as thumbnail
        registry.append({
            "id": demo_id,
            "name": demo["name"],
            "description": demo["description"],
            "complexity": demo["complexity"],
            "thumbnail_url": f"/tiles/demos/{demo_id}/tiles/output_files/8/0_0.jpg",
        })
        print(f"  -> {len(elements)} elements, {width}x{height}")

    (DEMO_DIR / "registry.json").write_text(json.dumps(registry, indent=2))
    print(f"\nRegistry saved with {len(registry)} demos")


if __name__ == "__main__":
    asyncio.run(main())
