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

// --- Sticky-grid card playback ----------------------------------------------

export type CardPlaybackWindow = {
  /** Frame at which this card's asset starts playing, on the program grid. */
  startFrame: number;
  /** How many frames the card's asset plays for. */
  durationFrames: number;
};

/**
 * Card-local playback window for one sticky-grid card.
 *
 * A card that appears late must start its media at its own entrance, not at the enclosing
 * graphic's start: `cardFrame = graphicLocalFrame - cardLocalStartFrame`. The window is
 * clamped to the graphic and refused when it is empty or outside it, so a card can never
 * play before it is visible or after the graphic has gone.
 */
export function cardPlaybackWindow(input: {
  graphicStartFrame: number;
  graphicEndFrame: number;
  localStartFrame: number;
  localEndFrameExclusive: number | null;
}): CardPlaybackWindow {
  const { graphicStartFrame, graphicEndFrame, localStartFrame, localEndFrameExclusive } = input;
  if (!Number.isSafeInteger(localStartFrame) || localStartFrame < 0) {
    throw new CreativeLayoutError(`card local start frame must be a non-negative integer, got ${localStartFrame}`);
  }
  const graphicDuration = graphicEndFrame - graphicStartFrame;
  if (localStartFrame >= graphicDuration) {
    throw new CreativeLayoutError(
      `card starts at ${localStartFrame} but the graphic only lasts ${graphicDuration} frames`,
    );
  }
  const end =
    localEndFrameExclusive === null
      ? graphicEndFrame
      : graphicStartFrame + Math.min(localEndFrameExclusive, graphicDuration);
  const durationFrames = end - (graphicStartFrame + localStartFrame);
  if (durationFrames <= 0) {
    throw new CreativeLayoutError(
      `card window ${localStartFrame}-${localEndFrameExclusive ?? graphicDuration} holds no frames`,
    );
  }
  return { startFrame: graphicStartFrame + localStartFrame, durationFrames };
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
// Body scale. A creative graphic may not be drawn smaller than this, whatever
// its declared box says: below it the type stops being readable body text.
export const STACK_MIN_BODY_FONT_PX = 48;

export type TextStackLayout = {
  /** Furthest a depth layer travels on any axis, before projection. */
  maxOffsetPx: number;
  /** Projection scale at the furthest layer. */
  scale: number;
  /** Box the text itself is laid out in, inside the declared rectangle. */
  contentWidth: number;
  contentHeight: number;
  /** Offset of that box from the declared rectangle's top-left corner. */
  contentLeft: number;
  contentTop: number;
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
  // The rotated declared box is symmetric about its centre, so half of what the
  // rotation adds is taken from each side.
  const projectedWidth = (width * Math.cos(radY) + height * Math.sin(radX)) * scale;
  const projectedHeight = (height * Math.cos(radX) + width * Math.sin(radY)) * scale;
  const insetX = Math.ceil(Math.max(0, projectedWidth - width) / 2);
  const insetY = Math.ceil(Math.max(0, projectedHeight - height) / 2);
  // Depth is not symmetric. Every layer behind the first is translated left and
  // down (`translate3d(-layer*depth, +layer*depth, -layer*depth)`), so the room
  // the deepest layer needs comes off the left edge and the bottom edge of the
  // declared rectangle, not half off each side. Splitting it evenly is what let
  // the measured stack paint 47 px below its declared bottom.
  const depthReserve = Math.ceil(maxOffsetPx * scale);
  const contentLeft = insetX + depthReserve;
  const contentTop = insetY;
  const contentWidth = width - insetX * 2 - depthReserve;
  const contentHeight = height - insetY * 2 - depthReserve - STACK_ENTRY_TRANSLATE_PX;
  if (contentWidth < 1 || contentHeight < 1) {
    throw new CreativeLayoutError(
      `text stack cannot fit: depth and rotation need ${insetX * 2 + depthReserve}x` +
        `${insetY * 2 + depthReserve + STACK_ENTRY_TRANSLATE_PX}px of room inside a ${width}x${height}px box`,
    );
  }
  // Wrapped text can grow taller than the content box, so the font size is
  // resolved against both dimensions instead of trusting the declared height.
  const lineHeight = 1.05;
  const fit = (size: number) => {
    const perLine = Math.max(1, Math.floor(contentWidth / (size * STACK_AVERAGE_GLYPH_RATIO)));
    return Math.ceil(Math.max(1, textLength) / perLine);
  };
  let fontSizePx = Math.max(1, Math.round(maxFontSizePx));
  if (textLength > 0) {
    while (fontSizePx > STACK_MIN_FONT_PX && fit(fontSizePx) * fontSizePx * lineHeight > contentHeight) {
      fontSizePx -= 1;
    }
    if (fit(fontSizePx) * fontSizePx * lineHeight > contentHeight) {
      throw new CreativeLayoutError(
        `text stack cannot fit: ${textLength} characters need ${fit(fontSizePx)} lines at ` +
          `${STACK_MIN_FONT_PX}px, which is taller than the ${contentHeight}px the declared rectangle leaves ` +
          `once depth and rotation are paid for`,
      );
    }
  }
  // The room reserved above is what the painted result may use, so the occupied
  // extent is exactly the declared rectangle.
  return {
    maxOffsetPx,
    scale,
    fontSizePx,
    contentLeft,
    contentTop,
    contentWidth,
    contentHeight,
    occupiedLeft: 0,
    occupiedTop: 0,
    occupiedRight: width,
    occupiedBottom: height,
  };
}

// ---------------------------------------------------------------------------
// Caption and creative-graphics collision policy.
//
// Mirrors `resolve_meaningful_box` in `src/clipforge/hero/creative_layout.py`.
// The renderer refuses to paint a meaningful graphic inside the caption lane,
// so an overlap cannot reach a delivered frame even if a plan slipped through.
// ---------------------------------------------------------------------------

export const FRAME_WIDTH_PX = 1080;
export const FRAME_HEIGHT_PX = 1920;
export const CAPTION_PLATE_LINE_HEIGHT = 1.25;
export const CAPTION_PLATE_PADDING_PX = 56;
export const CONTEXT_LINE_HEIGHT = 2.4;
export const CAPTION_GAP_PX = 24;
export const SAFE_TOP_PX = 240;
export const SAFE_BOTTOM_MARGIN_PX = 120;
export const MIN_GRAPHIC_SCALE = 0.6;

export type FrameBox = { left: number; top: number; width: number; height: number };

export class CaptionCollisionError extends Error {}

/** Height of the plate the caption component draws for one caption line. */
export function captionPlateHeight(fontSize: number, lines = 1): number {
  return Math.ceil(lines * fontSize * CAPTION_PLATE_LINE_HEIGHT + CAPTION_PLATE_PADDING_PX);
}

function right(box: FrameBox): number {
  return box.left + box.width;
}

function bottom(box: FrameBox): number {
  return box.top + box.height;
}

function overlaps(first: FrameBox, second: FrameBox): boolean {
  return first.left < right(second) && second.left < right(first) && first.top < bottom(second) && second.top < bottom(first);
}

/** The union of the authoritative caption boxes, or null when there are none. */
export function captionLane(boxes: FrameBox[]): FrameBox | null {
  if (boxes.length === 0) return null;
  const left = Math.min(...boxes.map((box) => box.left));
  const top = Math.min(...boxes.map((box) => box.top));
  const laneRight = Math.max(...boxes.map(right));
  const laneBottom = Math.max(...boxes.map(bottom));
  return { left, top, width: laneRight - left, height: laneBottom - top };
}

/**
 * Vertical gap between a caption and a graphic, or null when they are
 * horizontally apart. Negative means they overlap.
 */
export function verticalClearance(first: FrameBox, second: FrameBox): number | null {
  if (right(first) <= second.left || right(second) <= first.left) return null;
  if (bottom(first) <= second.top) return second.top - bottom(first);
  if (bottom(second) <= first.top) return first.top - bottom(second);
  return -Math.min(bottom(first), bottom(second)) + Math.max(first.top, second.top);
}

/**
 * Place a meaningful graphic clear of the caption lane.
 *
 * Clear stays clear; otherwise move above, move below, scale into the largest
 * safe band, and finally refuse. The renderer never trades a caption for a
 * decorative or optional graphic.
 */
export function resolveMeaningfulBox(
  box: FrameBox,
  lane: FrameBox | null,
  options: {
    frameHeight?: number;
    safeTop?: number;
    safeBottomMargin?: number;
    gap?: number;
    minScale?: number;
  } = {},
): { box: FrameBox; reason: string } {
  const frameHeight = options.frameHeight ?? FRAME_HEIGHT_PX;
  const safeTop = options.safeTop ?? SAFE_TOP_PX;
  const safeBottomMargin = options.safeBottomMargin ?? SAFE_BOTTOM_MARGIN_PX;
  const gap = options.gap ?? CAPTION_GAP_PX;
  const minScale = options.minScale ?? MIN_GRAPHIC_SCALE;
  if (lane === null || !overlaps(box, lane)) {
    return { box, reason: "clear of the caption lane" };
  }
  const above = { ...box, top: lane.top - gap - box.height };
  if (above.top >= safeTop) return { box: above, reason: "moved above the caption lane" };
  const below = { ...box, top: bottom(lane) + gap };
  if (bottom(below) <= frameHeight - safeBottomMargin) {
    return { box: below, reason: "moved below the caption lane" };
  }
  const bands: Array<[string, number, number]> = [
    ["above the caption lane", safeTop, lane.top - gap],
    ["below the caption lane", bottom(lane) + gap, frameHeight - safeBottomMargin],
  ];
  for (const [label, bandTop, bandBottom] of bands) {
    const bandHeight = bandBottom - bandTop;
    if (bandHeight <= 0) continue;
    const scale = Math.min(1, bandHeight / box.height);
    if (scale < minScale) continue;
    const width = Math.max(1, Math.trunc(box.width * scale));
    const height = Math.max(1, Math.trunc(box.height * scale));
    const left = box.left + Math.trunc((box.width - width) / 2);
    return {
      box: { left, top: bandBottom - height, width, height },
      reason: `scaled to ${scale.toFixed(2)} ${label}`,
    };
  }
  throw new CaptionCollisionError("no position clears the caption lane inside the safe area");
}

/**
 * Version of the text-stack treatment whose geometry a measurement belongs to.
 * Bump it whenever the layout maths or the DOM structure that a measured block
 * depends on changes, so a measurement from the older build cannot be reused.
 */
export const TEXT_STACK_COMPONENT_VERSION = "text-stack-3d-v2";

export type TextStackMeasurementInputs = {
  text: string;
  fontFamily: string;
  fontsReady: boolean;
  language: string;
  direction: "ltr" | "rtl";
  contentWidth: number;
  contentHeight: number;
  depthPx: number;
  layerCount: number;
  perspectivePermille: number;
  rotationXDeg: number;
  rotationYDeg: number;
  maxFontPx: number;
};

/**
 * Identity of everything a browser measurement of the stack depends on.
 *
 * A measured block is only meaningful for the exact text, face, readiness,
 * direction, box, depth, perspective, rotation and size it was taken with. Two
 * mounted stacks with different identities must never share a measurement, and a
 * measurement taken before the face loaded must not be reused after it did.
 */
export function textStackMeasurementIdentity(input: TextStackMeasurementInputs): string {
  const text = input.text.replace(/\s+/g, " ").trim();
  const fontFamily = input.fontFamily.trim().toLowerCase();
  if (text.length === 0) throw new CreativeLayoutError("text stack measurement needs actual text");
  if (fontFamily.length === 0) throw new CreativeLayoutError("text stack measurement needs a font identity");
  if (input.direction !== "ltr" && input.direction !== "rtl") {
    throw new CreativeLayoutError(`text stack direction must be ltr or rtl, got ${input.direction}`);
  }
  const fields = [
    TEXT_STACK_COMPONENT_VERSION,
    text,
    fontFamily,
    input.fontsReady ? "ready" : "pending",
    input.language.trim().toLowerCase(),
    input.direction,
    input.contentWidth,
    input.contentHeight,
    input.depthPx,
    input.layerCount,
    input.perspectivePermille,
    input.rotationXDeg,
    input.rotationYDeg,
    input.maxFontPx,
  ];
  const payload = fields.join("\u0001");
  let hash = 0x811c9dc5;
  for (let index = 0; index < payload.length; index += 1) {
    hash ^= payload.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${TEXT_STACK_COMPONENT_VERSION}-${hash.toString(16).padStart(8, "0")}`;
}

/** True when a recorded measurement was taken for the identity the component now has. */
export function textStackMeasurementIsCurrent(
  recorded: { identity: string } | undefined,
  current: string,
): boolean {
  return recorded !== undefined && recorded.identity === current;
}
