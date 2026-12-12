"""4.6: the interval frame count must be the canonical boundary difference.

The reviewed helper floored the duration and multiplied by 30. The renderer derives the same span
from frame boundaries (`frameAtOrAfter(end) - frameAtOrAfter(start)`), and the two disagree as soon
as a boundary is not frame-aligned.
"""

from __future__ import annotations

import pytest

from clipforge.schemas.motion_catalog import motion_graphic_interval_frames

FPS_NUMERATOR = 30
FPS_DENOMINATOR = 1


def renderer_frame_at_or_after(microseconds: int) -> int:
    """Port of apps/renderer/src/hero/program-frames.ts `frameAtOrAfter`."""
    if microseconds <= 0:
        return 0
    frame = (microseconds * FPS_NUMERATOR) // (FPS_DENOMINATOR * 1_000_000)
    while (frame * 1_000_000) // FPS_NUMERATOR < microseconds:
        frame += 1
    return frame


def canonical_span(start_us: int, end_us: int) -> int:
    return max(1, renderer_frame_at_or_after(end_us) - renderer_frame_at_or_after(start_us))


@pytest.mark.parametrize(
    "start_us,end_us",
    [
        (400_000, 1_200_000),  # frame-aligned
        (0, 30_000_000),  # checkpoint boundary, 900 frames
        (0, 1_000_001),  # one microsecond past a frame boundary
        (1, 33_334),  # boundaries inside the same frame
        (166_667, 1_033_333),  # neither boundary aligned
        (0, 33_333),  # exactly one frame
        (999_999, 1_000_000),  # one microsecond of span
    ],
)
def test_matches_the_renderer_boundaries(start_us: int, end_us: int) -> None:
    assert motion_graphic_interval_frames(start_us, end_us) == canonical_span(start_us, end_us)


def test_flooring_the_duration_would_disagree() -> None:
    # The reviewed helper returned 30 here; the canonical span is 31.
    assert (1_000_001 * 30) // 1_000_000 == 30
    assert motion_graphic_interval_frames(0, 1_000_001) == 31


def test_repeated_intervals_are_stable() -> None:
    first = motion_graphic_interval_frames(400_000, 1_200_000)
    for _ in range(5):
        assert motion_graphic_interval_frames(400_000, 1_200_000) == first


def test_empty_and_inverted_intervals_never_return_zero() -> None:
    assert motion_graphic_interval_frames(500_000, 500_000) == 1
    assert motion_graphic_interval_frames(600_000, 500_000) == 1


def test_checkpoint_boundaries_are_exact_multiples() -> None:
    for frames in (1, 18, 24, 30, 90, 900):
        assert motion_graphic_interval_frames(0, frames * 1_000_000 // 30) == frames
