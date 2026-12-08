"""Caption geometry evidence: the drawn caption box outranks any estimate.

The caption plate is bottom-pinned and its font is shrunk until the line fits, so
neither the caption event's declared ``y`` nor ``lines * fontSize * 1.25 + 56``
reproduces where the plate paints. ``CaptionPlate`` therefore publishes the box it
actually drew (``data-caption-box``), the renderer's diagnostic page collects it per
frame, and this module turns those boxes into the checks the collision policy needs:

* a meaningful graphic keeps at least ``gap`` px of clearance from the drawn plate;
* the Python plate model still agrees with the drawn box within a small tolerance,
  so a silent drift between the model and the renderer is a test failure, not a
  surprise in a later render.
"""

from __future__ import annotations

import json
from collections.abc import Mapping, Sequence
from pathlib import Path

from clipforge.hero.creative_layout import Box, caption_plate_height

CAPTION_GAP_PX = 24
PLATE_MODEL_TOLERANCE_PX = 12


class CaptionGeometryError(ValueError):
    """A caption box or a graphic placement contradicts the drawn evidence."""

    def __init__(self, violations: tuple[str, ...]) -> None:
        super().__init__("; ".join(violations))
        self.violations = violations


def _box(payload: Mapping[str, object]) -> Box:
    return Box(
        left=int(payload["left"]),  # type: ignore[arg-type]
        top=int(payload["top"]),  # type: ignore[arg-type]
        width=int(payload["width"]),  # type: ignore[arg-type]
        height=int(payload["height"]),  # type: ignore[arg-type]
    )


def caption_boxes_from_report(
    report: Mapping[str, object],
) -> dict[int, list[Box]]:
    """Read the drawn caption boxes the renderer published, keyed by frame."""
    raw = report.get("caption_boxes")
    if not isinstance(raw, Mapping):
        return {}
    boxes: dict[int, list[Box]] = {}
    for frame, entries in raw.items():
        if not isinstance(entries, Sequence):
            continue
        parsed: list[Box] = []
        for entry in entries:
            if not isinstance(entry, Mapping):
                continue
            try:
                parsed.append(_box(entry))
            except (KeyError, TypeError, ValueError):
                continue
        if parsed:
            boxes[int(frame)] = parsed
    return boxes


def load_recorded_boxes(path: Path) -> dict[str, Box]:
    """Caption event id -> the box the renderer drew for it, from prior evidence.

    The plan runs before the frame exists, so the first plan for a caption uses the
    plate model. A render then publishes what it drew; that drawn box is recorded
    here and every later plan places graphics against the drawn box instead.
    """
    if not path.is_file():
        return {}
    payload = json.loads(path.read_text(encoding="utf-8"))
    captions = payload.get("captions") if isinstance(payload, Mapping) else None
    if not isinstance(captions, Mapping):
        return {}
    recorded: dict[str, Box] = {}
    for event_id, box in captions.items():
        if isinstance(box, Mapping):
            try:
                recorded[str(event_id)] = _box(box)
            except (KeyError, TypeError, ValueError):
                continue
    return recorded


def vertical_clearance(first: Box, second: Box) -> int | None:
    """Vertical gap between two boxes, or None when they are horizontally apart."""
    if first.right <= second.left or second.right <= first.left:
        return None
    if first.bottom <= second.top:
        return second.top - first.bottom
    if second.bottom <= first.top:
        return first.top - second.bottom
    return -min(first.bottom, second.bottom) + max(first.top, second.top)


def clearance_violations(
    captions: Mapping[int, Sequence[Box]],
    graphics: Mapping[int, Sequence[Box]],
    *,
    gap: int = CAPTION_GAP_PX,
) -> list[str]:
    """Every frame where a graphic comes closer than ``gap`` px to a drawn caption."""
    violations: list[str] = []
    for frame in sorted(set(captions) & set(graphics)):
        for caption in captions[frame]:
            for graphic in graphics[frame]:
                clearance = vertical_clearance(caption, graphic)
                if clearance is None:
                    continue
                if clearance < gap:
                    violations.append(
                        f"frame {frame}: graphic {graphic.left},{graphic.top} "
                        f"{graphic.width}x{graphic.height} has {clearance} px clearance from the "
                        f"drawn caption at {caption.left},{caption.top} "
                        f"{caption.width}x{caption.height}, under the {gap} px gap"
                    )
    return violations


def plate_model_violations(
    published: Mapping[int, Sequence[Box]],
    declared: Mapping[int, tuple[int, int]],
    *,
    tolerance: int = PLATE_MODEL_TOLERANCE_PX,
) -> list[str]:
    """Frames where the Python plate model disagrees with the drawn plate.

    ``declared`` maps a frame to the caption event's ``(y, font_size)``.
    """
    violations: list[str] = []
    for frame in sorted(set(published) & set(declared)):
        y, font_size = declared[frame]
        for box in published[frame]:
            model_top = y
            model_height = caption_plate_height(font_size)
            if abs(model_top - box.top) > tolerance or abs(model_height - box.height) > tolerance:
                violations.append(
                    f"frame {frame}: plate model predicts y {model_top} height {model_height}, "
                    f"the renderer drew y {box.top} height {box.height} "
                    f"(tolerance {tolerance} px)"
                )
    return violations


def require_clearance(
    captions: Mapping[int, Sequence[Box]],
    graphics: Mapping[int, Sequence[Box]],
    *,
    gap: int = CAPTION_GAP_PX,
) -> None:
    """Raise when any graphic sits inside the gap around a drawn caption."""
    violations = clearance_violations(captions, graphics, gap=gap)
    if violations:
        raise CaptionGeometryError(tuple(violations))


__all__ = [
    "CAPTION_GAP_PX",
    "PLATE_MODEL_TOLERANCE_PX",
    "CaptionGeometryError",
    "caption_boxes_from_report",
    "clearance_violations",
    "load_recorded_boxes",
    "plate_model_violations",
    "require_clearance",
    "vertical_clearance",
]
