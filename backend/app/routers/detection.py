import json
import logging
import uuid
from pathlib import Path
from pydantic import BaseModel
from typing import Optional
from fastapi import APIRouter, HTTPException
from app.config import UPLOAD_DIR, DEMO_DIR, DEMO_CACHE_DIR
from app.models.schemas import DetectionElement, DetectionResponse, BBox

logger = logging.getLogger(__name__)
router = APIRouter()


def _load_detections(pid_id: str) -> list[DetectionElement]:
    """Load detections from file."""
    det_path = UPLOAD_DIR / pid_id / "detections.json"
    if not det_path.exists():
        det_path = DEMO_CACHE_DIR / pid_id / "detections.json"
    if not det_path.exists():
        raise HTTPException(404, "Detections not found")

    raw = json.loads(det_path.read_text())
    return [DetectionElement(**d) for d in raw]


def _find_pdf(pid_id: str) -> Path:
    """Find the source PDF for a pid_id."""
    # Check uploads
    upload_pdf = UPLOAD_DIR / pid_id / "original.pdf"
    if upload_pdf.exists():
        return upload_pdf
    upload_pdf = UPLOAD_DIR / pid_id / "source.pdf"
    if upload_pdf.exists():
        return upload_pdf
    # Check demo registry
    registry_path = DEMO_DIR / "registry.json"
    if registry_path.exists():
        registry = json.loads(registry_path.read_text())
        for demo in registry:
            if demo["id"] == pid_id:
                pdf_path = DEMO_DIR / demo.get("source_pdf", f"{pid_id}.pdf")
                if pdf_path.exists():
                    return pdf_path
    # Fallback: look for any PDF in demo_pids
    for f in DEMO_DIR.glob("*.pdf"):
        return f
    raise HTTPException(404, "Source PDF not found")


def _remove_text(gray, dpi=300):
    """Remove text regions from a grayscale P&ID image for cleaner symbol detection.

    Text characters are small, cluster horizontally, and have consistent height.
    Symbols are larger, more complex shapes. This function:
    1. Binarizes to find dark ink
    2. Dilates horizontally to merge characters into text blocks
    3. Identifies text-like connected components by height + aspect ratio
    4. Whites out those regions

    Returns: (cleaned_gray, text_pixel_count)
    """
    import cv2
    import numpy as np

    h, w = gray.shape
    _, binary = cv2.threshold(gray, 200, 255, cv2.THRESH_BINARY_INV)

    # Dilate horizontally to merge text characters into text blocks.
    # At 300 DPI, inter-character spacing is ~3-8px. Bridge with ~15px kernel.
    char_gap = max(10, int(dpi * 0.05))
    h_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (char_gap, 1))
    dilated = cv2.dilate(binary, h_kernel, iterations=2)

    # Slight vertical dilation to merge subscripts, line breaks in tags
    v_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (1, 3))
    dilated = cv2.dilate(dilated, v_kernel, iterations=1)

    n_labels, labels, stats, _ = cv2.connectedComponentsWithStats(dilated)

    # Text height range at 300 DPI:
    # 8pt = 33px, 10pt = 42px, 12pt = 50px, 14pt = 58px
    min_text_h = max(8, int(dpi * 0.03))   # ~9px
    max_text_h = int(dpi * 0.22)            # ~66px

    text_mask = np.zeros((h, w), dtype=np.uint8)
    for i in range(1, n_labels):
        cx = stats[i, cv2.CC_STAT_LEFT]
        cy = stats[i, cv2.CC_STAT_TOP]
        cw = stats[i, cv2.CC_STAT_WIDTH]
        ch = stats[i, cv2.CC_STAT_HEIGHT]

        # Text blocks: within text height range, wider than tall (reads L-to-R)
        if min_text_h <= ch <= max_text_h and cw >= ch * 0.8:
            # Pad slightly to catch anti-aliased edges
            pad = 4
            x1, y1 = max(0, cx - pad), max(0, cy - pad)
            x2, y2 = min(w, cx + cw + pad), min(h, cy + ch + pad)
            text_mask[y1:y2, x1:x2] = 255

    cleaned = gray.copy()
    text_px = int(np.count_nonzero(text_mask))
    cleaned[text_mask > 0] = 255

    return cleaned, text_px


def _detect_valve_state(template_gray, region_gray):
    """Detect if a valve is normally open (outline) or normally closed (filled).

    Compares dark pixel density between the legend template and the matched
    region on the drawing. Normally closed valves have filled/shaded triangles,
    resulting in a significantly higher dark-pixel ratio.

    Returns: (state_str, template_ratio, region_ratio)
    """
    import cv2
    import numpy as np

    _, tmpl_bin = cv2.threshold(template_gray, 200, 255, cv2.THRESH_BINARY_INV)
    _, region_bin = cv2.threshold(region_gray, 200, 255, cv2.THRESH_BINARY_INV)

    tmpl_ratio = np.count_nonzero(tmpl_bin) / max(1, tmpl_bin.size)
    region_ratio = np.count_nonzero(region_bin) / max(1, region_bin.size)

    # If the matched region is significantly more filled than the template,
    # the triangles are shaded → normally closed.
    # Threshold: region must have >50% more dark pixels AND absolute ratio > 0.25
    if region_ratio > tmpl_ratio * 1.5 and region_ratio > 0.25:
        return "N.C.", tmpl_ratio, region_ratio
    return "N.O.", tmpl_ratio, region_ratio


class AddElementRequest(BaseModel):
    bbox: BBox  # normalized 0-1 rectangle drawn around the undetected symbol
    element_type: str = "valve"  # filter templates by category
    template_name: Optional[str] = None  # specific legend template name (skips auto-match)
    threshold: Optional[float] = None  # override per-template threshold


class IdentifyRegionRequest(BaseModel):
    bbox: BBox  # normalized 0-1 rectangle drawn by user
    element_type: str = "valve"  # filter templates by category


class SaveCustomTemplateRequest(BaseModel):
    bbox: BBox  # normalized 0-1 rectangle drawn by user
    name: str  # user-provided custom name
    category: str = "valve"  # valve / equipment / instrument


class ReclassifyRequest(BaseModel):
    from_subtype: str  # e.g. "spectacle_plate_closed"
    to_template_name: str  # e.g. "Gate Valve"


def _get_tiles_base_url(pid_id: str) -> str:
    """Get the static tiles URL prefix for a pid_id."""
    if (UPLOAD_DIR / pid_id).exists():
        return f"/tiles/uploads/{pid_id}/templates"
    return f"/tiles/demos/{pid_id}/templates"


def _find_cache_dir(pid_id: str) -> Path:
    """Find the cache directory for a pid_id (uploads or demo cache)."""
    upload_dir = UPLOAD_DIR / pid_id
    if upload_dir.exists():
        return upload_dir
    demo_dir = DEMO_CACHE_DIR / pid_id
    if demo_dir.exists():
        return demo_dir
    raise HTTPException(404, "Cache directory not found")


@router.get("/detections/{pid_id}", response_model=DetectionResponse)
async def get_detections(pid_id: str):
    """Get all detection elements for a P&ID."""
    elements = _load_detections(pid_id)
    return DetectionResponse(pid_id=pid_id, elements=elements, total_count=len(elements))


@router.get("/templates/{pid_id}")
async def get_templates(pid_id: str):
    """Get available legend templates for a P&ID."""
    from app.services.legend_detector import load_templates
    cache_dir = _find_cache_dir(pid_id)
    templates = load_templates(cache_dir)
    if not templates:
        return {"templates": []}
    return {"templates": [
        {
            "name": t["name"],
            "category": t["category"],
            "subtype": t["subtype"],
            "tag_prefix": t["tag_prefix"],
            "description": t["description"],
            "width": t["image"].shape[1],
            "height": t["image"].shape[0],
        }
        for t in templates
    ]}


@router.post("/identify-region/{pid_id}")
async def identify_region(pid_id: str, body: IdentifyRegionRequest):
    """Fast template match on drawn region only — no full-drawing scan.

    Returns the best matching template + all available templates so the
    frontend can show a confirmation dialog before the slow full scan.
    """
    import cv2
    import numpy as np
    import fitz
    from app.services.legend_detector import _rotate_template, load_templates

    cache_dir = _find_cache_dir(pid_id)
    templates = load_templates(cache_dir)
    if not templates:
        pdf_path = _find_pdf(pid_id)
        from app.services.legend_detector import detect_from_image
        detect_from_image(pdf_path, dpi=300, output_dir=cache_dir)
        templates = load_templates(cache_dir)

    tiles_base = _get_tiles_base_url(pid_id)

    # Build all_templates list with thumbnail URLs
    tmpl_dir = cache_dir / "templates"
    meta_path = tmpl_dir / "meta.json"
    meta_list = json.loads(meta_path.read_text()) if meta_path.exists() else []
    meta_by_name = {m["name"]: m for m in meta_list}

    all_templates = []
    for t in templates:
        m = meta_by_name.get(t["name"], {})
        all_templates.append({
            "name": t["name"],
            "category": t["category"],
            "subtype": t["subtype"],
            "tag_prefix": t["tag_prefix"],
            "description": t["description"],
            "width": t["w"],
            "height": t["h"],
            "thumbnail_url": f"{tiles_base}/{m.get('file', '')}" if m.get("file") else None,
        })

    if not templates:
        return {"best_match": None, "all_templates": all_templates}

    # Render PDF at 300 DPI for matching
    pdf_path = _find_pdf(pid_id)
    doc = fitz.open(str(pdf_path))
    page = doc[0]
    pix = page.get_pixmap(dpi=300)
    img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.h, pix.w, pix.n)
    if pix.n == 4:
        img = cv2.cvtColor(img, cv2.COLOR_RGBA2BGR)
    elif pix.n == 3:
        img = cv2.cvtColor(img, cv2.COLOR_RGB2BGR)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    img_h, img_w = gray.shape

    clean_gray, _ = _remove_text(gray, dpi=300)

    # Convert normalized bbox to pixel coordinates
    bx = int(body.bbox.x * img_w)
    by = int(body.bbox.y * img_h)
    bw = max(10, int(body.bbox.w * img_w))
    bh = max(10, int(body.bbox.h * img_h))

    # Filter templates by type
    type_map = {"valve": "valve", "instrument": "valve", "equipment": "equipment"}
    target_cat = type_map.get(body.element_type, body.element_type)
    filtered = [t for t in templates if t["category"] == target_cat]
    if not filtered:
        filtered = templates

    # Extract drawn region with padding
    pad = max(15, int(max(bw, bh) * 0.3))
    rx1 = max(0, bx - pad)
    ry1 = max(0, by - pad)
    rx2 = min(img_w, bx + bw + pad)
    ry2 = min(img_h, by + bh + pad)
    drawn_region = clean_gray[ry1:ry2, rx1:rx2]
    if drawn_region.size == 0:
        return {"best_match": None, "all_templates": all_templates}

    # Match drawn region against all filtered templates
    best_score = -1
    best_template = None
    rotations = [0, 90, 180, 270]

    for tmpl_data in filtered:
        template = tmpl_data["image"]
        th, tw = template.shape[:2]
        if th < 5 or tw < 5:
            continue

        variants = [template, cv2.flip(template, 1)]
        for variant in variants:
            for scale in (0.85, 1.0, 1.15):
                if scale == 1.0:
                    scaled = variant
                else:
                    sw = max(5, int(variant.shape[1] * scale))
                    sh = max(5, int(variant.shape[0] * scale))
                    scaled = cv2.resize(variant, (sw, sh), interpolation=cv2.INTER_AREA)

                for angle in rotations:
                    tmpl = scaled if angle == 0 else _rotate_template(scaled, angle)
                    rth, rtw = tmpl.shape
                    if rtw > drawn_region.shape[1] or rth > drawn_region.shape[0]:
                        continue
                    result = cv2.matchTemplate(drawn_region, tmpl, cv2.TM_CCOEFF_NORMED)
                    max_val = float(result.max())
                    if max_val > best_score:
                        best_score = max_val
                        best_template = tmpl_data

    best_match = None
    if best_template and best_score >= 0.25:
        m = meta_by_name.get(best_template["name"], {})
        best_match = {
            "name": best_template["name"],
            "category": best_template["category"],
            "subtype": best_template["subtype"],
            "tag_prefix": best_template["tag_prefix"],
            "description": best_template["description"],
            "score": round(best_score, 3),
            "thumbnail_url": f"{tiles_base}/{m.get('file', '')}" if m.get("file") else None,
        }

    logger.info(f"Identify region: best={best_template['name'] if best_template else 'none'} "
                f"score={best_score:.3f}")

    return {"best_match": best_match, "all_templates": all_templates}


class DeleteElementsRequest(BaseModel):
    element_ids: list[str]


@router.post("/delete-elements/{pid_id}")
async def delete_elements(pid_id: str, body: DeleteElementsRequest):
    """Delete specific detection elements by ID (for undo)."""
    cache_dir = _find_cache_dir(pid_id)
    existing = _load_detections(pid_id)
    ids_to_remove = set(body.element_ids)
    remaining = [e for e in existing if e.id not in ids_to_remove]
    removed_count = len(existing) - len(remaining)

    det_path = cache_dir / "detections.json"
    det_path.write_text(json.dumps([e.model_dump() for e in remaining], indent=2))

    logger.info(f"Deleted {removed_count} elements from {pid_id}")
    return {"removed": removed_count, "remaining": len(remaining)}


@router.post("/add-element/{pid_id}")
async def add_element(pid_id: str, body: AddElementRequest):
    """Draw-to-add: match a drawn rectangle against legend templates, find all similar.

    1. Load cached legend templates
    2. Extract the user-drawn region from full-res image
    3. Match region against all templates of the specified type
    4. Pick the best matching template
    5. Scan entire drawing for all instances of that template
    6. Filter out already-detected locations
    7. ALWAYS include the user's drawn area if not duplicate
    8. Return new detections with tight bounding boxes
    """
    import cv2
    import numpy as np
    import fitz
    from app.services.legend_detector import (
        _rotate_template, _nms, _tight_bbox, load_templates, _find_legend_columns,
    )

    cache_dir = _find_cache_dir(pid_id)

    # Load cached legend templates
    templates = load_templates(cache_dir)
    if not templates:
        pdf_path = _find_pdf(pid_id)
        from app.services.legend_detector import detect_from_image
        detect_from_image(pdf_path, dpi=300, output_dir=cache_dir)
        templates = load_templates(cache_dir)
        if not templates:
            raise HTTPException(400, "No legend templates found for this P&ID")

    # Render PDF at 300 DPI
    pdf_path = _find_pdf(pid_id)
    doc = fitz.open(str(pdf_path))
    page = doc[0]
    pix = page.get_pixmap(dpi=300)
    img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.h, pix.w, pix.n)
    if pix.n == 4:
        img = cv2.cvtColor(img, cv2.COLOR_RGBA2BGR)
    elif pix.n == 3:
        img = cv2.cvtColor(img, cv2.COLOR_RGB2BGR)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    img_h, img_w = gray.shape

    # Remove text for cleaner template matching (keep original gray for tight bbox + valve state)
    clean_gray, text_px = _remove_text(gray, dpi=300)
    logger.info(f"Text removal: {text_px} pixels whited out "
                f"({text_px / (img_h * img_w) * 100:.1f}% of image)")

    # Convert normalized bbox to pixel coordinates
    bx = int(body.bbox.x * img_w)
    by = int(body.bbox.y * img_h)
    bw = max(10, int(body.bbox.w * img_w))
    bh = max(10, int(body.bbox.h * img_h))

    rotations = [0, 90, 180, 270]
    best_score = 0.5
    best_template = None
    best_angle = 0
    best_scale = 1.0

    # If user specified a template name, use it directly (skip auto-match)
    if body.template_name:
        for t in templates:
            if t["name"] == body.template_name:
                best_template = t
                best_score = 0.9  # high confidence since user chose it
                break
        if best_template is None:
            return {"elements": [], "count": 0, "matched_template": None,
                    "message": f"Template '{body.template_name}' not found"}
        logger.info(f"User selected template: {best_template['name']}")
    else:
        # Auto-match: filter by type and find best template in drawn region
        type_map = {"valve": "valve", "instrument": "valve", "equipment": "equipment"}
        target_cat = type_map.get(body.element_type, body.element_type)
        filtered = [t for t in templates if t["category"] == target_cat]
        if not filtered:
            filtered = templates

        logger.info(f"User drawn bbox: pixel ({bx},{by},{bw},{bh}), "
                    f"norm ({body.bbox.x:.4f},{body.bbox.y:.4f},{body.bbox.w:.4f},{body.bbox.h:.4f}), "
                    f"type={body.element_type}, filtered_templates={len(filtered)}")

        # Add generous padding around drawn region for better matching
        pad = max(15, int(max(bw, bh) * 0.3))
        rx1 = max(0, bx - pad)
        ry1 = max(0, by - pad)
        rx2 = min(img_w, bx + bw + pad)
        ry2 = min(img_h, by + bh + pad)
        drawn_region = clean_gray[ry1:ry2, rx1:rx2]
        if drawn_region.size == 0:
            raise HTTPException(400, "Selected region is outside the image")

        logger.info(f"Drawn region size: {drawn_region.shape[1]}x{drawn_region.shape[0]} "
                    f"(with {pad}px padding)")

        best_score = -1
        for tmpl_data in filtered:
            template = tmpl_data["image"]
            th, tw = template.shape[:2]
            if th < 5 or tw < 5:
                continue

            variants = [template, cv2.flip(template, 1)]
            for variant in variants:
                for scale in (0.85, 1.0, 1.15):
                    if scale == 1.0:
                        scaled = variant
                    else:
                        sw = max(5, int(variant.shape[1] * scale))
                        sh = max(5, int(variant.shape[0] * scale))
                        scaled = cv2.resize(variant, (sw, sh), interpolation=cv2.INTER_AREA)

                    for angle in rotations:
                        tmpl = scaled if angle == 0 else _rotate_template(scaled, angle)
                        rth, rtw = tmpl.shape
                        if rtw > drawn_region.shape[1] or rth > drawn_region.shape[0]:
                            continue
                        result = cv2.matchTemplate(drawn_region, tmpl, cv2.TM_CCOEFF_NORMED)
                        max_val = float(result.max())
                        if max_val > best_score:
                            best_score = max_val
                            best_template = tmpl_data
                            best_angle = angle
                            best_scale = scale

        if best_template is None or best_score < 0.25:
            return {"elements": [], "count": 0, "matched_template": None,
                    "message": "No matching legend template found at this location"}

    logger.info(f"Best template match: {best_template['name']} "
                f"(score={best_score:.3f}, angle={best_angle}, scale={best_scale:.2f})")

    # --- Scan main drawing area with the best template (text-free image) ---
    vert_lines = _find_legend_columns(gray)  # use original for line detection
    if vert_lines and len(vert_lines) >= 2:
        main_x_end = vert_lines[0] - 10
    else:
        main_x_end = int(img_w * 0.78)
    main_y_end = int(img_h * 0.97)
    # Expand scan area to include user's drawn region if it's outside main area
    scan_x_end = max(main_x_end, bx + bw + 50)
    scan_y_end = max(main_y_end, by + bh + 50)
    scan_x_end = min(scan_x_end, img_w)
    scan_y_end = min(scan_y_end, img_h)
    x0, y0 = 0, 0
    scan_area = clean_gray[y0:scan_y_end, x0:scan_x_end]
    scan_h, scan_w = scan_area.shape

    template_img = best_template["image"]
    stored_threshold = best_template["threshold"]
    # Use stored threshold (or user override), slightly reduced for the full scan
    threshold = body.threshold if body.threshold else max(0.55, stored_threshold * 0.95)
    tight = best_template["tight"]
    scales = (0.85, 1.0, 1.15)
    variants = [template_img, cv2.flip(template_img, 1)]

    logger.info(f"Scanning area ({scan_w}x{scan_h}) with threshold={threshold:.3f} "
                f"(stored={stored_threshold:.3f})")

    all_dets = []
    for variant in variants:
        for scale in scales:
            if scale == 1.0:
                scaled = variant
            else:
                sw = max(5, int(variant.shape[1] * scale))
                sh = max(5, int(variant.shape[0] * scale))
                scaled = cv2.resize(variant, (sw, sh), interpolation=cv2.INTER_AREA)

            for angle in rotations:
                tmpl = scaled if angle == 0 else _rotate_template(scaled, angle)
                rth, rtw = tmpl.shape
                if rtw > scan_w or rth > scan_h or rtw < 5 or rth < 5:
                    continue

                result = cv2.matchTemplate(scan_area, tmpl, cv2.TM_CCOEFF_NORMED)
                locs = np.where(result >= threshold)

                for my, mx in zip(locs[0], locs[1]):
                    if angle == 0 or angle == 180:
                        tdx, tdy, tdw, tdh = tight["dx"], tight["dy"], tight["dw"], tight["dh"]
                    else:
                        tdx, tdy, tdw, tdh = tight["dy"], tight["dx"], tight["dh"], tight["dw"]

                    if scale != 1.0:
                        tdx = int(tdx * scale)
                        tdy = int(tdy * scale)
                        tdw = max(5, int(tdw * scale))
                        tdh = max(5, int(tdh * scale))

                    all_dets.append({
                        "x": int(mx + tdx), "y": int(my + tdy),
                        "w": int(tdw), "h": int(tdh),
                        "score": float(result[my, mx]),
                        "name": best_template["name"], "angle": angle,
                    })

    logger.info(f"Raw scan matches: {len(all_dets)}")

    kept = _nms(all_dets, overlap_ratio=0.4)
    logger.info(f"After NMS: {len(kept)}")

    # --- Filter out already-detected elements ---
    existing = _load_detections(pid_id)
    existing_boxes = []
    for e in existing:
        existing_boxes.append((e.bbox.x, e.bbox.y, e.bbox.w, e.bbox.h))

    def is_duplicate(nx, ny, nw, nh):
        """Check if a detection overlaps significantly with an existing one."""
        dcx, dcy = nx + nw / 2, ny + nh / 2
        for ex, ey, ew, eh in existing_boxes:
            ecx, ecy = ex + ew / 2, ey + eh / 2
            # Use IoU-like overlap: check if centers are within 40% of the
            # LARGER dimension (less aggressive than using min)
            max_w = max(nw, ew)
            max_h = max(nh, eh)
            if abs(dcx - ecx) < max_w * 0.35 and abs(dcy - ecy) < max_h * 0.35:
                return True
        return False

    new_dets = []
    dup_count = 0
    for d in kept:
        nx = d["x"] / img_w
        ny = d["y"] / img_h
        nw = d["w"] / img_w
        nh = d["h"] / img_h
        if is_duplicate(nx, ny, nw, nh):
            dup_count += 1
        else:
            new_dets.append(d)

    logger.info(f"After duplicate filter: {len(new_dets)} new, {dup_count} duplicates removed")

    # --- ALWAYS add the user's drawn area ---
    # The user explicitly drew a box here, meaning they see a symbol the system
    # missed. Never skip this — duplicate checks don't apply to manual selections.
    # Check if the scan already found something right at this spot (new_dets only,
    # NOT existing detections — those clearly didn't satisfy the user).
    user_cx = body.bbox.x + body.bbox.w / 2
    user_cy = body.bbox.y + body.bbox.h / 2
    already_in_new = False
    for d in new_dets:
        dx = d["x"] / img_w
        dy = d["y"] / img_h
        dw = d["w"] / img_w
        dh = d["h"] / img_h
        if (abs((dx + dw / 2) - user_cx) < max(body.bbox.w, dw) * 0.5 and
                abs((dy + dh / 2) - user_cy) < max(body.bbox.h, dh) * 0.5):
            already_in_new = True
            break

    if not already_in_new:
        # Force-add with TIGHT bbox — crop to actual symbol content
        crop = gray[max(0, by):min(img_h, by + bh), max(0, bx):min(img_w, bx + bw)]
        if crop.size > 0:
            tx, ty, tw, th = _tight_bbox(crop)
            tight_x = bx + tx
            tight_y = by + ty
            tight_w = max(5, tw)
            tight_h = max(5, th)
            tight_x = max(0, tight_x - 2)
            tight_y = max(0, tight_y - 2)
            tight_w = min(tight_w + 4, img_w - tight_x)
            tight_h = min(tight_h + 4, img_h - tight_y)
        else:
            tight_x, tight_y, tight_w, tight_h = bx, by, bw, bh

        logger.info(f"Force-adding user's drawn area with tight bbox: "
                    f"({tight_x},{tight_y},{tight_w},{tight_h}) "
                    f"from drawn ({bx},{by},{bw},{bh})")
        new_dets.append({
            "x": tight_x, "y": tight_y, "w": tight_w, "h": tight_h,
            "score": best_score,
            "name": best_template["name"], "angle": best_angle,
            "forced": True,
        })

    # Convert to DetectionElements, inferring valve state (N.O./N.C.) from shading
    base_subtype = best_template["subtype"]
    prefix = best_template["tag_prefix"]
    base_desc = best_template["description"]
    is_valve = best_template["category"] == "valve"
    elements = []
    for i, d in enumerate(new_dets):
        det_subtype = base_subtype
        det_desc = base_desc

        # For valve templates, analyze shading to infer N.O. vs N.C.
        if is_valve:
            rx, ry, rw, rh = d["x"], d["y"], d["w"], d["h"]
            region = gray[max(0, ry):min(img_h, ry + rh),
                          max(0, rx):min(img_w, rx + rw)]
            if region.size > 0:
                state, t_ratio, r_ratio = _detect_valve_state(
                    template_img, region)
                logger.info(
                    f"  Det {i}: shading analysis state={state}, "
                    f"template_dark={t_ratio:.3f}, region_dark={r_ratio:.3f}")
                if state == "N.C.":
                    det_subtype = base_subtype + "_nc"
                    det_desc = base_desc + " - Normally Closed"

        elements.append(DetectionElement(
            id=str(uuid.uuid4()),
            type=body.element_type,
            subtype=det_subtype,
            tag=f"{prefix}-A{i + 1:03d}",
            confidence=round(d["score"], 3),
            bbox=BBox(
                x=round(d["x"] / img_w, 4),
                y=round(d["y"] / img_h, 4),
                w=round(d["w"] / img_w, 4),
                h=round(d["h"] / img_h, 4),
                angle=d.get("angle", 0),
            ),
            description=f"{det_desc} (added manually)",
        ))

    logger.info(f"Final result: {len(elements)} new elements for '{best_template['name']}'")

    # Persist new detections to disk
    if elements:
        det_path = cache_dir / "detections.json"
        all_existing = [e.model_dump() for e in existing]
        all_existing.extend([e.model_dump() for e in elements])
        det_path.write_text(json.dumps(all_existing, indent=2))

    return {
        "elements": [e.model_dump() for e in elements],
        "count": len(elements),
        "matched_template": best_template["name"],
    }


class TightenRequest(BaseModel):
    element_id: str
    # Optional expanded search area (multiplier, e.g. 1.5 = 50% larger)
    expand: float = 1.3


@router.post("/tighten-bbox/{pid_id}")
async def tighten_bbox(pid_id: str, body: TightenRequest):
    """Refit a detection's bounding box tightly around the symbol content.

    Extracts the region around the detection from the full-res PDF image,
    finds non-white ink content using adaptive thresholding (ignoring thin
    pipelines), and returns the tightened bbox.
    """
    import cv2
    import numpy as np
    import fitz

    cache_dir = _find_cache_dir(pid_id)

    # Load existing detections and find the target
    existing = _load_detections(pid_id)
    target = None
    target_idx = None
    for i, e in enumerate(existing):
        if e.id == body.element_id:
            target = e
            target_idx = i
            break
    if target is None:
        raise HTTPException(404, "Element not found")

    # Render PDF at 300 DPI
    pdf_path = _find_pdf(pid_id)
    doc = fitz.open(str(pdf_path))
    page = doc[0]
    pix = page.get_pixmap(dpi=300)
    img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.h, pix.w, pix.n)
    if pix.n == 4:
        img = cv2.cvtColor(img, cv2.COLOR_RGBA2BGR)
    elif pix.n == 3:
        img = cv2.cvtColor(img, cv2.COLOR_RGB2BGR)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    img_h, img_w = gray.shape

    # Convert normalized bbox to pixel coordinates with expansion
    cx = (target.bbox.x + target.bbox.w / 2) * img_w
    cy = (target.bbox.y + target.bbox.h / 2) * img_h
    half_w = (target.bbox.w * img_w * body.expand) / 2
    half_h = (target.bbox.h * img_h * body.expand) / 2
    px1 = max(0, int(cx - half_w))
    py1 = max(0, int(cy - half_h))
    px2 = min(img_w, int(cx + half_w))
    py2 = min(img_h, int(cy + half_h))

    crop = gray[py1:py2, px1:px2]
    if crop.size == 0:
        raise HTTPException(400, "Region is outside the image")

    # Use adaptive thresholding to find symbol content, ignoring thin lines
    # Step 1: Binary threshold to find all dark content
    _, binary = cv2.threshold(crop, 200, 255, cv2.THRESH_BINARY_INV)

    # Step 2: Remove thin horizontal/vertical lines (pipelines)
    # A pipeline is typically 1-3px wide. Use morphological operations to
    # remove structures thinner than 4px in either direction.
    h_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (1, 6))
    v_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (6, 1))
    # Opening removes thin structures
    h_opened = cv2.morphologyEx(binary, cv2.MORPH_OPEN, h_kernel)
    v_opened = cv2.morphologyEx(binary, cv2.MORPH_OPEN, v_kernel)
    # Combine: keep pixels that survived at least one opening
    symbol_mask = cv2.bitwise_or(h_opened, v_opened)

    # Step 3: Find connected components and keep only substantial ones
    # (filters out tiny noise specks and thin line fragments)
    n_labels, labels, stats, _ = cv2.connectedComponentsWithStats(symbol_mask, connectivity=8)
    min_area = max(20, (crop.shape[0] * crop.shape[1]) * 0.002)
    filtered = np.zeros_like(symbol_mask)
    for label_id in range(1, n_labels):  # skip background
        area = stats[label_id, cv2.CC_STAT_AREA]
        comp_w = stats[label_id, cv2.CC_STAT_WIDTH]
        comp_h = stats[label_id, cv2.CC_STAT_HEIGHT]
        aspect = max(comp_w, comp_h) / max(1, min(comp_w, comp_h))
        # Keep if: large enough AND not extremely elongated (pipeline-like)
        if area >= min_area and aspect < 8:
            filtered[labels == label_id] = 255

    # Step 4: Find tight bounds of remaining content
    coords = np.where(filtered > 0)
    if len(coords[0]) == 0:
        # Fallback: use simple binary threshold without pipeline removal
        coords = np.where(binary > 0)
        if len(coords[0]) == 0:
            return {"element": target.model_dump(), "tightened": False,
                    "message": "No content found in region"}

    y1_local = int(coords[0].min())
    y2_local = int(coords[0].max()) + 1
    x1_local = int(coords[1].min())
    x2_local = int(coords[1].max()) + 1

    # Add small padding
    pad = 3
    x1_local = max(0, x1_local - pad)
    y1_local = max(0, y1_local - pad)
    x2_local = min(crop.shape[1], x2_local + pad)
    y2_local = min(crop.shape[0], y2_local + pad)

    # Convert back to full-image pixel coords, then to normalized
    tight_px = px1 + x1_local
    tight_py = py1 + y1_local
    tight_pw = x2_local - x1_local
    tight_ph = y2_local - y1_local

    new_bbox = BBox(
        x=round(tight_px / img_w, 4),
        y=round(tight_py / img_h, 4),
        w=round(tight_pw / img_w, 4),
        h=round(tight_ph / img_h, 4),
        angle=target.bbox.angle,
    )

    logger.info(f"Tightened bbox for {target.id}: "
                f"({target.bbox.x:.4f},{target.bbox.y:.4f},{target.bbox.w:.4f},{target.bbox.h:.4f}) -> "
                f"({new_bbox.x:.4f},{new_bbox.y:.4f},{new_bbox.w:.4f},{new_bbox.h:.4f})")

    # Update the detection in memory and on disk
    updated = target.model_copy(update={"bbox": new_bbox})
    all_dets = [e.model_dump() for e in existing]
    all_dets[target_idx] = updated.model_dump()

    det_path = cache_dir / "detections.json"
    det_path.write_text(json.dumps(all_dets, indent=2))

    return {"element": updated.model_dump(), "tightened": True}


@router.post("/save-custom-template/{pid_id}")
async def save_custom_template(pid_id: str, body: SaveCustomTemplateRequest):
    """Save the user's drawn region as a new custom legend template.

    Extracts the drawn region from the PDF, crops tightly, saves as a new
    template PNG, and appends to meta.json.
    """
    import cv2
    import numpy as np
    import fitz
    import re
    from app.services.legend_detector import _tight_bbox, load_templates

    cache_dir = _find_cache_dir(pid_id)
    tiles_base = _get_tiles_base_url(pid_id)

    # Render PDF at 300 DPI
    pdf_path = _find_pdf(pid_id)
    doc = fitz.open(str(pdf_path))
    page = doc[0]
    pix = page.get_pixmap(dpi=300)
    img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.h, pix.w, pix.n)
    if pix.n == 4:
        img = cv2.cvtColor(img, cv2.COLOR_RGBA2BGR)
    elif pix.n == 3:
        img = cv2.cvtColor(img, cv2.COLOR_RGB2BGR)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    img_h, img_w = gray.shape

    # Extract drawn region in pixel coords
    bx = int(body.bbox.x * img_w)
    by = int(body.bbox.y * img_h)
    bw = max(10, int(body.bbox.w * img_w))
    bh = max(10, int(body.bbox.h * img_h))

    crop = gray[max(0, by):min(img_h, by + bh), max(0, bx):min(img_w, bx + bw)]
    if crop.size == 0:
        raise HTTPException(400, "Region is outside the image")

    # Tight-crop to actual symbol content
    tx, ty, tw, th = _tight_bbox(crop)
    tight_crop = crop[ty:ty + th, tx:tx + tw]
    if tight_crop.size == 0:
        tight_crop = crop

    # Load existing meta.json to find next index
    tmpl_dir = cache_dir / "templates"
    tmpl_dir.mkdir(parents=True, exist_ok=True)
    meta_path = tmpl_dir / "meta.json"
    meta = json.loads(meta_path.read_text()) if meta_path.exists() else []

    next_idx = max((m["index"] for m in meta), default=-1) + 1

    # Generate subtype and tag_prefix from name
    name_slug = re.sub(r'[^a-z0-9]+', '_', body.name.lower()).strip('_')
    words = body.name.split()
    tag_prefix = ''.join(w[0] for w in words if w).upper()[:3]

    # Check for name collision — append number if needed
    existing_names = {m["name"] for m in meta}
    final_name = body.name
    if final_name in existing_names:
        suffix = 2
        while f"{final_name} {suffix}" in existing_names:
            suffix += 1
        final_name = f"{final_name} {suffix}"
        name_slug = re.sub(r'[^a-z0-9]+', '_', final_name.lower()).strip('_')

    # Save template image
    fname = f"{next_idx:02d}_{name_slug}.png"
    cv2.imwrite(str(tmpl_dir / fname), tight_crop)

    # Compute tight bounds
    dx, dy, dw, dh = _tight_bbox(tight_crop)

    new_entry = {
        "index": next_idx,
        "name": final_name,
        "file": fname,
        "category": body.category,
        "subtype": name_slug,
        "tag_prefix": tag_prefix,
        "description": final_name,
        "threshold": 0.70,
        "h": int(tight_crop.shape[0]),
        "w": int(tight_crop.shape[1]),
        "tight": {"dx": dx, "dy": dy, "dw": dw, "dh": dh},
    }

    meta.append(new_entry)
    meta_path.write_text(json.dumps(meta, indent=2))

    logger.info(f"Saved custom template '{final_name}' as {fname} "
                f"({tight_crop.shape[1]}x{tight_crop.shape[0]}px)")

    return {
        "template": {
            "name": final_name,
            "category": body.category,
            "subtype": name_slug,
            "tag_prefix": tag_prefix,
            "description": final_name,
            "file": fname,
            "thumbnail_url": f"{tiles_base}/{fname}",
        }
    }


@router.post("/reclassify-elements/{pid_id}")
async def reclassify_elements(pid_id: str, body: ReclassifyRequest):
    """Reclassify all existing detections of one subtype to another.

    When a user corrects a template match (e.g., "these aren't spectacle plates,
    they're gate valves"), this updates all elements of the wrong subtype.
    """
    from app.services.legend_detector import load_templates

    cache_dir = _find_cache_dir(pid_id)
    existing = _load_detections(pid_id)

    # Look up target template metadata
    templates = load_templates(cache_dir)
    target_tmpl = None
    for t in templates:
        if t["name"] == body.to_template_name:
            target_tmpl = t
            break

    if target_tmpl is None:
        raise HTTPException(404, f"Template '{body.to_template_name}' not found")

    new_type = target_tmpl["category"]
    new_subtype = target_tmpl["subtype"]
    new_prefix = target_tmpl["tag_prefix"]
    new_desc = target_tmpl["description"]

    # Find and update matching elements
    updated_elements = []
    counter = 1
    for e in existing:
        if e.subtype == body.from_subtype:
            e.type = new_type
            e.subtype = new_subtype
            e.tag = f"{new_prefix}-R{counter:03d}"
            e.description = new_desc
            updated_elements.append({
                "id": e.id,
                "type": e.type,
                "subtype": e.subtype,
                "tag": e.tag,
                "description": e.description,
            })
            counter += 1

    if updated_elements:
        det_path = cache_dir / "detections.json"
        det_path.write_text(json.dumps([e.model_dump() for e in existing], indent=2))

    logger.info(f"Reclassified {len(updated_elements)} elements from "
                f"'{body.from_subtype}' to '{body.to_template_name}'")

    return {
        "reclassified_count": len(updated_elements),
        "new_type": new_type,
        "new_subtype": new_subtype,
        "new_description": new_desc,
        "updated_elements": updated_elements,
    }
