import csv
import io
from app.models.schemas import DetectionElement, ElementType


def generate_equipment_list(elements: list[DetectionElement]) -> str:
    """Generate equipment list CSV."""
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Tag", "Type", "Subtype", "Description", "Confidence"])

    for e in elements:
        if e.type == ElementType.EQUIPMENT:
            writer.writerow([e.tag or "", e.type.value, e.subtype or "", e.description or "", f"{e.confidence:.0%}"])

    return output.getvalue()


def generate_valve_schedule(elements: list[DetectionElement]) -> str:
    """Generate valve schedule CSV."""
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Tag", "Valve Type", "Description", "Confidence"])

    for e in elements:
        if e.type == ElementType.VALVE:
            writer.writerow([e.tag or "", e.subtype or "valve", e.description or "", f"{e.confidence:.0%}"])

    return output.getvalue()


def generate_instrument_index(elements: list[DetectionElement]) -> str:
    """Generate instrument index CSV."""
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Tag", "Function", "Type", "Description", "Confidence"])

    for e in elements:
        if e.type == ElementType.INSTRUMENT:
            # Extract function code from tag (e.g., FT from FT-1001)
            func = ""
            if e.tag:
                parts = e.tag.split("-")
                if parts:
                    func = parts[0]
            writer.writerow([e.tag or "", func, e.subtype or "", e.description or "", f"{e.confidence:.0%}"])

    return output.getvalue()


def generate_line_list(elements: list[DetectionElement]) -> str:
    """Generate line list CSV."""
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Line Number", "Type", "Description", "Confidence"])

    for e in elements:
        if e.type == ElementType.LINE:
            writer.writerow([e.tag or "", e.subtype or "pipe", e.description or "", f"{e.confidence:.0%}"])

    return output.getvalue()


EXPORT_GENERATORS = {
    "equipment": generate_equipment_list,
    "valves": generate_valve_schedule,
    "instruments": generate_instrument_index,
    "lines": generate_line_list,
}
