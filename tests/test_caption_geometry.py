"""The drawn caption box is the authority the collision policy is checked against."""

from __future__ import annotations

import pytest

from clipforge.hero.caption_geometry import (
    CaptionGeometryError,
    caption_boxes_from_report,
    clearance_violations,
    plate_model_violations,
    require_clearance,
    vertical_clearance,
)
from clipforge.hero.creative_layout import Box

# The Arabic stack case, measured on the rendered frame-000023 of run
# 740bb2d4-202b-487e-ab75-c5ff34cb3e60: the plate draws at 1430-1509 and the
# diagram card at 1520-1799, an 11 px gap.
ARABIC_PLATE = Box(left=158, top=1430, width=700, height=79)
ARABIC_CARD = Box(left=224, top=1520, width=655, height=279)


def test_report_boxes_are_read_per_frame() -> None:
    report = {
        "caption_boxes": {
            "23": [{"left": 158, "top": 1430, "width": 700, "height": 79}],
            "35": [],
            "junk": [{"left": "x"}],
        }
    }
    boxes = caption_boxes_from_report(report)
    assert boxes == {23: [ARABIC_PLATE]}


def test_report_without_boxes_reads_as_empty() -> None:
    assert caption_boxes_from_report({}) == {}
    assert caption_boxes_from_report({"caption_boxes": None}) == {}


def test_clearance_measures_the_vertical_gap_only_when_they_share_columns() -> None:
    assert vertical_clearance(ARABIC_PLATE, ARABIC_CARD) == 11
    assert vertical_clearance(ARABIC_CARD, ARABIC_PLATE) == 11
    apart = Box(left=900, top=1520, width=100, height=100)
    assert vertical_clearance(ARABIC_PLATE, apart) is None
    overlapping = Box(left=224, top=1400, width=655, height=279)
    assert vertical_clearance(ARABIC_PLATE, overlapping) < 0


def test_eleven_pixels_fails_the_twenty_four_pixel_gap() -> None:
    violations = clearance_violations({23: [ARABIC_PLATE]}, {23: [ARABIC_CARD]})
    assert len(violations) == 1
    assert "11 px clearance" in violations[0]
    assert "24 px gap" in violations[0]


def test_the_gap_passes_once_the_graphic_is_placed_clear() -> None:
    clear = Box(left=224, top=ARABIC_PLATE.bottom + 24, width=655, height=279)
    assert clearance_violations({23: [ARABIC_PLATE]}, {23: [clear]}) == []


def test_a_clear_graphic_raises_nothing() -> None:
    clear = Box(left=224, top=ARABIC_PLATE.bottom + 24, width=655, height=279)
    require_clearance({23: [ARABIC_PLATE]}, {23: [clear]})


def test_a_graphic_inside_the_gap_raises_with_the_frame() -> None:
    with pytest.raises(CaptionGeometryError) as error:
        require_clearance({23: [ARABIC_PLATE]}, {23: [ARABIC_CARD]})
    assert "frame 23" in str(error.value)


def test_the_plate_model_drift_is_a_failure_not_a_surprise() -> None:
    # Declared y 1360 at font 54 predicts 1360-1484; the renderer drew 1430-1509.
    violations = plate_model_violations({23: [ARABIC_PLATE]}, {23: (1360, 54)})
    assert len(violations) == 1
    assert "predicts y 1360 height" in violations[0]
    assert "drew y 1430 height 79" in violations[0]


def test_the_plate_model_passes_when_it_matches_the_drawn_box() -> None:
    assert plate_model_violations({23: [ARABIC_PLATE]}, {23: (1430, 18)}) == []
