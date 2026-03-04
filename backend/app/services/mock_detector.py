"""Mock detection generator for Phase 1 MVP.
Generates realistic-looking P&ID detection elements without any AI.
"""
import uuid
import random
from app.models.schemas import DetectionElement, BBox

VALVE_SUBTYPES = [
    ("gate_valve", "GV"), ("globe_valve", "GLV"), ("control_valve", "FV"),
    ("check_valve", "CV"), ("ball_valve", "BV"), ("butterfly_valve", "BFV"),
    ("relief_valve", "PSV"), ("safety_valve", "SV"),
]

INSTRUMENT_SUBTYPES = [
    ("pressure_transmitter", "PT"), ("flow_transmitter", "FT"),
    ("temperature_transmitter", "TT"), ("level_transmitter", "LT"),
    ("pressure_indicator", "PI"), ("flow_indicator", "FI"),
    ("temperature_indicator", "TI"), ("pressure_controller", "PC"),
    ("flow_controller", "FC"), ("level_controller", "LC"),
]

EQUIPMENT_SUBTYPES = [
    ("pump", "P"), ("compressor", "C"), ("heat_exchanger", "E"),
    ("vessel", "V"), ("tank", "T"), ("column", "COL"),
    ("reactor", "R"), ("filter", "F"), ("motor", "M"),
]

LINE_SUBTYPES = [
    ("pipe", ""), ("signal_line", ""), ("pneumatic_line", ""),
]

TAG_AREAS = ["1", "2", "3", "4", "5"]


def _generate_tag(prefix: str, area: str = None) -> str:
    """Generate a realistic ISA-style tag like FV-3042."""
    area = area or random.choice(TAG_AREAS)
    num = random.randint(100, 999)
    suffix = random.choice(["", "A", "B", ""])
    return f"{prefix}-{area}{num}{suffix}"


def _confidence_distribution() -> float:
    """Generate realistic confidence values — mostly 0.7-0.95."""
    r = random.random()
    if r < 0.05:
        return round(random.uniform(0.30, 0.50), 3)
    elif r < 0.15:
        return round(random.uniform(0.50, 0.70), 3)
    elif r < 0.60:
        return round(random.uniform(0.70, 0.88), 3)
    elif r < 0.90:
        return round(random.uniform(0.88, 0.95), 3)
    else:
        return round(random.uniform(0.95, 0.99), 3)


def _bbox_for_type(element_type: str, region_x: float, region_y: float) -> BBox:
    """Generate appropriately-sized bboxes for each element type."""
    sizes = {
        "valve":        (0.015, 0.025, 0.015, 0.020),
        "instrument":   (0.020, 0.030, 0.020, 0.030),
        "equipment":    (0.040, 0.080, 0.050, 0.100),
        "line":         (0.050, 0.200, 0.003, 0.005),
        "text":         (0.020, 0.060, 0.008, 0.015),
        "control_logic": (0.025, 0.040, 0.025, 0.035),
        "note":         (0.030, 0.060, 0.020, 0.040),
    }
    min_w, max_w, min_h, max_h = sizes.get(element_type, (0.02, 0.04, 0.02, 0.04))
    w = random.uniform(min_w, max_w)
    h = random.uniform(min_h, max_h)

    jitter_x = random.uniform(-0.03, 0.03)
    jitter_y = random.uniform(-0.03, 0.03)
    x = max(0.02, min(0.95 - w, region_x + jitter_x))
    y = max(0.02, min(0.95 - h, region_y + jitter_y))

    return BBox(x=round(x, 4), y=round(y, 4), w=round(w, 4), h=round(h, 4))


def generate_mock_detections(
    image_width: int = 4963,
    image_height: int = 3509,
    seed: int = None,
) -> list[DetectionElement]:
    """Generate a realistic set of mock P&ID detection elements.

    Distributes elements in a P&ID-like layout:
    - Equipment along the center horizontal band
    - Valves on process lines connecting equipment
    - Instruments near equipment and lines
    - Text/tags near elements
    - Lines connecting equipment pairs
    """
    if seed is not None:
        random.seed(seed)

    elements = []
    area = random.choice(TAG_AREAS)

    # Equipment (5-12 pieces) in the central area
    n_equipment = random.randint(5, 12)
    equipment_positions = []
    for i in range(n_equipment):
        subtype, prefix = random.choice(EQUIPMENT_SUBTYPES)
        x = 0.10 + (i / n_equipment) * 0.75
        y = random.uniform(0.25, 0.65)
        equipment_positions.append((x, y))

        elements.append(DetectionElement(
            id=str(uuid.uuid4()),
            type="equipment",
            subtype=subtype,
            tag=_generate_tag(prefix, area),
            confidence=_confidence_distribution(),
            bbox=_bbox_for_type("equipment", x, y),
            description=f"{subtype.replace('_', ' ').title()} in process unit",
        ))

    # Valves (10-25) along connections between equipment
    n_valves = random.randint(10, 25)
    for _ in range(n_valves):
        subtype, prefix = random.choice(VALVE_SUBTYPES)
        eq1, eq2 = random.sample(range(len(equipment_positions)), min(2, len(equipment_positions)))
        mid_x = (equipment_positions[eq1][0] + equipment_positions[eq2][0]) / 2
        mid_y = (equipment_positions[eq1][1] + equipment_positions[eq2][1]) / 2

        elements.append(DetectionElement(
            id=str(uuid.uuid4()),
            type="valve",
            subtype=subtype,
            tag=_generate_tag(prefix, area),
            confidence=_confidence_distribution(),
            bbox=_bbox_for_type("valve", mid_x, mid_y),
            description=f"{subtype.replace('_', ' ').title()} on process line",
        ))

    # Instruments (15-30) near equipment
    n_instruments = random.randint(15, 30)
    for _ in range(n_instruments):
        subtype, prefix = random.choice(INSTRUMENT_SUBTYPES)
        eq_idx = random.randrange(len(equipment_positions))
        eq_x, eq_y = equipment_positions[eq_idx]
        ix = eq_x + random.uniform(-0.08, 0.08)
        iy = eq_y + random.uniform(-0.12, 0.12)

        elements.append(DetectionElement(
            id=str(uuid.uuid4()),
            type="instrument",
            subtype=subtype,
            tag=_generate_tag(prefix, area),
            confidence=_confidence_distribution(),
            bbox=_bbox_for_type("instrument", ix, iy),
            description=f"{subtype.replace('_', ' ').title()} measuring {subtype.split('_')[0]}",
        ))

    # Lines (8-15) connecting equipment
    n_lines = random.randint(8, 15)
    for i in range(n_lines):
        subtype, _ = random.choice(LINE_SUBTYPES)
        eq_idx = i % len(equipment_positions)
        eq_x, eq_y = equipment_positions[eq_idx]
        line_num = f"{random.randint(1,20)}\"-{random.choice(['P','W','S','G'])}-{area}{random.randint(100,999)}"

        elements.append(DetectionElement(
            id=str(uuid.uuid4()),
            type="line",
            subtype=subtype,
            tag=line_num,
            confidence=_confidence_distribution(),
            bbox=_bbox_for_type("line", eq_x, eq_y),
            description=f"{subtype.replace('_', ' ').title()} segment",
        ))

    # Control logic (3-6)
    n_control = random.randint(3, 6)
    for _ in range(n_control):
        x = random.uniform(0.15, 0.85)
        y = random.uniform(0.10, 0.85)
        elements.append(DetectionElement(
            id=str(uuid.uuid4()),
            type="control_logic",
            subtype=random.choice(["control_loop", "interlock", "alarm"]),
            tag=f"LOOP-{area}{random.randint(100,999)}",
            confidence=_confidence_distribution(),
            bbox=_bbox_for_type("control_logic", x, y),
            description="Control loop or interlock logic",
        ))

    # Text/tags (10-20) scattered
    n_text = random.randint(10, 20)
    for _ in range(n_text):
        x = random.uniform(0.05, 0.90)
        y = random.uniform(0.05, 0.90)
        elements.append(DetectionElement(
            id=str(uuid.uuid4()),
            type="text",
            subtype=random.choice(["tag_label", "line_number", "equipment_label", "annotation"]),
            tag=None,
            confidence=_confidence_distribution(),
            bbox=_bbox_for_type("text", x, y),
            description="Text annotation or label",
        ))

    # Notes (2-5) in margins
    n_notes = random.randint(2, 5)
    for _ in range(n_notes):
        x = random.choice([random.uniform(0.02, 0.10), random.uniform(0.85, 0.95)])
        y = random.uniform(0.05, 0.90)
        elements.append(DetectionElement(
            id=str(uuid.uuid4()),
            type="note",
            subtype="annotation",
            tag=f"NOTE {random.randint(1,10)}",
            confidence=_confidence_distribution(),
            bbox=_bbox_for_type("note", x, y),
            description="Engineering note or revision comment",
        ))

    random.seed()  # Reset seed
    return elements
