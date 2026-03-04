"""Mock Q&A engine for Phase 1 MVP.
Parses keywords from questions and matches against existing detections.
"""
import re
from app.models.schemas import DetectionElement

TYPE_KEYWORDS = {
    "valve": ["valve", "valves", "gate valve", "control valve", "check valve",
              "ball valve", "butterfly", "relief valve", "safety valve", "psv", "sv"],
    "instrument": ["instrument", "instruments", "transmitter", "indicator",
                   "controller", "sensor", "measurement", "pt", "ft", "tt", "lt",
                   "pressure", "flow", "temperature", "level"],
    "equipment": ["equipment", "pump", "compressor", "heat exchanger", "vessel",
                  "tank", "column", "reactor", "filter", "motor"],
    "line": ["line", "pipe", "pipeline", "piping", "signal line", "pneumatic"],
    "control_logic": ["control loop", "interlock", "alarm", "logic", "cascade"],
    "text": ["text", "label", "annotation"],
    "note": ["note", "notes", "comment", "revision"],
}


def mock_query(question: str, elements: list[DetectionElement]) -> tuple[str, list[str]]:
    """Process a natural language question against detections.
    Returns (answer_text, list_of_highlighted_element_ids).
    """
    q = question.lower().strip()

    # Check for specific tag patterns (e.g., "FV-3042")
    tag_pattern = re.compile(r'[A-Z]{1,4}-?\d{3,5}[A-B]?', re.IGNORECASE)
    tag_matches = tag_pattern.findall(question)

    if tag_matches:
        matched = []
        for tag_query in tag_matches:
            for e in elements:
                if e.tag and tag_query.upper() in e.tag.upper():
                    matched.append(e)

        if matched:
            tags = ", ".join(e.tag for e in matched if e.tag)
            types = ", ".join(set(e.type for e in matched))
            return (
                f"Found {len(matched)} element(s) matching your query: {tags}. "
                f"These are classified as: {types}. "
                f"I've highlighted them on the drawing for you.",
                [e.id for e in matched]
            )
        else:
            return (
                f"I couldn't find any elements matching '{tag_matches[0]}' "
                f"in this P&ID. Try adjusting the accuracy slider to show more elements, "
                f"or check if the tag format is correct.",
                []
            )

    # Check for type-based queries (longer keywords first to avoid partial matches)
    for elem_type, keywords in TYPE_KEYWORDS.items():
        for kw in sorted(keywords, key=len, reverse=True):
            if kw in q:
                matched = [e for e in elements if e.type == elem_type]

                subtypes = {}
                for e in matched:
                    st = e.subtype or "unspecified"
                    subtypes[st] = subtypes.get(st, 0) + 1

                breakdown = ", ".join(
                    f"{count} {st.replace('_', ' ')}"
                    for st, count in sorted(subtypes.items(), key=lambda x: -x[1])
                )

                avg_conf = sum(e.confidence for e in matched) / max(len(matched), 1)
                return (
                    f"Found {len(matched)} {elem_type.replace('_', ' ')} element(s) "
                    f"in this P&ID. Breakdown: {breakdown}. "
                    f"Average confidence: {avg_conf:.0%}. "
                    f"I've highlighted all of them on the drawing.",
                    [e.id for e in matched]
                )

    # Counting queries
    if any(word in q for word in ["how many", "count", "total", "number of"]):
        type_counts = {}
        for e in elements:
            type_counts[e.type] = type_counts.get(e.type, 0) + 1

        summary = ", ".join(
            f"{count} {t.replace('_', ' ')}(s)"
            for t, count in sorted(type_counts.items(), key=lambda x: -x[1])
        )
        return (
            f"This P&ID contains {len(elements)} detected elements in total: {summary}.",
            [e.id for e in elements]
        )

    # Fallback
    return (
        f"I found {len(elements)} elements in this P&ID. "
        f"Try asking about specific element types (e.g., 'Show me all safety valves') "
        f"or search for specific tags (e.g., 'Where is FV-3042?').",
        []
    )
