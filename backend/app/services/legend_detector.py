"""Legend-based P&ID symbol detector.

Strategy:
1. Extract legend area from the drawing using line detection
2. Segment individual symbols from the legend
3. Template-match each symbol against the main drawing area
4. Detect instrument circles using Hough transform
5. Return all detections with accurate bounding boxes
"""
import json
import uuid
import cv2
import numpy as np
from pathlib import Path
from app.models.schemas import DetectionElement, BBox

# Valve symbol names → (subtype, tag_prefix, description)
VALVE_CATALOG = {
    "Gate Valve": ("gate_valve", "GV", "Gate valve"),
    "Globe Valve": ("globe_valve", "GLV", "Globe valve"),
    "Check Valve": ("check_valve", "CV", "Check valve"),
    "Plug Valve": ("plug_valve", "PV", "Plug valve"),
    "Ball Valve": ("ball_valve", "BV", "Ball valve"),
    "Double Disc Gate Valve": ("double_disc_gate_valve", "DDG", "Double disc gate valve"),
    "Angle Valve": ("angle_valve", "AV", "Angle valve"),
    "Pressure Relief Valve": ("relief_valve", "PSV", "Pressure relief valve"),
    "Vacuum Relief Valve": ("vacuum_relief_valve", "VRV", "Vacuum relief valve"),
    "Motor Operated Valve": ("motor_operated_valve", "MOV", "Motor operated valve"),
    "Piston Operated Valve": ("piston_operated_valve", "POV", "Piston operated valve"),
    "Control Valve": ("control_valve", "FV", "Control valve"),
    "Ball Type Control Valve": ("ball_control_valve", "BCV", "Ball type control valve with positioner"),
    "Solenoid Valve": ("solenoid_valve", "SV", "Solenoid valve"),
    "Valve Normally Closed": ("valve_nc", "VNC", "Valve normally closed"),
    "Self Actuated Control Valve": ("self_actuated_cv", "SACV", "Self-actuated control valve with positioner"),
    "Solenoid Operated Valve": ("solenoid_operated_valve", "SOV", "Solenoid operated valve"),
    "Butterfly Valve": ("butterfly_valve", "BFV", "Butterfly valve"),
}

FITTING_CATALOG = {
    "Reducer": ("reducer", "RED", "Pipe reducer"),
    "Spectacle Plate Open": ("spectacle_plate_open", "SP", "Spectacle plate - open"),
    "Spectacle Plate Closed": ("spectacle_plate_closed", "SP", "Spectacle plate - closed"),
}

# Per-symbol matching thresholds (higher = stricter)
THRESHOLDS = {
    "Reducer": 0.80,
    "Spectacle Plate Open": 0.85,
    "Spectacle Plate Closed": 0.85,
    "Gate Valve": 0.72,
    "Globe Valve": 0.75,   # slightly raised; confusion-aware NMS handles Globe/Check overlap
    "Check Valve": 0.75,   # slightly raised; confusion-aware NMS handles Globe/Check overlap
    "Plug Valve": 0.72,
    "Ball Valve": 0.72,
    "Double Disc Gate Valve": 0.72,
    "Angle Valve": 0.70,
    "Pressure Relief Valve": 0.65,
    "Vacuum Relief Valve": 0.65,
    "Motor Operated Valve": 0.65,
    "Piston Operated Valve": 0.65,
    "Control Valve": 0.65,
    "Ball Type Control Valve": 0.65,
    "Solenoid Valve": 0.65,
    "Valve Normally Closed": 0.54,
    "Self Actuated Control Valve": 0.63,
    "Solenoid Operated Valve": 0.65,
    "Butterfly Valve": 0.65,
}


def _rotate_template(template: np.ndarray, angle: int) -> np.ndarray:
    th, tw = template.shape
    center = (tw // 2, th // 2)
    M = cv2.getRotationMatrix2D(center, angle, 1.0)
    cos, sin = abs(M[0, 0]), abs(M[0, 1])
    nw = int(th * sin + tw * cos)
    nh = int(th * cos + tw * sin)
    M[0, 2] += (nw - tw) / 2
    M[1, 2] += (nh - th) / 2
    return cv2.warpAffine(
        template, M, (nw, nh),
        borderMode=cv2.BORDER_CONSTANT, borderValue=255,
    )


def _nms(detections: list[dict], overlap_ratio: float = 0.4) -> list[dict]:
    if not detections:
        return []
    dets = sorted(detections, key=lambda d: d["score"], reverse=True)
    kept = []
    for d in dets:
        overlap = False
        cx = d["x"] + d["w"] / 2
        cy = d["y"] + d["h"] / 2
        for k in kept:
            kcx = k["x"] + k["w"] / 2
            kcy = k["y"] + k["h"] / 2
            dx = abs(cx - kcx)
            dy = abs(cy - kcy)
            if dx < min(d["w"], k["w"]) * overlap_ratio and dy < min(d["h"], k["h"]) * overlap_ratio:
                overlap = True
                break
        if not overlap:
            kept.append(d)
    return kept


def _tight_bbox(template: np.ndarray) -> tuple[int, int, int, int]:
    """Get the tight bounding box of non-white content in a template.

    Returns (dx, dy, dw, dh) — offset and size of the content region.
    """
    _, binary = cv2.threshold(template, 200, 255, cv2.THRESH_BINARY_INV)
    coords = np.where(binary > 0)
    if len(coords[0]) == 0:
        return 0, 0, template.shape[1], template.shape[0]
    y1, y2 = coords[0].min(), coords[0].max() + 1
    x1, x2 = coords[1].min(), coords[1].max() + 1
    return int(x1), int(y1), int(x2 - x1), int(y2 - y1)


def save_templates(templates: list[dict], names: list[str], output_dir: Path):
    """Save legend templates as PNGs + metadata JSON for later reuse."""
    tmpl_dir = output_dir / "templates"
    tmpl_dir.mkdir(parents=True, exist_ok=True)

    meta = []
    for i, (tmpl, name) in enumerate(zip(templates, names)):
        img = tmpl["image"]
        fname = f"{i:02d}_{name.lower().replace(' ', '_')}.png"
        cv2.imwrite(str(tmpl_dir / fname), img)

        # Compute tight content bounds within the template
        dx, dy, dw, dh = _tight_bbox(img)

        catalog = VALVE_CATALOG.get(name) or FITTING_CATALOG.get(name)
        category = "valve" if name in VALVE_CATALOG else "equipment"

        meta.append({
            "index": i,
            "name": name,          # the exact legend label
            "file": fname,
            "category": category,
            "subtype": catalog[0] if catalog else "unknown",
            "tag_prefix": catalog[1] if catalog else "UNK",
            "description": name,   # same as name — straight from the legend
            "threshold": THRESHOLDS.get(name, 0.70),
            "h": int(img.shape[0]),
            "w": int(img.shape[1]),
            "tight": {"dx": dx, "dy": dy, "dw": dw, "dh": dh},
        })

    (tmpl_dir / "meta.json").write_text(json.dumps(meta, indent=2))
    return meta


def load_templates(templates_dir: Path) -> list[dict]:
    """Load cached legend templates from disk.

    Returns list of dicts with keys: name, image, category, subtype,
    tag_prefix, description, threshold, tight.
    """
    tmpl_dir = templates_dir / "templates"
    meta_path = tmpl_dir / "meta.json"
    if not meta_path.exists():
        return []

    meta = json.loads(meta_path.read_text())
    result = []
    for m in meta:
        img_path = tmpl_dir / m["file"]
        img = cv2.imread(str(img_path), cv2.IMREAD_GRAYSCALE)
        if img is None:
            continue
        result.append({
            "name": m["name"],
            "image": img,
            "category": m["category"],
            "subtype": m["subtype"],
            "tag_prefix": m["tag_prefix"],
            "description": m["description"],
            "threshold": m["threshold"],
            "h": img.shape[0],
            "w": img.shape[1],
            "tight": m.get("tight", {"dx": 0, "dy": 0, "dw": img.shape[1], "dh": img.shape[0]}),
        })
    return result


def _find_legend_columns(gray: np.ndarray, right_frac: float = 0.70):
    """Find the vertical border lines that define legend columns."""
    h, w = gray.shape
    right_start = int(w * right_frac)
    right_region = gray[0:h, right_start:]

    _, binary = cv2.threshold(right_region, 180, 255, cv2.THRESH_BINARY_INV)
    vert_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (1, 200))
    vert_lines = cv2.morphologyEx(binary, cv2.MORPH_OPEN, vert_kernel)

    col_sums = np.sum(vert_lines, axis=0) / 255
    significant = np.where(col_sums > 100)[0]
    if len(significant) == 0:
        return None

    groups = []
    current = [significant[0]]
    for c in significant[1:]:
        if c - current[-1] <= 3:
            current.append(c)
        else:
            groups.append(int(np.mean(current)) + right_start)
            current = [c]
    groups.append(int(np.mean(current)) + right_start)
    return groups


def _find_symbol_column(gray: np.ndarray, vert_lines: list[int]):
    """Find the column pair that contains valve/fitting symbols.

    Strategy: the symbol column has graphical content (high variance, scattered blobs)
    spread vertically across a large portion of the column. We score each candidate
    column pair and pick the best one.
    """
    h = gray.shape[0]
    best_score = 0
    best_pair = (vert_lines[0], vert_lines[1])

    for i in range(len(vert_lines) - 1):
        left = vert_lines[i]
        right = vert_lines[i + 1]
        col_width = right - left

        # Symbol columns are typically 150-350px wide at 300 DPI
        if col_width < 100 or col_width > 500:
            continue

        # Check middle vertical portion for graphical content
        y_start = int(h * 0.25)
        y_end = int(h * 0.65)
        region = gray[y_start:y_end, left + 5:right - 5]
        _, binary = cv2.threshold(region, 200, 255, cv2.THRESH_BINARY_INV)

        # Count connected components — symbols are medium-sized blobs (200-2000px).
        # Text columns have many small blobs (<200px) with few medium ones.
        # The symbol column has the highest *proportion* of medium blobs.
        num_labels, _, stats, _ = cv2.connectedComponentsWithStats(binary)
        medium_blobs = sum(1 for j in range(1, num_labels) if 200 <= stats[j, 4] < 2000)

        score = medium_blobs / max(num_labels, 1)

        if score > best_score:
            best_score = score
            best_pair = (left, right)

    return best_pair


def _extract_legend_symbols(gray: np.ndarray, vert_lines: list[int]):
    """Extract symbol templates from the legend's valve/fitting symbol column.

    Returns:
        (templates, col_left, col_right) — templates list and column pixel bounds
    """
    if len(vert_lines) < 2:
        return [], 0, 0

    # Find the column that actually contains symbols
    col_left, col_right = _find_symbol_column(gray, vert_lines)
    h = gray.shape[0]

    # Legend content is in the middle vertical band (skip header and reference sections)
    legend_top = int(h * 0.25)
    legend_bot = int(h * 0.65)

    # Extract symbol column content
    sym_x_start = col_left + 6
    sym_x_end = col_right - 2
    legend_content = gray[legend_top:legend_bot, sym_x_start:sym_x_end]
    _, sym_binary = cv2.threshold(legend_content, 200, 255, cv2.THRESH_BINARY_INV)

    # Use left portion for symbol blob detection
    sym_strip = sym_binary[:, :int(sym_binary.shape[1] * 0.3)]
    num_labels, labels, stats, centroids = cv2.connectedComponentsWithStats(sym_strip)

    blobs = []
    for i in range(1, num_labels):
        _, y, _, ch, area = stats[i]
        if area >= 20:
            blobs.append((int(y), int(y + ch)))

    # Merge overlapping blobs
    blobs.sort()
    merged = []
    for y1, y2 in blobs:
        if merged and y1 < merged[-1][1] + 3:
            merged[-1] = (merged[-1][0], max(merged[-1][1], y2))
        else:
            merged.append((y1, y2))

    # Extract each symbol template
    templates = []
    for y1, y2 in merged:
        sym_region = sym_binary[y1:y2, :int(sym_binary.shape[1] * 0.3)]
        coords = np.where(sym_region > 0)
        if len(coords[0]) == 0:
            continue
        ty1, tx1 = coords[0].min(), coords[1].min()
        ty2, tx2 = coords[0].max() + 1, coords[1].max() + 1

        template_gray = legend_content[y1 + ty1:y1 + ty2, tx1:tx2]
        if template_gray.shape[0] < 3 or template_gray.shape[1] < 3:
            continue

        templates.append({
            "image": template_gray,
            "h": int(ty2 - ty1),
            "w": int(tx2 - tx1),
            "legend_y": (int(legend_top + y1), int(legend_top + y2)),
            "legend_x": (int(sym_x_start + tx1), int(sym_x_start + tx2)),
        })

    return templates, col_left, col_right


def _extract_legend_labels(page, dpi: int, templates: list[dict],
                           col_left: int, col_right: int) -> list[str]:
    """Extract text labels from the PDF legend for each symbol template.

    Uses PyMuPDF text extraction and maps coordinates to visual pixel space,
    accounting for page rotation. For each template, finds text words in the
    same row within the description portion of the symbol column.

    Returns: list of label strings (one per template), e.g. ["Gate Valve", ...]
    """
    scale = dpi / 72.0
    rotation = page.rotation % 360
    mb = page.mediabox  # pre-rotation bounds
    mb_w, mb_h = mb.width, mb.height

    words = page.get_text("words")
    if not words:
        return ["" for _ in templates]

    # Transform word coordinates from mediabox to visual pixel space
    vis_words = []
    for w in words:
        x0, y0, x1, y1, text = w[0], w[1], w[2], w[3], w[4]
        if rotation == 90:
            vx0 = (mb_h - y1) * scale
            vy0 = x0 * scale
            vx1 = (mb_h - y0) * scale
            vy1 = x1 * scale
        elif rotation == 180:
            vx0 = (mb_w - x1) * scale
            vy0 = (mb_h - y1) * scale
            vx1 = (mb_w - x0) * scale
            vy1 = (mb_h - y0) * scale
        elif rotation == 270:
            vx0 = y0 * scale
            vy0 = (mb_w - x1) * scale
            vx1 = y1 * scale
            vy1 = (mb_w - x0) * scale
        else:  # 0
            vx0 = x0 * scale
            vy0 = y0 * scale
            vx1 = x1 * scale
            vy1 = y1 * scale
        vis_words.append((vx0, vy0, vx1, vy1, text))

    # Text labels are in the right portion of the symbol column (symbols use left 30%)
    col_width = col_right - col_left
    text_x_min = col_left + int(col_width * 0.25)  # start after symbols
    text_x_max = col_right + 10                      # stay within the symbol column

    # Filter to words in the label area
    label_words = [(vx0, vy0, vx1, vy1, t) for vx0, vy0, vx1, vy1, t in vis_words
                   if vx0 >= text_x_min and vx0 <= text_x_max]

    # Assign each word to its nearest template (by vertical center distance)
    tmpl_mids = [(t["legend_y"][0] + t["legend_y"][1]) / 2 for t in templates]
    word_buckets = [[] for _ in templates]

    for w in label_words:
        vx0, vy0, vx1, vy1, text = w
        word_cy = (vy0 + vy1) / 2
        # Find nearest template by y-center
        best_idx = min(range(len(tmpl_mids)), key=lambda i: abs(tmpl_mids[i] - word_cy))
        # Only assign if reasonably close (within half the gap to next template)
        dist = abs(tmpl_mids[best_idx] - word_cy)
        if dist < 40:  # max distance in pixels
            word_buckets[best_idx].append(w)

    # Build labels from word buckets
    labels = []
    for bucket in word_buckets:
        if not bucket:
            labels.append("")
            continue

        # Group words into lines by y-proximity (within 12px = same line)
        bucket.sort(key=lambda w: (round(w[1] / 12) * 12, w[0]))
        lines = []
        current_line = [bucket[0]]
        for w in bucket[1:]:
            if abs(w[1] - current_line[0][1]) < 12:
                current_line.append(w)
            else:
                lines.append(current_line)
                current_line = [w]
        lines.append(current_line)

        # Sort each line by x position, concatenate
        line_texts = []
        for line in lines:
            line.sort(key=lambda w: w[0])
            line_texts.append(" ".join(w[4] for w in line))

        # Join lines with space, clean up
        label = " ".join(line_texts).strip()
        # Title case: "GATE VALVE" → "Gate Valve"
        label = label.title()
        labels.append(label)

    return labels


def _match_label_to_catalog(label: str) -> tuple[str, str, str, str] | None:
    """Match a legend text label to a known catalog entry.

    Handles variations like "Press.Relief" → "Pressure Relief",
    "Spectacle Plate-Open" → "Spectacle Plate Open", extra words, etc.

    Returns: (catalog_key, subtype, tag_prefix, description) or None
    """
    label_lower = label.lower().strip()
    if not label_lower:
        return None

    # Normalize: replace hyphens/periods with spaces, collapse whitespace
    def normalize(s):
        return s.lower().replace("-", " ").replace(".", " ").split()

    all_catalog = {**VALVE_CATALOG, **FITTING_CATALOG}

    # Try exact match first
    for name, (subtype, prefix, desc) in all_catalog.items():
        if name.lower() == label_lower:
            return name, subtype, prefix, desc

    # Try normalized word overlap
    label_words = normalize(label_lower)
    best_match = None
    best_score = 0
    for name, (subtype, prefix, desc) in all_catalog.items():
        name_words = normalize(name)
        # Check if all catalog words appear in the label
        overlap = sum(1 for w in name_words if w in label_words)
        if len(name_words) > 0 and overlap == len(name_words):
            # All catalog words matched — perfect match (even if label has extra words)
            score = len(name_words) / max(len(label_words), 1) + overlap
            if score > best_score:
                best_score = score
                best_match = (name, subtype, prefix, desc)

    if best_match:
        return best_match

    # Partial match: at least 50% word overlap
    for name, (subtype, prefix, desc) in all_catalog.items():
        name_words = normalize(name)
        overlap = sum(1 for w in name_words if w in label_words)
        total = max(len(name_words), len(label_words))
        if total > 0:
            score = overlap / total
            if score > best_score and score >= 0.5:
                best_score = score
                best_match = (name, subtype, prefix, desc)

    return best_match


def _remove_text_for_matching(gray: np.ndarray, dpi: int = 300):
    """Remove text regions from a grayscale P&ID image for cleaner template matching.

    Text characters are small, cluster horizontally, and have consistent height.
    This function: binarize → dilate horizontally to merge chars → identify
    text-like connected components → white them out.

    Returns: (cleaned_gray, text_pixel_count)
    """
    h, w = gray.shape
    _, binary = cv2.threshold(gray, 200, 255, cv2.THRESH_BINARY_INV)

    char_gap = max(10, int(dpi * 0.05))
    h_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (char_gap, 1))
    dilated = cv2.dilate(binary, h_kernel, iterations=2)
    v_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (1, 3))
    dilated = cv2.dilate(dilated, v_kernel, iterations=1)

    n_labels, labels, stats, _ = cv2.connectedComponentsWithStats(dilated)
    min_text_h = max(8, int(dpi * 0.03))
    max_text_h = int(dpi * 0.22)

    text_mask = np.zeros((h, w), dtype=np.uint8)
    for i in range(1, n_labels):
        cx = stats[i, cv2.CC_STAT_LEFT]
        cy = stats[i, cv2.CC_STAT_TOP]
        cw = stats[i, cv2.CC_STAT_WIDTH]
        ch = stats[i, cv2.CC_STAT_HEIGHT]
        if min_text_h <= ch <= max_text_h and cw >= ch * 0.8:
            pad = 4
            x1_, y1_ = max(0, cx - pad), max(0, cy - pad)
            x2_, y2_ = min(w, cx + cw + pad), min(h, cy + ch + pad)
            text_mask[y1_:y2_, x1_:x2_] = 255

    cleaned = gray.copy()
    cleaned[text_mask > 0] = 255
    return cleaned, int(np.count_nonzero(text_mask))


def _detect_valve_state(template_gray: np.ndarray, region_gray: np.ndarray):
    """Detect if a valve is normally open (outline) or normally closed (filled).

    Compares dark pixel density between the legend template and the matched
    region. N.C. valves have filled/shaded triangles → higher dark-pixel ratio.

    Returns: ("N.C." | "N.O.", template_ratio, region_ratio)
    """
    _, tmpl_bin = cv2.threshold(template_gray, 200, 255, cv2.THRESH_BINARY_INV)
    _, region_bin = cv2.threshold(region_gray, 200, 255, cv2.THRESH_BINARY_INV)

    tmpl_ratio = np.count_nonzero(tmpl_bin) / max(1, tmpl_bin.size)
    region_ratio = np.count_nonzero(region_bin) / max(1, region_bin.size)

    if region_ratio > tmpl_ratio * 1.5 and region_ratio > 0.25:
        return "N.C.", tmpl_ratio, region_ratio
    return "N.O.", tmpl_ratio, region_ratio


# Define confusable valve pairs — templates that look similar and need disambiguation
CONFUSABLE_PAIRS = {
    "Globe Valve": "Check Valve",
    "Check Valve": "Globe Valve",
}


def _match_templates(
    gray: np.ndarray,
    templates: list[dict],
    symbol_names: list[str],
    main_bounds: tuple[int, int, int, int],
    scales: tuple[float, ...] = (0.85, 1.0, 1.15),
) -> list[dict]:
    """Run multi-scale template matching with rotation and flips.

    Legend templates are often asymmetric, so one vertical orientation
    matches well (90°) while the opposite (270°) fails. Adding a
    horizontal flip covers both vertical orientations.

    Scales catch valves drawn slightly larger or smaller than the legend.

    Includes text removal for cleaner matching and confusion-aware NMS.
    """
    x0, y0, x1, y1 = main_bounds

    # Remove text from matching area for cleaner results
    clean_gray, _ = _remove_text_for_matching(gray)
    main_area = clean_gray[y0:y1, x0:x1]
    mh, mw = main_area.shape
    rotations = [0, 90, 180, 270]
    all_dets = []

    for tmpl_data, name in zip(templates, symbol_names):
        template = tmpl_data["image"]
        th, tw = template.shape[:2]

        # Skip templates that are too thin — they're lines, not symbols
        if th < 10 or tw < 10:
            continue

        threshold = THRESHOLDS.get(name, 0.70)

        # Try both original and horizontally flipped to handle asymmetric symbols
        variants = [template, cv2.flip(template, 1)]

        sym_dets = []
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
                    if rtw > mw or rth > mh or rtw < 5 or rth < 5:
                        continue

                    result = cv2.matchTemplate(main_area, tmpl, cv2.TM_CCOEFF_NORMED)
                    locs = np.where(result >= threshold)

                    for y, x in zip(locs[0], locs[1]):
                        sym_dets.append({
                            "x": int(x + x0), "y": int(y + y0),
                            "w": int(rtw), "h": int(rth),
                            "score": float(result[y, x]),
                            "name": name, "angle": angle,
                        })

        all_dets.extend(_nms(sym_dets))

    # --- Spectacle plate size guard ---
    # Spectacle plates are physically larger than basic valve bodies (60x40 vs 39x21).
    # When a filled globe/gate valve creates a dark blob, the spectacle plate template
    # at a reduced scale can spuriously match it. Filter out spectacle plate detections
    # whose matched region is much smaller than the legend template.
    spectacle_names = {name for name in symbol_names
                       if "spectacle" in name.lower() or "blind" in name.lower()}
    if spectacle_names:
        spec_tmpl_areas = {}
        for tmpl_data, name in zip(templates, symbol_names):
            if name in spectacle_names:
                spec_tmpl_areas[name] = tmpl_data["image"].shape[0] * tmpl_data["image"].shape[1]

        filtered_dets = []
        for d in all_dets:
            if d["name"] in spectacle_names:
                tmpl_area = spec_tmpl_areas.get(d["name"], 0)
                det_area = d["w"] * d["h"]
                # Reject if detection area < 60% of template area (likely a valve body)
                if tmpl_area > 0 and det_area < tmpl_area * 0.60:
                    continue
            filtered_dets.append(d)
        all_dets = filtered_dets

    # Confusion-aware global NMS: when two confusable templates (e.g., Globe/Check)
    # both fire at the same location, use shading analysis on the original (non-text-
    # removed) image to pick the correct one.
    raw_nms = _nms(all_dets, overlap_ratio=0.4)

    # Build template lookup for confusable pairs
    tmpl_by_name = {}
    for tmpl_data, name in zip(templates, symbol_names):
        tmpl_by_name[name] = tmpl_data

    # For each kept detection, check if a confusable template was suppressed
    # and use fill analysis to pick correctly
    final_dets = []
    for d in raw_nms:
        name = d["name"]
        rival_name = CONFUSABLE_PAIRS.get(name)
        if not rival_name or rival_name not in tmpl_by_name:
            final_dets.append(d)
            continue

        # Find the best suppressed rival detection near this location
        rival_det = None
        dcx, dcy = d["x"] + d["w"] / 2, d["y"] + d["h"] / 2
        for rd in all_dets:
            if rd["name"] != rival_name:
                continue
            rcx = rd["x"] + rd["w"] / 2
            rcy = rd["y"] + rd["h"] / 2
            if (abs(dcx - rcx) < min(d["w"], rd["w"]) * 0.4 and
                    abs(dcy - rcy) < min(d["h"], rd["h"]) * 0.4):
                if rival_det is None or rd["score"] > rival_det["score"]:
                    rival_det = rd

        if rival_det is None:
            final_dets.append(d)
            continue

        # Both templates fired here — analyze the actual region's fill to disambiguate.
        # Use the ORIGINAL gray (with text) for shading analysis.
        rx, ry, rw, rh = d["x"], d["y"], d["w"], d["h"]
        region = gray[max(0, ry):min(gray.shape[0], ry + rh),
                       max(0, rx):min(gray.shape[1], rx + rw)]
        if region.size == 0:
            final_dets.append(d)
            continue

        # Compare fill ratios with both templates
        tmpl_img = tmpl_by_name[name]["image"]
        rival_img = tmpl_by_name[rival_name]["image"]

        _, t_bin = cv2.threshold(tmpl_img, 200, 255, cv2.THRESH_BINARY_INV)
        _, r_bin = cv2.threshold(rival_img, 200, 255, cv2.THRESH_BINARY_INV)
        _, reg_bin = cv2.threshold(region, 200, 255, cv2.THRESH_BINARY_INV)

        t_fill = np.count_nonzero(t_bin) / max(1, t_bin.size)
        r_fill = np.count_nonzero(r_bin) / max(1, r_bin.size)
        reg_fill = np.count_nonzero(reg_bin) / max(1, reg_bin.size)

        # Pick whichever template's fill ratio is closer to the region's fill
        t_diff = abs(reg_fill - t_fill)
        r_diff = abs(reg_fill - r_fill)

        if r_diff < t_diff and rival_det["score"] > THRESHOLDS.get(rival_name, 0.70) * 0.9:
            # The rival is actually a better structural match
            rival_det_copy = dict(rival_det)
            rival_det_copy["score"] = max(d["score"], rival_det["score"])
            final_dets.append(rival_det_copy)
        else:
            final_dets.append(d)

    # --- VNC re-attribution ---
    # "Valve Normally Closed" is a generic filled-valve template that fires on ALL
    # filled valves (its threshold is very low). Specific valve templates often
    # don't reach their higher thresholds on filled variants. For each VNC
    # detection, re-run template matching against specific valve templates at a
    # relaxed threshold to identify the actual valve type.
    vnc_names = {name for name in symbol_names
                 if "normally closed" in name.lower() or "n.c." in name.lower()}
    if vnc_names:
        # Build list of specific (non-VNC) valve templates for secondary matching
        specific_tmpls = [(t, n) for t, n in zip(templates, symbol_names)
                          if n not in vnc_names]
        reattributed = []
        for d in final_dets:
            if d["name"] not in vnc_names:
                reattributed.append(d)
                continue

            # First check if a specific valve was already detected here (in all_dets)
            dcx = d["x"] + d["w"] / 2
            dcy = d["y"] + d["h"] / 2
            best_specific = None
            for sd in all_dets:
                if sd["name"] in vnc_names:
                    continue
                scx = sd["x"] + sd["w"] / 2
                scy = sd["y"] + sd["h"] / 2
                if (abs(dcx - scx) < min(d["w"], sd["w"]) * 0.5 and
                        abs(dcy - scy) < min(d["h"], sd["h"]) * 0.5):
                    if best_specific is None or sd["score"] > best_specific["score"]:
                        best_specific = sd

            if best_specific:
                reattributed.append({
                    **best_specific,
                    "score": max(d["score"], best_specific["score"]),
                })
                continue

            # No specific template fired — use geometric analysis.
            # VNC fires on filled valve bodies, but also produces false positives
            # on small random features. Check fill ratio and look for ball valve
            # circle indicator.
            pad = 8
            ry1 = max(0, d["y"] - pad)
            rx1 = max(0, d["x"] - pad)
            ry2 = min(gray.shape[0], d["y"] + d["h"] + pad)
            rx2 = min(gray.shape[1], d["x"] + d["w"] + pad)
            region = gray[ry1:ry2, rx1:rx2]
            if region.size == 0:
                reattributed.append(d)
                continue

            rh, rw = region.shape

            # Check fill ratio — discard low-fill false positives
            _, reg_bin = cv2.threshold(region, 200, 255, cv2.THRESH_BINARY_INV)
            fill = np.count_nonzero(reg_bin) / max(1, reg_bin.size)
            if fill < 0.25:
                # Too sparse to be a real filled valve — skip
                continue

            # Check for a circle at center (ball valve indicator)
            blurred = cv2.GaussianBlur(region, (3, 3), 0)
            circles = cv2.HoughCircles(
                blurred, cv2.HOUGH_GRADIENT,
                dp=1, minDist=5,
                param1=80, param2=12,
                minRadius=2, maxRadius=min(rh, rw) // 2,
            )

            # Find the Ball Valve name from specific templates
            ball_name = None
            for _, sname in specific_tmpls:
                if "ball" in sname.lower():
                    ball_name = sname
                    break

            if circles is not None and ball_name:
                reattributed.append({**d, "name": ball_name})
            else:
                # No circle — still a filled valve but not a ball valve.
                # Check aspect ratio: valve bodies are elongated (2:1),
                # spectacle plates are roughly square. If the detection is
                # clearly elongated, it's a filled valve (gate/globe/check).
                # Find the gate valve name as a safe fallback for generic
                # filled valves (gate valve is the simplest body shape).
                aspect = max(d["w"], d["h"]) / max(1, min(d["w"], d["h"]))
                gate_name = None
                for _, sname in specific_tmpls:
                    if "gate" in sname.lower():
                        gate_name = sname
                        break
                if aspect >= 1.5 and gate_name:
                    # Elongated shape → valve body, label as gate valve
                    reattributed.append({**d, "name": gate_name})
                else:
                    reattributed.append(d)

        final_dets = reattributed

    return final_dets


def _detect_instrument_circles(
    gray: np.ndarray,
    main_bounds: tuple[int, int, int, int],
) -> list[dict]:
    """Detect circular instrument bubbles using Hough transform."""
    x0, y0, x1, y1 = main_bounds
    main_area = gray[y0:y1, x0:x1]

    _, binary = cv2.threshold(main_area, 200, 255, cv2.THRESH_BINARY)
    blurred = cv2.GaussianBlur(binary, (3, 3), 0)

    circles = cv2.HoughCircles(
        blurred, cv2.HOUGH_GRADIENT,
        dp=1, minDist=30,
        param1=80, param2=25,
        minRadius=15, maxRadius=40,
    )

    if circles is None:
        return []

    dets = []
    circles = np.round(circles[0]).astype(int)
    for cx, cy, r in circles:
        # Validate: instrument circles have mostly white interior
        mask = np.zeros_like(main_area)
        cv2.circle(mask, (cx, cy), max(1, r - 2), 255, -1)
        interior = main_area[mask > 0]
        if len(interior) == 0 or np.mean(interior) < 160:
            continue

        dets.append({
            "x": int(cx - r + x0), "y": int(cy - r + y0),
            "w": int(2 * r), "h": int(2 * r),
            "score": float(min(0.95, np.mean(interior) / 255)),
            "name": "Instrument", "angle": 0,
        })

    # NMS for overlapping circles
    final = []
    for d in sorted(dets, key=lambda x: x["score"], reverse=True):
        overlap = False
        dcx = d["x"] + d["w"] / 2
        dcy = d["y"] + d["h"] / 2
        for k in final:
            kcx = k["x"] + k["w"] / 2
            kcy = k["y"] + k["h"] / 2
            dist = np.sqrt((dcx - kcx) ** 2 + (dcy - kcy) ** 2)
            if dist < (d["w"] + k["w"]) * 0.25:
                overlap = True
                break
        if not overlap:
            final.append(d)

    return final


def _read_instrument_bubble_text(
    page, dpi: int, inst_dets: list[dict],
) -> list[tuple[str, str]]:
    """Extract text from inside each detected instrument bubble.

    P&ID instrument bubbles typically contain:
      - Top: function letters (e.g. "FT", "PT", "LI")
      - Bottom: loop number (e.g. "101", "3042")

    Returns list of (tag, description) tuples aligned with inst_dets.
    tag = "FT-101", description = "Flow Transmitter 101"
    If no text found, returns ("", "Instrument bubble").
    """
    import re

    if page is None or not inst_dets:
        return [("", "Instrument bubble") for _ in inst_dets]

    scale = dpi / 72.0
    rotation = page.rotation % 360
    mb = page.mediabox
    mb_w, mb_h = mb.width, mb.height

    words = page.get_text("words")
    if not words:
        return [("", "Instrument bubble") for _ in inst_dets]

    # Transform word coordinates from mediabox to visual pixel space
    vis_words = []
    for w in words:
        x0, y0, x1, y1, text = w[0], w[1], w[2], w[3], w[4]
        if rotation == 90:
            vx0 = (mb_h - y1) * scale
            vy0 = x0 * scale
            vx1 = (mb_h - y0) * scale
            vy1 = x1 * scale
        elif rotation == 180:
            vx0 = (mb_w - x1) * scale
            vy0 = (mb_h - y1) * scale
            vx1 = (mb_w - x0) * scale
            vy1 = (mb_h - y0) * scale
        elif rotation == 270:
            vx0 = y0 * scale
            vy0 = (mb_w - x1) * scale
            vx1 = y1 * scale
            vy1 = (mb_w - x0) * scale
        else:  # 0
            vx0 = x0 * scale
            vy0 = y0 * scale
            vx1 = x1 * scale
            vy1 = y1 * scale
        vis_words.append((vx0, vy0, vx1, vy1, text.strip()))

    results = []
    for d in inst_dets:
        # Circle bounding box in pixel space — expand slightly to catch text
        cx = d["x"] + d["w"] / 2
        cy = d["y"] + d["h"] / 2
        r = max(d["w"], d["h"]) / 2
        search_r = r * 1.15  # slightly larger to catch text at edges

        # Find words whose center falls within the circle
        inside_words = []
        for vx0, vy0, vx1, vy1, text in vis_words:
            wcx = (vx0 + vx1) / 2
            wcy = (vy0 + vy1) / 2
            dist = ((wcx - cx) ** 2 + (wcy - cy) ** 2) ** 0.5
            if dist <= search_r:
                inside_words.append((vx0, vy0, vx1, vy1, text))

        if not inside_words:
            results.append(("", "Instrument bubble"))
            continue

        # Sort by vertical position (top to bottom)
        inside_words.sort(key=lambda w: w[1])

        # Separate into letter parts (alpha) and number parts (digits)
        letters = []
        numbers = []
        for _, vy0, _, vy1, text in inside_words:
            # Clean the text — remove dots, dashes, slashes for classification
            cleaned = re.sub(r"[.\-/\\]", "", text)
            if re.match(r"^[A-Za-z]+$", cleaned):
                letters.append(text.upper())
            elif re.match(r"^[0-9]+$", cleaned):
                numbers.append(text)
            elif re.match(r"^[A-Za-z]+[0-9]+$", cleaned):
                # Combined like "FT101" — split
                m = re.match(r"^([A-Za-z]+)([0-9]+)$", cleaned)
                if m:
                    letters.append(m.group(1).upper())
                    numbers.append(m.group(2))
            elif re.match(r"^[0-9]+[A-Za-z]+$", cleaned):
                # Reversed like "101FT"
                m = re.match(r"^([0-9]+)([A-Za-z]+)$", cleaned)
                if m:
                    numbers.append(m.group(1))
                    letters.append(m.group(2).upper())

        letter_part = "".join(letters) if letters else ""
        number_part = "-".join(numbers) if numbers else ""

        # Validate: real instrument tags have 1-5 letters + a loop number
        # Reject: long text (false circles in notes area), letters-only without
        # a number (likely random words), number-only (partial read)
        if (len(letter_part) > 5
            or (letter_part and not number_part)
            or (not letter_part)):
            results.append(("", "Instrument bubble"))
            continue

        if letter_part and number_part:
            tag = f"{letter_part}-{number_part}"
        elif letter_part:
            tag = letter_part
        elif number_part:
            tag = number_part
        else:
            tag = ""

        # Build description from ISA function letters
        # First letter = measured variable, subsequent = function
        ISA_VARIABLES = {
            "A": "Analysis", "B": "Burner", "C": "Conductivity",
            "D": "Density", "E": "Voltage", "F": "Flow",
            "G": "Gauging", "H": "Hand", "I": "Current",
            "J": "Power", "K": "Time", "L": "Level",
            "M": "Moisture", "N": "User Choice", "O": "User Choice",
            "P": "Pressure", "Q": "Quantity", "R": "Radiation",
            "S": "Speed", "T": "Temperature", "U": "Multivariable",
            "V": "Vibration", "W": "Weight", "X": "Unclassified",
            "Y": "Event", "Z": "Position",
        }
        ISA_FUNCTIONS = {
            "A": "Alarm", "C": "Controller", "D": "Differential",
            "E": "Element", "G": "Glass/Gauge", "H": "High",
            "I": "Indicator", "K": "Control Station", "L": "Low",
            "O": "Orifice", "Q": "Totalizer", "R": "Recorder",
            "S": "Switch", "T": "Transmitter", "V": "Valve",
            "X": "Unclassified", "Y": "Relay", "Z": "Driver",
        }
        # Common P&ID abbreviation overrides (industry conventions)
        COMMON_ABBREVS = {
            "MOV": "Motor Operated Valve",
            "ESD": "Emergency Shutdown",
            "RO": "Restriction Orifice",
            "HCV": "Hand Control Valve",
            "HIC": "Hand Indicating Controller",
            "SOV": "Solenoid Operated Valve",
            "XV": "On/Off Valve",
            "XVA": "On/Off Valve A",
            "XVB": "On/Off Valve B",
        }
        if letter_part:
            if letter_part in COMMON_ABBREVS:
                desc = COMMON_ABBREVS[letter_part]
            else:
                variable = ISA_VARIABLES.get(letter_part[0], letter_part[0])
                funcs = [ISA_FUNCTIONS.get(ch, ch) for ch in letter_part[1:]]
                desc = variable
                if funcs:
                    desc += " " + " ".join(funcs)
            if number_part:
                desc += f" {number_part}"
        else:
            desc = "Instrument bubble"

        results.append((tag, desc))

    return results


def detect_from_image(
    image_path: Path,
    dpi: int = 300,
    output_dir: Path | None = None,
) -> list[DetectionElement]:
    """Full detection pipeline: legend extraction → template matching → instrument detection.

    Args:
        image_path: Path to the rendered PNG (at given DPI)
        dpi: DPI of the rendered image (for coordinate normalization)
        output_dir: Directory to save cached templates for later reuse

    Returns:
        List of DetectionElement with normalized bounding boxes (0-1)
    """
    import fitz

    # If PDF, render at target DPI
    if str(image_path).lower().endswith(".pdf"):
        doc = fitz.open(str(image_path))
        page = doc[0]
        pix = page.get_pixmap(dpi=dpi)
        img_array = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.h, pix.w, pix.n)
        if pix.n == 4:
            img_array = cv2.cvtColor(img_array, cv2.COLOR_RGBA2BGR)
        elif pix.n == 3:
            img_array = cv2.cvtColor(img_array, cv2.COLOR_RGB2BGR)
        gray = cv2.cvtColor(img_array, cv2.COLOR_BGR2GRAY)
    else:
        gray = cv2.imread(str(image_path), cv2.IMREAD_GRAYSCALE)

    img_h, img_w = gray.shape

    # 1. Find legend column borders
    vert_lines = _find_legend_columns(gray)
    if not vert_lines or len(vert_lines) < 2:
        # Fallback: assume legend is in the right 25% of the drawing
        vert_lines = [int(img_w * 0.78), int(img_w * 0.84)]

    # Main drawing area (everything left of the legend)
    main_x_end = vert_lines[0] - 10
    main_y_end = int(img_h * 0.97)
    main_bounds = (0, 0, main_x_end, main_y_end)

    # 2. Extract symbol templates from legend
    templates, legend_col_left, legend_col_right = _extract_legend_symbols(gray, vert_lines)

    # 2a. Extract text labels from the PDF legend (instead of hardcoded SYMBOL_ORDER)
    pdf_page = None
    if str(image_path).lower().endswith(".pdf"):
        pdf_page = page  # already opened above

    if pdf_page and templates:
        extracted_labels = _extract_legend_labels(
            pdf_page, dpi, templates, legend_col_left, legend_col_right
        )
    else:
        extracted_labels = ["" for _ in templates]

    # Map templates to names — use the EXACT label from the legend as the name.
    # Catalog is only used for subtype/tag_prefix/category lookups.
    matchable_templates = []
    matchable_names = []
    for i, tmpl in enumerate(templates):
        label = extracted_labels[i] if i < len(extracted_labels) else ""
        if not label:
            continue

        # Use catalog match only for subtype/prefix — the NAME is the label itself
        match = _match_label_to_catalog(label)
        if match:
            catalog_key = match[0]
            # Register the label in the catalog so thresholds/confusable pairs work
            if label != catalog_key and label not in VALVE_CATALOG and label not in FITTING_CATALOG:
                cat = VALVE_CATALOG.get(catalog_key) or FITTING_CATALOG.get(catalog_key)
                if cat:
                    VALVE_CATALOG[label] = cat
                    # Copy threshold from catalog entry
                    if catalog_key in THRESHOLDS:
                        THRESHOLDS[label] = THRESHOLDS[catalog_key]
                    # Copy confusable pair mapping
                    if catalog_key in CONFUSABLE_PAIRS:
                        rival_key = CONFUSABLE_PAIRS[catalog_key]
                        CONFUSABLE_PAIRS[label] = rival_key
        else:
            # No catalog match — skip non-symbol items (lines, headers, etc.)
            label_lower = label.lower()
            if not any(kw in label_lower for kw in ["valve", "reducer", "spectacle", "plate"]):
                continue
            # Create a dynamic catalog entry
            subtype = label.lower().replace(" ", "_").replace(".", "").replace("-", "_")
            prefix = "".join(w[0] for w in label.split() if w).upper()[:3]
            VALVE_CATALOG[label] = (subtype, prefix, label)

        matchable_templates.append(tmpl)
        matchable_names.append(label)  # the legend text IS the name

    # 2b. Cache templates for add-element feature
    if output_dir and matchable_templates:
        save_templates(matchable_templates, matchable_names, output_dir)

    # 3. Template matching
    valve_dets = _match_templates(gray, matchable_templates, matchable_names, main_bounds)

    # 4. Instrument circle detection + text extraction
    inst_dets = _detect_instrument_circles(gray, main_bounds)
    inst_texts = _read_instrument_bubble_text(pdf_page, dpi, inst_dets)

    # 5. Convert to DetectionElement with normalized coordinates
    # Build template lookup for valve state analysis
    tmpl_by_name = {}
    for tmpl_data, name in zip(matchable_templates, matchable_names):
        tmpl_by_name[name] = tmpl_data

    elements = []
    tag_counter = {}

    for d in valve_dets:
        name = d["name"]  # this is the legend label text directly
        catalog = VALVE_CATALOG.get(name) or FITTING_CATALOG.get(name)
        if not catalog:
            continue
        subtype, prefix, _ = catalog
        desc = name  # the legend label IS the description

        # For valve templates, infer N.O./N.C. state from shading
        if name in VALVE_CATALOG and name in tmpl_by_name:
            rx, ry, rw, rh = d["x"], d["y"], d["w"], d["h"]
            region = gray[max(0, ry):min(img_h, ry + rh),
                          max(0, rx):min(img_w, rx + rw)]
            if region.size > 0:
                tmpl_img = tmpl_by_name[name]["image"]
                state, _, _ = _detect_valve_state(tmpl_img, region)
                if state == "N.C.":
                    subtype = subtype + "_nc"
                    desc = desc + " - Normally Closed"

        # Generate sequential tag
        tag_counter[prefix] = tag_counter.get(prefix, 0) + 1
        tag = f"{prefix}-{tag_counter[prefix]:03d}"

        elements.append(DetectionElement(
            id=str(uuid.uuid4()),
            type="valve" if name in VALVE_CATALOG else "equipment",
            subtype=subtype,
            tag=tag,
            confidence=round(d["score"], 3),
            bbox=BBox(
                x=round(d["x"] / img_w, 4),
                y=round(d["y"] / img_h, 4),
                w=round(d["w"] / img_w, 4),
                h=round(d["h"] / img_h, 4),
                angle=d.get("angle", 0),
            ),
            description=desc,
        ))

    for i, d in enumerate(inst_dets):
        extracted_tag, extracted_desc = inst_texts[i]
        if extracted_tag:
            tag = extracted_tag
        else:
            tag_counter["INST"] = tag_counter.get("INST", 0) + 1
            tag = f"INST-{tag_counter['INST']:03d}"

        elements.append(DetectionElement(
            id=str(uuid.uuid4()),
            type="instrument",
            subtype="instrument_bubble",
            tag=tag,
            confidence=round(d["score"], 3),
            bbox=BBox(
                x=round(d["x"] / img_w, 4),
                y=round(d["y"] / img_h, 4),
                w=round(d["w"] / img_w, 4),
                h=round(d["h"] / img_h, 4),
            ),
            description=extracted_desc,
        ))

    # 6. Add legend symbol source boxes (so the user can see what was used for matching)
    for tmpl, name in zip(matchable_templates, matchable_names):
        catalog = VALVE_CATALOG.get(name) or FITTING_CATALOG.get(name)
        lx1, lx2 = tmpl["legend_x"]
        ly1, ly2 = tmpl["legend_y"]

        elements.append(DetectionElement(
            id=str(uuid.uuid4()),
            type="legend_item",
            subtype=catalog[0] if catalog else "unknown",
            tag=name,
            confidence=1.0,
            bbox=BBox(
                x=round(lx1 / img_w, 4),
                y=round(ly1 / img_h, 4),
                w=round((lx2 - lx1) / img_w, 4),
                h=round((ly2 - ly1) / img_h, 4),
            ),
            description=f"Legend: {name}",
        ))

    return elements
