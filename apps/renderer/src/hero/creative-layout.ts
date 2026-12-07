/**
 * Deterministic sticky-grid layout contract (renderer side).
 *
 * This is the mirrored implementation of
 * `src/clipforge/hero/creative_layout.py`. Validation and rendering must agree
 * pixel for pixel; `creative-layout.fixtures.json` holds the shared cases that
 * both implementations are tested against.
 *
 * Nothing here clamps a card to fit. A configuration that cannot hold the
 * requested cards at the minimum size is rejected before authorization.
 */

export const CARD_MIN_PX = 96;
export const CARD_MAX_COUNT = 4;
export const GAP_MAX_PX = 80;
export const ENTRY_TRAVEL_PX = { x: 52, y: 42 } as const;
export const BORDER_PX = 2;
export const SHADOW_BLUR_PX = 30;
export const SHADOW_OFFSET_Y_PX = 14;
export const PAD_SIDE_PX = BORDER_PX + SHADOW_BLUR_PX;
export const PAD_BOTTOM_PX = BORDER_PX + SHADOW_BLUR_PX + SHADOW_OFFSET_Y_PX;

export type StickyGridAxis = "x" | "y";

export type StickyGridCard = {
  index: number;
  left: number;
  top: number;
  width: number;
  height: number;
};

export type StickyGridLayout = {
  axis: StickyGridAxis;
  count: number;
  gapPx: number;
  cardWidth: number;
  cardHeight: number;
  entryTravelPx: number;
  cards: StickyGridCard[];
  contentWidth: number;
  contentHeight: number;
  occupiedLeft: number;
  occupiedTop: number;
  occupiedRight: number;
  occupiedBottom: number;
};

export class CreativeLayoutError extends Error {}

export function resolveStickyGridLayout(input: {
  axis: StickyGridAxis;
  count: number;
  gapPx: number;
  width: number;
  height: number;
}): StickyGridLayout {
  const { axis, count, gapPx, width, height } = input;
  if (axis !== "x" && axis !== "y") {
    throw new CreativeLayoutError(`sticky grid axis must be x or y, got ${String(axis)}`);
  }
  if (!Number.isSafeInteger(count) || count < 1 || count > CARD_MAX_COUNT) {
    throw new CreativeLayoutError(`sticky grid supports 1-${CARD_MAX_COUNT} cards, got ${count}`);
  }
  if (!Number.isSafeInteger(gapPx) || gapPx < 0 || gapPx > GAP_MAX_PX) {
    throw new CreativeLayoutError(`sticky grid gap must be 0-${GAP_MAX_PX}px, got ${gapPx}`);
  }
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) {
    throw new CreativeLayoutError("sticky grid box must have a positive integer width and height");
  }

  const along = axis === "x" ? width : height;
  const perCard = Math.floor((along - gapPx * (count - 1)) / count);
  if (perCard < CARD_MIN_PX) {
    throw new CreativeLayoutError(
      `sticky grid cards cannot fit: ${count} cards with ${gapPx}px gaps need at least ` +
        `${CARD_MIN_PX * count + gapPx * (count - 1)}px along ${axis}, the declared box allows ${along}px`,
    );
  }

  const cardWidth = axis === "x" ? perCard : width;
  const cardHeight = axis === "x" ? height : perCard;
  const cards: StickyGridCard[] = Array.from({ length: count }, (_, index) => ({
    index,
    left: axis === "x" ? index * (perCard + gapPx) : 0,
    top: axis === "x" ? 0 : index * (perCard + gapPx),
    width: cardWidth,
    height: cardHeight,
  }));

  const contentWidth = axis === "x" ? count * perCard + (count - 1) * gapPx : width;
  const contentHeight = axis === "x" ? height : count * perCard + (count - 1) * gapPx;
  const travel = ENTRY_TRAVEL_PX[axis];

  return {
    axis,
    count,
    gapPx,
    cardWidth,
    cardHeight,
    entryTravelPx: travel,
    cards,
    contentWidth,
    contentHeight,
    occupiedLeft: -PAD_SIDE_PX,
    occupiedTop: -PAD_SIDE_PX,
    occupiedRight: contentWidth + PAD_SIDE_PX + (axis === "x" ? travel : 0),
    occupiedBottom: contentHeight + PAD_BOTTOM_PX + (axis === "y" ? travel : 0),
  };
}
