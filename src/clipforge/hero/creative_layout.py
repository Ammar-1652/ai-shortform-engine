"""Deterministic sticky-grid layout contract.

One resolver owns the geometry that both authorization and rendering use. The
renderer must not apply a different minimum card size than the validator
assumes, and the occupied extent reported here must describe the pixels the
renderer actually paints: cards, gap, border, shadow and the entry travel that
starts outside the settled grid.

The mirrored TypeScript implementation lives in
``apps/renderer/src/hero/creative-layout.ts``. ``apps/renderer/src/hero/creative-layout.fixtures.json``
holds the shared cases that both sides must reproduce exactly.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

Axis = Literal["x", "y"]

# Admitted component limits. These are the renderer's real floors, not
# cosmetic defaults: a card smaller than this cannot carry a legible asset.
CARD_MIN_PX = 96
CARD_MAX_COUNT = 4
GAP_MAX_PX = 80
# Entry transform: cards start offset along the travel axis and settle to zero.
ENTRY_TRAVEL_PX: dict[str, int] = {"x": 52, "y": 42}
BORDER_PX = 2
SHADOW_BLUR_PX = 30
SHADOW_OFFSET_Y_PX = 14
# Decoration envelope around the settled cards, derived from the renderer style.
PAD_SIDE_PX = BORDER_PX + SHADOW_BLUR_PX
PAD_BOTTOM_PX = BORDER_PX + SHADOW_BLUR_PX + SHADOW_OFFSET_Y_PX


class CreativeLayoutError(ValueError):
    """A configuration that the renderer cannot honour without changing meaning."""


@dataclass(frozen=True)
class StickyGridCard:
    """One settled card rectangle, relative to the declared grid box."""

    index: int
    left: int
    top: int
    width: int
    height: int


@dataclass(frozen=True)
class StickyGridLayout:
    """Resolved sticky-grid geometry in the event's local coordinate space."""

    axis: Axis
    count: int
    gap_px: int
    card_width: int
    card_height: int
    entry_travel_px: int
    cards: tuple[StickyGridCard, ...]
    content_width: int
    content_height: int
    # Inclusive-exclusive box relative to the declared grid origin.
    occupied_left: int
    occupied_top: int
    occupied_right: int
    occupied_bottom: int


def resolve_sticky_grid_layout(
    *,
    axis: Axis,
    count: int,
    gap_px: int,
    width: int,
    height: int,
) -> StickyGridLayout:
    """Resolve the single authoritative sticky-grid layout or reject it.

    Raises CreativeLayoutError when the declared box cannot hold the requested
    cards at the renderer's minimum size. Nothing downstream may silently clamp
    a card past the declared box.
    """

    if axis not in ("x", "y"):
        raise CreativeLayoutError(f"sticky grid axis must be x or y, got {axis!r}")
    if count < 1 or count > CARD_MAX_COUNT:
        raise CreativeLayoutError(f"sticky grid supports 1-{CARD_MAX_COUNT} cards, got {count}")
    if gap_px < 0 or gap_px > GAP_MAX_PX:
        raise CreativeLayoutError(f"sticky grid gap must be 0-{GAP_MAX_PX}px, got {gap_px}")
    if width < 1 or height < 1:
        raise CreativeLayoutError("sticky grid box must have a positive width and height")

    along = width if axis == "x" else height
    per_card = (along - gap_px * (count - 1)) // count
    if per_card < CARD_MIN_PX:
        raise CreativeLayoutError(
            "sticky grid cards cannot fit: "
            f"{count} cards with {gap_px}px gaps need at least "
            f"{CARD_MIN_PX * count + gap_px * (count - 1)}px along {axis}, "
            f"the declared box allows {along}px"
        )

    card_width = per_card if axis == "x" else width
    card_height = height if axis == "x" else per_card
    cards = tuple(
        StickyGridCard(
            index=index,
            left=index * (per_card + gap_px) if axis == "x" else 0,
            top=0 if axis == "x" else index * (per_card + gap_px),
            width=card_width,
            height=card_height,
        )
        for index in range(count)
    )

    content_width = count * per_card + (count - 1) * gap_px if axis == "x" else width
    content_height = height if axis == "x" else count * per_card + (count - 1) * gap_px
    travel = ENTRY_TRAVEL_PX[axis]
    return StickyGridLayout(
        axis=axis,
        count=count,
        gap_px=gap_px,
        card_width=card_width,
        card_height=card_height,
        entry_travel_px=travel,
        cards=cards,
        content_width=content_width,
        content_height=content_height,
        occupied_left=-PAD_SIDE_PX,
        occupied_top=-PAD_SIDE_PX,
        occupied_right=content_width + PAD_SIDE_PX + (travel if axis == "x" else 0),
        occupied_bottom=content_height + PAD_BOTTOM_PX + (travel if axis == "y" else 0),
    )


__all__ = [
    "CARD_MAX_COUNT",
    "CARD_MIN_PX",
    "CreativeLayoutError",
    "StickyGridCard",
    "StickyGridLayout",
    "resolve_sticky_grid_layout",
]
