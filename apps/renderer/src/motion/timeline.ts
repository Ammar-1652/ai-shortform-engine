/**
 * The animation layer every board film is drawn through.
 *
 * The direction owns motion: it names, per object, the kind of arrival, how many frames it takes, how
 * it eases, where it starts relative to the beat, and how far apart repeated rows or lines are. This
 * module executes those numbers and holds the one fallback table, so a film that declares no motion
 * still moves instead of appearing. Nothing here picks a duration for a beat that declared one.
 *
 * Local frames: every function takes the frame counted from the beat's own start, so a beat's motion
 * is independent of where the beat sits in the film.
 */

/** How an object arrives. Each kind is a different property of the object changing, not a fade. */
export type MotionKind =
  /** A stroke draws along its own path, from its first point to its last. */
  | "draw-path"
  /** Lines of text write on, one after another, wiping from the writing edge. */
  | "write-lines"
  /** A row of ink rises into place, the whole row as one object. */
  | "rise-ink"
  /** A bar grows from its start edge to its end edge, its label wiping in with it. */
  | "grow-x"
  /** A caption or label wipes in from its reading edge. */
  | "wipe";

export type MotionEasing = "linear" | "ease-out";

export type BoardAnimation = {
  /** The `drawn_ids` entry this animation arrives: the drawing first, its caption second. */
  drawn_id: string;
  kind: MotionKind;
  /** How many frames one object takes to arrive, 1 to 120. */
  frames: number;
  easing: MotionEasing;
  /** Frames between the beat's start and this animation's first frame. */
  offset: number;
  /** Frames between consecutive lines or rows of the same animation. */
  stagger: number;
};

/**
 * The fallback, for a beat whose direction declares no motion: still movement, never a pop.
 *
 * These numbers are a floor, not a house style. A direction that wants a slower draw or a longer
 * stagger declares it and this table is not consulted; a direction that says nothing gets these so
 * that "forgot to animate" cannot produce a film that appears in single frames. Each is the shortest
 * arrival that still reads as drawing rather than as appearing.
 */
export const DEFAULT_MOTION: Record<MotionKind, Omit<BoardAnimation, "drawn_id">> = {
  "draw-path": { kind: "draw-path", frames: 24, easing: "ease-out", offset: 0, stagger: 0 },
  "write-lines": { kind: "write-lines", frames: 18, easing: "ease-out", offset: 0, stagger: 6 },
  "rise-ink": { kind: "rise-ink", frames: 12, easing: "ease-out", offset: 0, stagger: 8 },
  "grow-x": { kind: "grow-x", frames: 18, easing: "ease-out", offset: 0, stagger: 8 },
  wipe: { kind: "wipe", frames: 18, easing: "ease-out", offset: 0, stagger: 0 },
};

/** The default kind for each thing a beat draws, so the fallback knows what it is animating. */
export const DEFAULT_KIND: Record<string, { drawing: MotionKind; caption: MotionKind }> = {
  sentence: { drawing: "write-lines", caption: "wipe" },
  curve: { drawing: "draw-path", caption: "wipe" },
  share_pair: { drawing: "rise-ink", caption: "wipe" },
  range: { drawing: "grow-x", caption: "wipe" },
  // A single quantity is written, not counted: the value arrives whole with the nib and then holds,
  // and its label arrives after it the way a caption arrives after its graphic.
  quantity: { drawing: "write-lines", caption: "wipe" },
};

/** How far short of the settled state a draw stays until its last frame. */
const SETTLE_MARGIN = 0.995;

export function easeOut(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return 1 - (1 - clamped) ** 3;
}

export function easeLinear(t: number): number {
  return Math.min(1, Math.max(0, t));
}

/**
 * How far along one object of an animation is at a local frame, 0 to 1.
 *
 * `index` is the line or row number: the stagger is what makes the second row start after the first
 * has begun, and the last row is the one that decides when the beat's draw is over.
 */
export function progressAt(local: number, animation: BoardAnimation | undefined, index = 0): number {
  // An object the direction does not animate is drawn whole: the layer never invents motion here,
  // it only executes what it was given, and the check is what refuses a film that declares none.
  if (!animation) return 1;
  const start = animation.offset + animation.stagger * index;
  // The animation is done on its own last frame, not one frame after it: `frames` counts the frames it
  // occupies, so the arrival completes at offset + frames - 1. That is what makes the last frame of a
  // draw identical to the first frame of the hold that follows it - no ink still arriving, and no nib.
  const span = Math.max(1, animation.frames - 1);
  const raw = (local - start) / span;
  if (raw >= 1) return 1;
  const eased = animation.easing === "linear" ? easeLinear(raw) : easeOut(raw);
  // An eased draw reaches its settled state on its last frame, not before it. ease-out's final step is
  // a fraction of a pixel, which leaves the frame before the settle identical to the settled frame: a
  // still frame inside a draw the direction says is still moving. Holding the arrival just short of
  // the settled state until the last frame keeps every frame of the draw a frame that moved.
  return eased * SETTLE_MARGIN;
}

/** The last frame on which this animation is still moving, counted from the beat's start. */
export function lastMovingFrame(animation: BoardAnimation, count = 1): number {
  return animation.offset + animation.frames + animation.stagger * Math.max(0, count - 1);
}

/** How many lines or rows an animation covers, from the beat it belongs to. */
export function objectCount(beat: { kind: string; lines?: string[]; values?: unknown[]; spans?: unknown[] }): number {
  if (beat.kind === "sentence") return Math.max(1, beat.lines?.length ?? 1);
  if (beat.kind === "share_pair") return Math.max(1, beat.values?.length ?? 1);
  if (beat.kind === "range") return Math.max(1, beat.spans?.length ?? 1);
  return 1;
}

/**
 * The animations a beat draws with: the direction's own when it declares them, the fallback when it
 * does not. Returned in `drawn_ids` order, so the drawing and its caption are each animated once.
 */
export function animationsOf(beat: {
  kind: string;
  drawn_ids?: string[];
  animations?: BoardAnimation[];
}): BoardAnimation[] {
  if (beat.animations && beat.animations.length > 0) return beat.animations;
  const kinds: { drawing: MotionKind; caption: MotionKind } = DEFAULT_KIND[beat.kind] ?? DEFAULT_KIND.sentence!;
  const ids = beat.drawn_ids ?? [];
  const fallback: BoardAnimation[] = [];
  if (ids[0]) fallback.push({ drawn_id: ids[0], ...DEFAULT_MOTION[kinds.drawing] });
  if (ids[1]) fallback.push({ drawn_id: ids[1], ...DEFAULT_MOTION[kinds.caption] });
  return fallback;
}

/** The animation for one drawn id, or undefined when the beat does not animate it. */
export function animationFor(
  beat: { kind: string; drawn_ids?: string[]; animations?: BoardAnimation[] },
  drawnId?: string,
): BoardAnimation | undefined {
  if (!drawnId) return undefined;
  return animationsOf(beat).find((animation) => animation.drawn_id === drawnId);
}

/** The frames a beat needs to draw everything it declares, given its own numbers. */
export function drawFrames(beat: {
  kind: string;
  drawn_ids?: string[];
  animations?: BoardAnimation[];
  lines?: string[];
  values?: unknown[];
  spans?: unknown[];
}): number {
  const count = objectCount(beat);
  return animationsOf(beat).reduce((longest, animation) => {
    const objects = animation.kind === "wipe" ? 1 : count;
    return Math.max(longest, lastMovingFrame(animation, objects));
  }, 0);
}
