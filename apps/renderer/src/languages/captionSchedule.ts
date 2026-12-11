/**
 * Caption schedule: the film's duration and its caption reveals derived from the text.
 *
 * A fixed 182-frame film with equal beats cannot be right for every script: the spacing sentence is
 * 147 characters and needs 11.3 seconds to read, and no reveal time inside a 6.07 s film gives it
 * that (docs/operations/round40-reading-time-diagnostic.md). So the duration follows the text.
 *
 * The rule is the one Lemo's readcheck uses (core/render/readcheck.mjs at 439b98a, MIT): a caption
 * needs cjk/4.5 + other/15 + 1.5 seconds on screen, continuously and fully visible.
 */

export type CaptionSegment = {
  index: number;
  text: string;
  /** First frame the statement is painted. */
  from: number;
  /** Frames it is held: exactly what its own text needs, never a constant. */
  frames: number;
};

export type CaptionSchedule = {
  segments: CaptionSegment[];
  durationInFrames: number;
  entranceFrames: number;
};

const CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/u;

/** Frames a statement needs on screen to be read, by Lemo's rule, at the film's frame rate. */
export function readingFrames(text: string, fps = 30): number {
  const chars = Array.from(text);
  const cjk = chars.filter((char) => CJK.test(char)).length;
  const other = chars.filter((char) => !/\s/u.test(char) && !CJK.test(char)).length;
  return Math.ceil((cjk / 4.5 + other / 15 + 1.5) * fps);
}

/**
 * The schedule: the scene enters first (the beats the drawing already uses), then each statement is
 * painted in turn for exactly the time its text needs, and the film closes with a short tail.
 */
export function buildCaptionSchedule(
  statements: string[],
  { fps = 30, entranceFrames = 60, tailFrames = 30, revealFrames = 18 }: { fps?: number; entranceFrames?: number; tailFrames?: number; revealFrames?: number } = {},
): CaptionSchedule {
  let cursor = entranceFrames;
  const segments = statements.map((text, index) => {
    // The reveal is part of the window, not a free gift on top of it: a caption that fades in over
    // 18 frames is only fully readable for what is left, and a schedule that ignored that came out
    // exactly one reveal short on every statement (3.67 s against 3.70 s, rep207).
    const frames = readingFrames(text, fps) + revealFrames;
    const segment: CaptionSegment = { index, text, from: cursor, frames };
    cursor += frames;
    return segment;
  });
  // The closing hold belongs to the last statement rather than to a tail of its own. A film that drops
  // its final sentence for the last second ends on a bare frame, and the frame a viewer pauses on is
  // the one that loses the credit the sentence carries. The total length is unchanged: the tail moves
  // from after the last statement to inside it.
  if (segments.length > 0) segments[segments.length - 1]!.frames += tailFrames;
  return { segments, durationInFrames: cursor + tailFrames, entranceFrames };
}

/** The statement painted on this frame, or null before the first one is due. */
export function activeSegment(schedule: CaptionSchedule, frame: number): CaptionSegment | null {
  for (const segment of schedule.segments) {
    if (frame >= segment.from && frame < segment.from + segment.frames) return segment;
  }
  return null;
}

/** The entrance the scene itself needs: one beat per node, as the drawing has always entered. */
export function entranceFor(nodes: number, beatFrames: number): number {
  return Math.max(1, nodes) * beatFrames;
}

/**
 * Where each language's scene entrance ends and how long its caption reveal takes, in frames. Root
 * computes the film's duration from these and the components start their captions from the same
 * numbers, so a schedule cannot be built against one entrance and painted against another.
 */
export const ENTRANCE_FRAMES: Record<string, (nodes: number, beatFrames: number) => number> = {
  "dark-keynote": (nodes, beatFrames) => entranceFor(nodes, beatFrames),
  // The grid draws, then the caption is written under it.
  whiteboard: (nodes, beatFrames) => 10 + nodes * beatFrames,
  // The sheet is ruled before anything is written on it. Forty frames is 1.3 s: enough for the frame,
  // the grid and the title block to arrive in drafting order, short enough that a phone does not open
  // on three seconds of empty paper.
  blueprint: () => 40,
  // The blocks step in one at a time.
  "iso-infographic": (nodes) => 30 + nodes * 8,
  // Three beats of glyphs before the text column is written.
  "pictogram-motion": (_nodes, beatFrames) => 3 * beatFrames,
};

export const REVEAL_FRAMES: Record<string, (beatFrames: number) => number> = {
  "dark-keynote": () => 18,
  whiteboard: (beatFrames) => beatFrames,
  blueprint: () => 22,
  "iso-infographic": () => 20,
  "pictogram-motion": (beatFrames) => beatFrames,
};

export function scheduleFor(
  language: string,
  statements: string[],
  nodes: number,
  beatFrames: number,
  fps = 30,
): CaptionSchedule {
  const entrance = (ENTRANCE_FRAMES[language] ?? entranceFor)(nodes, beatFrames);
  const reveal = (REVEAL_FRAMES[language] ?? (() => 18))(beatFrames);
  return buildCaptionSchedule(statements, { fps, entranceFrames: entrance, revealFrames: reveal });
}
