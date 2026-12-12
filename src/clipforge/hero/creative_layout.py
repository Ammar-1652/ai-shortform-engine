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

import math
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


def _is_plain_int(value: object) -> bool:
    """True for an integer that is not a bool; mirrors `Number.isSafeInteger` in the renderer."""

    return isinstance(value, int) and not isinstance(value, bool)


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
    # Integer-ness is part of the contract, not a detail: the renderer rounds nothing, so a
    # fractional card or box would paint at a size this resolver never reported. The
    # TypeScript mirror rejects the same inputs with the same messages.
    if not _is_plain_int(count) or count < 1 or count > CARD_MAX_COUNT:
        raise CreativeLayoutError(f"sticky grid supports 1-{CARD_MAX_COUNT} cards, got {count}")
    if not _is_plain_int(gap_px) or gap_px < 0 or gap_px > GAP_MAX_PX:
        raise CreativeLayoutError(f"sticky grid gap must be 0-{GAP_MAX_PX}px, got {gap_px}")
    if not _is_plain_int(width) or not _is_plain_int(height) or width < 1 or height < 1:
        raise CreativeLayoutError("sticky grid box must have a positive integer width and height")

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


# ---------------------------------------------------------------------------
# Caption and creative-graphic collision policy (round-39 section 3.2)
#
# Authoritative captions and required source evidence take precedence over optional
# creative graphics. A meaningful graphic - diagram values, labels, arrows - must not be
# obscured, so a collision is resolved before authorization by moving the graphic, and
# refused when no safe position exists. Decorative backgrounds are the caller's business;
# this module only judges boxes it is given.
# ---------------------------------------------------------------------------

FRAME_WIDTH_PX = 1080
FRAME_HEIGHT_PX = 1920
# Mirrors the drawn caption plate in apps/renderer/src/captions/CaptionPlate.tsx:
# a body caption is `lines * fontSize * 1.25 + 56` px tall and is pinned at the
# caption event's own y, so its box starts where the event says and is taller
# than the text alone by the plate padding.
CAPTION_PLATE_LINE_HEIGHT = 1.25
CAPTION_PLATE_PADDING_PX = 56
CAPTION_LINE_HEIGHT = CAPTION_PLATE_LINE_HEIGHT
CONTEXT_LINE_HEIGHT = 2.4


@dataclass(frozen=True, slots=True)
class Box:
    """An axis-aligned rectangle in frame pixels."""

    left: int
    top: int
    width: int
    height: int

    @property
    def right(self) -> int:
        return self.left + self.width

    @property
    def bottom(self) -> int:
        return self.top + self.height

    def overlaps(self, other: Box) -> bool:
        return (
            self.left < other.right
            and other.left < self.right
            and self.top < other.bottom
            and other.top < self.bottom
        )

    def intersection_area(self, other: Box) -> int:
        width = min(self.right, other.right) - max(self.left, other.left)
        height = min(self.bottom, other.bottom) - max(self.top, other.top)
        if width <= 0 or height <= 0:
            return 0
        return width * height


def caption_plate_height(font_size: int, lines: int = 1) -> int:
    """Height of the caption plate the renderer draws for one caption line."""
    return math.ceil(lines * font_size * CAPTION_PLATE_LINE_HEIGHT + CAPTION_PLATE_PADDING_PX)


def caption_lane(boxes: list[Box]) -> Box | None:
    """The union of the authoritative caption boxes, or None when there are none."""
    if not boxes:
        return None
    left = min(box.left for box in boxes)
    top = min(box.top for box in boxes)
    right = max(box.right for box in boxes)
    bottom = max(box.bottom for box in boxes)
    return Box(left=left, top=top, width=right - left, height=bottom - top)


@dataclass(frozen=True)
class LaneVerdict:
    """What a caption lane stands on, and whether it can certify anything.

    A lane built from boxes the renderer drew is a measurement and can certify that a graphic
    clears the captions. A lane built from the plate model is an estimate: it can still place a
    graphic, but it cannot report "no collision", because nothing in it was measured. The
    distinction lives here rather than in a comment at the call site, because a verdict that
    cannot say what it stood on is not a verdict.
    """

    box: Box | None
    verified: bool
    modelled_ids: tuple[str, ...]

    @property
    def status(self) -> str:
        if self.box is None:
            return "no_captions"
        return "verified" if self.verified else "collision_unverified"

    def describe(self) -> str:
        if self.status == "no_captions":
            return "no caption boxes to clear"
        if self.verified:
            return "every caption box in this lane was drawn by the renderer"
        return (
            "collision_unverified: "
            + ", ".join(self.modelled_ids)
            + " had no recorded box and were placed against the plate model"
        )


def caption_lane_verdict(boxes: list[Box], modelled_ids: tuple[str, ...] = ()) -> LaneVerdict:
    """The caption lane together with what it was built from."""
    return LaneVerdict(box=caption_lane(boxes), verified=not modelled_ids, modelled_ids=tuple(modelled_ids))


def resolve_meaningful_box(
    box: Box,
    lane: Box | None,
    *,
    frame_height: int,
    safe_top: int = 240,
    safe_bottom_margin: int = 120,
    gap: int = 24,
    min_scale: float = 0.6,
) -> tuple[Box | None, str]:
    """Place a meaningful graphic clear of the caption lane.

    Returns the graphic unchanged when it is already clear, a moved copy when a valid
    position exists, and None with a reason when it cannot be placed at all.
    """
    if lane is None or not box.overlaps(lane):
        return box, "clear of the caption lane"
    above = Box(left=box.left, top=lane.top - gap - box.height, width=box.width, height=box.height)
    if above.top >= safe_top:
        return above, "moved above the caption lane"
    below = Box(left=box.left, top=lane.bottom + gap, width=box.width, height=box.height)
    if below.bottom <= frame_height - safe_bottom_margin:
        return below, "moved below the caption lane"
    bands = (
        ("above the caption lane", safe_top, lane.top - gap),
        ("below the caption lane", lane.bottom + gap, frame_height - safe_bottom_margin),
    )
    for label, band_top, band_bottom in bands:
        band_height = band_bottom - band_top
        if band_height <= 0:
            continue
        scale = min(1.0, band_height / box.height)
        if scale < min_scale:
            continue
        width = max(1, int(box.width * scale))
        height = max(1, int(box.height * scale))
        left = box.left + (box.width - width) // 2
        return (
            Box(left=left, top=band_bottom - height, width=width, height=height),
            f"scaled to {scale:.2f} {label}",
        )
    return None, "no position clears the caption lane inside the safe area"


__all__ = [
    "CAPTION_LINE_HEIGHT",
    "CAPTION_PLATE_LINE_HEIGHT",
    "CAPTION_PLATE_PADDING_PX",
    "CARD_MAX_COUNT",
    "CARD_MIN_PX",
    "CONTEXT_LINE_HEIGHT",
    "Box",
    "CreativeLayoutError",
    "StickyGridCard",
    "StickyGridLayout",
    "caption_lane",
    "caption_plate_height",
    "LaneVerdict",
    "caption_lane_verdict",
    "resolve_meaningful_box",
    "resolve_sticky_grid_layout",
]


# ---------------------------------------------------------------------------
# Text stack envelope.
#
# Mirrors `resolveTextStackLayout` in apps/renderer/src/hero/creative-layout.ts. The renderer
# refuses a stack whose depth and rotation leave no content box; that refusal used to arrive only
# at render time, after the plan had been authorized. This is the same arithmetic on the declared
# values, so an unplaceable combination is refused while the direction is still being validated.
# ---------------------------------------------------------------------------

STACK_MAX_PERSPECTIVE_FRACTION = 0.5
STACK_ENTRY_TRANSLATE_PX = 28


@dataclass(frozen=True)
class TextStackContentBox:
    """Room a transformed stack leaves for its text, and what the transform cost."""

    content_width: int
    content_height: int
    inset_x: int
    inset_y: int
    depth_reserve: int


def text_stack_content_box(
    *,
    width: int,
    height: int,
    depth_px: int,
    layer_count: int,
    perspective_permille: int,
    rotation_x_deg: int,
    rotation_y_deg: int,
) -> TextStackContentBox:
    """Content box the stack keeps after paying for depth and rotation.

    Raises ValueError with the same numbers the renderer reports when nothing is left.
    """
    max_offset_px = depth_px * layer_count
    limit = perspective_permille * STACK_MAX_PERSPECTIVE_FRACTION
    if max_offset_px > limit:
        raise ValueError(
            f"text stack depth cannot fit: {layer_count} layers at {depth_px}px reach {max_offset_px}px "
            f"into a {perspective_permille}px perspective, which may occupy at most {int(limit)}px"
        )
    scale = perspective_permille / (perspective_permille - max_offset_px)
    rad_x = math.radians(abs(rotation_x_deg))
    rad_y = math.radians(abs(rotation_y_deg))
    projected_width = (width * math.cos(rad_y) + height * math.sin(rad_x)) * scale
    projected_height = (height * math.cos(rad_x) + width * math.sin(rad_y)) * scale
    inset_x = math.ceil(max(0.0, projected_width - width) / 2)
    inset_y = math.ceil(max(0.0, projected_height - height) / 2)
    depth_reserve = math.ceil(max_offset_px * scale)
    content_width = width - inset_x * 2 - depth_reserve
    content_height = height - inset_y * 2 - depth_reserve - STACK_ENTRY_TRANSLATE_PX
    if content_width < 1 or content_height < 1:
        raise ValueError(
            f"text stack cannot fit: depth and rotation need {inset_x * 2 + depth_reserve}x"
            f"{inset_y * 2 + depth_reserve + STACK_ENTRY_TRANSLATE_PX}px of room inside a "
            f"{width}x{height}px box"
        )
    return TextStackContentBox(
        content_width=content_width,
        content_height=content_height,
        inset_x=inset_x,
        inset_y=inset_y,
        depth_reserve=depth_reserve,
    )
