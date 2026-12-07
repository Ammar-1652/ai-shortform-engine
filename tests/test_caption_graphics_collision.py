"""Caption and creative-graphic collision policy (round-39 section 3.2)."""

from __future__ import annotations

import pytest

from clipforge.errors import MediaError
from clipforge.hero.advanced_build import _resolve_diagram_collisions
from clipforge.hero.creative_layout import Box, caption_lane, resolve_meaningful_box
from clipforge.schemas.advanced import (
    DiagramEvent,
    DiagramPayload,
    MotionPurpose,
    OutputInterval,
    TypographyEvent,
)

FRAME_HEIGHT = 1920
SAFE_BOTTOM = FRAME_HEIGHT - 120


def _diagram(x: int, y: int, width: int = 840, height: int = 360) -> DiagramEvent:
    return DiagramEvent(
        event_id="diagram-comparison-1",
        interval=OutputInterval(output_start_us=400_000, output_end_us=1_200_000),
        purpose=MotionPurpose.COMPARISON,
        component_id="number-comparison-v1",
        payload=DiagramPayload(
            kind="number_comparison",
            left_label="before",
            right_label="after",
            left_value=12,
            right_value=20,
        ),
        x=x,
        y=y,
        width=width,
        height=height,
    )


def _context_line(y: int = 280, font_size: int = 48) -> TypographyEvent:
    return TypographyEvent(
        event_id="context-line-1",
        interval=OutputInterval(output_start_us=0, output_end_us=1_200_000),
        purpose=MotionPurpose.KEY_PHRASE,
        component_id="context-line-v1",
        text="What does this moment reveal?",
        x=96,
        y=y,
        font_size=font_size,
        emoji="\u2728",
    )


def _caption(y: int, font_size: int = 54) -> TypographyEvent:
    return _context_line(y=y, font_size=font_size)


def test_box_overlap_and_area() -> None:
    a = Box(left=0, top=0, width=100, height=100)
    b = Box(left=50, top=50, width=100, height=100)
    c = Box(left=200, top=0, width=10, height=10)
    assert a.overlaps(b)
    assert a.intersection_area(b) == 2500
    assert not a.overlaps(c)
    assert a.intersection_area(c) == 0


def test_caption_lane_is_the_union_of_authoritative_boxes() -> None:
    assert caption_lane([]) is None
    lane = caption_lane([Box(72, 1400, 900, 80), Box(96, 280, 888, 120)])
    assert lane is not None
    assert (lane.left, lane.top, lane.right, lane.bottom) == (72, 280, 984, 1480)


def test_a_clear_graphic_is_left_alone() -> None:
    lane = caption_lane([Box(72, 1400, 900, 80)])
    box = Box(120, 400, 840, 360)
    moved, reason = resolve_meaningful_box(box, lane, frame_height=FRAME_HEIGHT)
    assert moved == box
    assert "clear" in reason


def test_an_overlapping_graphic_moves_above_the_caption_lane() -> None:
    lane = caption_lane([Box(72, 1400, 900, 80)])
    box = Box(120, 1400, 840, 360)
    moved, reason = resolve_meaningful_box(box, lane, frame_height=FRAME_HEIGHT)
    assert moved is not None
    assert moved.bottom <= lane.top
    assert "above" in reason


def test_an_overlapping_graphic_moves_below_when_there_is_no_room_above() -> None:
    lane = caption_lane([Box(72, 400, 900, 80)])
    box = Box(120, 420, 840, 200)
    moved, reason = resolve_meaningful_box(box, lane, frame_height=FRAME_HEIGHT)
    assert moved is not None
    assert moved.top >= lane.bottom
    assert "below" in reason


def test_a_graphic_that_only_fits_when_scaled_is_scaled_not_dropped() -> None:
    lane = caption_lane([Box(72, 260, 900, 1240)])
    box = Box(120, 400, 840, 400)
    moved, reason = resolve_meaningful_box(box, lane, frame_height=FRAME_HEIGHT)
    assert moved is not None
    assert "scaled" in reason
    assert moved.height < box.height
    assert moved.top >= lane.bottom or moved.bottom <= lane.top


def test_a_graphic_with_no_safe_position_is_refused() -> None:
    lane = Box(left=72, top=240, width=900, height=1400)
    box = Box(120, 300, 840, 1200)
    moved, reason = resolve_meaningful_box(box, lane, frame_height=FRAME_HEIGHT)
    assert moved is None
    assert "no position" in reason


def test_the_plan_keeps_a_diagram_off_the_caption_lane() -> None:
    diagrams = [_diagram(120, 1400)]
    resolved = _resolve_diagram_collisions(diagrams, [_context_line()], [_caption(1400)])
    assert len(resolved) == 1
    placed = resolved[0]
    assert placed is not diagrams[0]
    assert placed.height <= 360
    assert placed.y >= 1475 or placed.y + placed.height <= 280
    assert placed.y + placed.height <= SAFE_BOTTOM
    assert placed.y >= 240


def test_a_clear_diagram_passes_through_untouched() -> None:
    diagrams = [_diagram(120, 700)]
    resolved = _resolve_diagram_collisions(diagrams, [], [_caption(1400)])
    assert resolved == diagrams


def test_a_diagram_the_plan_cannot_place_fails_it() -> None:
    diagrams = [_diagram(120, 300, width=840, height=600)]
    with pytest.raises(MediaError) as error:
        _resolve_diagram_collisions(
            diagrams, [_context_line(y=240, font_size=96)], [_caption(1200, font_size=160)]
        )
    assert "caption lane" in str(error.value)
