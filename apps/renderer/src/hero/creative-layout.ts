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

// --- Dimensional typography (text_stack_3d) ---------------------------------

/** Fraction of the perspective distance the deepest layer may occupy. */
export const STACK_MAX_PERSPECTIVE_FRACTION = 0.5;

/**
 * Average glyph advance as a fraction of the font size for the bold sans the
 * stack renders with. Measured against the probe output, not guessed: the
 * bound only has to be conservative enough that the resolved size fits.
 */
export const STACK_AVERAGE_GLYPH_RATIO = 0.58;

/** Vertical travel the stack still owes at the start of its entrance. */
export const STACK_ENTRY_TRANSLATE_PX = 28;

/** Smallest font the dimensional stack may shrink to before it is refused. */
export const STACK_MIN_FONT_PX = 24;

export type TextStackLayout = {
  /** Furthest a depth layer travels on any axis, before projection. */
  maxOffsetPx: number;
  /** Projection scale at the furthest layer. */
  scale: number;
  /** Box the text itself is laid out in, inside the declared rectangle. */
  contentWidth: number;
  contentHeight: number;
  /** Font size the wrapped text is laid out at so it fits the content box. */
  fontSizePx: number;
  /** Occupied extent relative to the declared rectangle's top-left corner. */
  occupiedLeft: number;
  occupiedTop: number;
  occupiedRight: number;
  occupiedBottom: number;
};

/**
 * Resolve the geometry a dimensional text stack actually occupies.
 *
 * The declared typography rectangle is not the transformed bound: every depth
 * layer is offset by up to `layer_count * depth_px` on x, y and z, and the
 * whole stack is then rotated in a perspective. Measuring the painted result
 * showed a stack at the admitted maxima painting 378 px past its declared right
 * edge and 298 px past the canvas edge, because the deepest layer sat behind
 * the perspective plane where the projection is unbounded.
 *
 * This resolver is the single contract: it rejects configurations whose depth
 * reaches the perspective plane or whose projected extent cannot fit the
 * declared rectangle, and otherwise returns the inset content box the renderer
 * must lay the text out in.
 */
export function resolveTextStackLayout(input: {
  width: number;
  height: number;
  depthPx: number;
  layerCount: number;
  perspectivePermille: number;
  rotationXDeg: number;
  rotationYDeg: number;
  textLength?: number;
  maxFontSizePx?: number;
  /** Width and height the text block actually occupies, measured from layout. */
  measuredBlock?: { width: number; height: number };
}): TextStackLayout {
  const {
    width,
    height,
    depthPx,
    layerCount,
    perspectivePermille,
    rotationXDeg,
    rotationYDeg,
    textLength = 0,
    maxFontSizePx = 112,
    measuredBlock,
  } = input;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) {
    throw new CreativeLayoutError("text stack box must have a positive integer width and height");
  }
  if (!Number.isSafeInteger(depthPx) || depthPx < 0) {
    throw new CreativeLayoutError(`text stack depth must be a non-negative integer, got ${depthPx}`);
  }
  if (!Number.isSafeInteger(layerCount) || layerCount < 1) {
    throw new CreativeLayoutError(`text stack needs at least one layer, got ${layerCount}`);
  }
  if (!Number.isFinite(perspectivePermille) || perspectivePermille <= 0) {
    throw new CreativeLayoutError(`text stack perspective must be positive, got ${perspectivePermille}`);
  }
  const maxOffsetPx = depthPx * layerCount;
  const limit = perspectivePermille * STACK_MAX_PERSPECTIVE_FRACTION;
  if (maxOffsetPx > limit) {
    throw new CreativeLayoutError(
      `text stack depth cannot fit: ${layerCount} layers at ${depthPx}px reach ${maxOffsetPx}px into a ` +
        `${perspectivePermille}px perspective, which may occupy at most ${limit}px`,
    );
  }
  const scale = perspectivePermille / (perspectivePermille - maxOffsetPx);
  const radX = (Math.abs(rotationXDeg) * Math.PI) / 180;
  const radY = (Math.abs(rotationYDeg) * Math.PI) / 180;
  // The rotated plane plus the deepest offset, projected through the perspective.
  const projectedWidth = (width * Math.cos(radY) + height * Math.sin(radX) + maxOffsetPx) * scale;
  const projectedHeight = (height * Math.cos(radX) + width * Math.sin(radY) + maxOffsetPx) * scale;
  // The text is laid out inside the declared rectangle inset by what the depth
  // and rotation can push past it, so the painted result stays where the
  // occupied extent says it will.
  // With a measured block the projection comes from what the text really
  // occupies, so the content box stays the declared box and the font shrinks
  // only by the ratio the measurement asks for.
  if (measuredBlock && measuredBlock.width > 0 && measuredBlock.height > 0) {
    const blockProjectedWidth =
      (measuredBlock.width * Math.cos(radY) + measuredBlock.height * Math.sin(radX) + maxOffsetPx) * scale;
    const blockProjectedHeight =
      (measuredBlock.height * Math.cos(radX) +
        measuredBlock.width * Math.sin(radY) +
        maxOffsetPx +
        STACK_ENTRY_TRANSLATE_PX) *
      scale;
    const ratio = Math.min(1, width / blockProjectedWidth, height / blockProjectedHeight);
    const fittedFontPx = Math.max(1, Math.round(maxFontSizePx * ratio));
    if (fittedFontPx < STACK_MIN_FONT_PX) {
      throw new CreativeLayoutError(
        `text stack cannot fit: the measured block projects to ${Math.ceil(blockProjectedWidth)}x` +
          `${Math.ceil(blockProjectedHeight)}px inside a ${width}x${height}px box, and fitting it needs a ` +
          `font below the ${STACK_MIN_FONT_PX}px legibility floor`,
      );
    }
    const overflowX = Math.max(0, Math.ceil((blockProjectedWidth - width) / 2));
    const overflowY = Math.max(0, Math.ceil((blockProjectedHeight - height) / 2));
    return {
      maxOffsetPx,
      scale,
      fontSizePx: fittedFontPx,
      contentWidth: width,
      contentHeight: height,
      occupiedLeft: -overflowX,
      occupiedTop: -overflowY,
      occupiedRight: width + overflowX,
      occupiedBottom: height + overflowY,
    };
  }
  const insetX = Math.ceil((projectedWidth - width) / 2);
  const insetY = Math.ceil((projectedHeight - height) / 2);
  const contentWidth = width - insetX * 2;
  const contentHeight = height - insetY * 2;
  if (contentWidth < 1 || contentHeight < 1) {
    throw new CreativeLayoutError(
      `text stack cannot fit: depth and rotation need ${insetX * 2}x${insetY * 2}px of inset inside a ` +
        `${width}x${height}px box`,
    );
  }
  // Wrapped text can grow taller than the content box, so the font size is
  // resolved against both dimensions instead of trusting the declared height.
  const lineHeight = 1.05;
  const fit = (size: number) => {
    const perLine = Math.max(1, Math.floor(contentWidth / (size * STACK_AVERAGE_GLYPH_RATIO)));
    return Math.ceil(Math.max(1, textLength) / perLine);
  };
  let fontSizePx = Math.max(12, Math.round(maxFontSizePx));
  let lines = fit(fontSizePx);
  if (textLength > 0) {
    while (fontSizePx > 12 && lines * fontSizePx * lineHeight > contentHeight) {
      fontSizePx -= 1;
      lines = fit(fontSizePx);
    }
  }
  // Whatever the text still overflows is part of the occupied extent; the
  // extent is measured, not declared.
  const textHeight = lines * fontSizePx * lineHeight;
  const verticalOverflow = Math.max(0, Math.ceil((textHeight - contentHeight) / 2));
  return {
    maxOffsetPx,
    scale,
    fontSizePx,
    contentWidth,
    contentHeight,
    occupiedLeft: -insetX,
    occupiedTop: -insetY - verticalOverflow,
    occupiedRight: width + insetX,
    occupiedBottom: height + insetY + verticalOverflow,
  };
}
