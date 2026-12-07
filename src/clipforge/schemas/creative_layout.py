"""Shared bounded geometry rules for creative spatial layouts."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class StickyGridLayout:
    count: int
    axis: str
    gap: int
    card_width: int
    card_height: int
    occupied_width: int
    occupied_height: int
    entry_travel: int
    border: int
    shadow_extent: int


def resolve_sticky_grid_layout(width: int, height: int, count: int, gap: int, axis: str) -> StickyGridLayout:
    """Resolve the exact card geometry consumed by the Remotion component."""
    normalized_count = max(1, min(4, int(count)))
    normalized_gap = max(0, int(gap))
    if axis not in {"x", "y"}:
        raise ValueError("sticky grid axis must be x or y")
    card_width = (
        (width - normalized_gap * (normalized_count - 1)) // normalized_count
        if axis == "x"
        else width
    )
    card_height = (
        height
        if axis == "x"
        else (height - normalized_gap * (normalized_count - 1)) // normalized_count
    )
    if card_width < 80 or card_height < 80:
        raise ValueError("sticky grid cards do not fit the declared region")
    entry_travel = 52 if axis == "x" else 42
    border = 2
    shadow_extent = 18
    extent = 2 * (entry_travel + border + shadow_extent)
    return StickyGridLayout(
        count=normalized_count,
        axis=axis,
        gap=normalized_gap,
        card_width=card_width,
        card_height=card_height,
        occupied_width=width + extent,
        occupied_height=height + extent,
        entry_travel=entry_travel,
        border=border,
        shadow_extent=shadow_extent,
    )
