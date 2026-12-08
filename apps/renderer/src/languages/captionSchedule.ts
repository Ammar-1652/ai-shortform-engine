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
