/**
 * The whiteboard rendered from a beat timeline, not from a scene.
 *
 * Every object on this board is declared by the direction: the beat order, each beat's kind, the
 * values and labels a comparison draws, the points a curve passes through, the spans a range covers,
 * and the caption under it. Nothing here decides content. If a beat needs something the direction
 * cannot say, this component has no way to invent it: the field is absent and nothing is drawn.
 *
 * The board accumulates, which is what the whiteboard language does: what a beat draws stays on the
 * board while the next beat arrives. Each beat owns a region so accumulation never means overlap.
 */

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import {
  animationFor,
  animationsOf,
  progressAt,
  type BoardAnimation,
} from "../motion/timeline.js";

/** The animation layer lives in ../motion/timeline: the direction drives it, this draws through it. */
export type { BoardAnimation };
export { animationFor, animationsOf, progressAt as animationProgress };

import { fontFor, tokens } from "./tokens.js";
import { ValueLine } from "./ValueLine.js";

/** The isolate that keeps a numeric range in the order its source wrote it.
 *
 * "20–40%" in a right-to-left line is two European numbers around a neutral dash, and the bidi
 * algorithm reorders them: the film drew "40%–20" over a source that says 20–40, in both labels of the
 * spacing range, at every width. The committed string stays plain; the isolate is applied where it is
 * drawn, so the glyphs read in the source's order and the document is untouched.
 */
/** The isolate that keeps a numeric range in the order its source wrote it.
 *
 * "20–40%" in a right-to-left line is two European numbers around a neutral dash, and the bidi
 * algorithm reorders them: the film drew "40%–20" over a source that says 20–40, and "5–3" under an
 * axis that runs 3 to 5. The committed string stays plain; the run is drawn in its own left-to-right
 * span wherever a board string is drawn, so the glyphs read in the source's order at every width.
 */
const NUMERIC_RANGE = /(\d[\d.,]*\s*[–—-]\s*\d[\d.,]*%?)/g;
const IS_RANGE = /^\d[\d.,]*\s*[–—-]\s*\d[\d.,]*%?$/;

export function BoardText({ text }: { text: string }) {
  const parts = text.split(NUMERIC_RANGE);
  return (
    <>
      {parts.map((part, index) =>
        IS_RANGE.test(part) ? (
          // The run is drawn as one string in an isolated left-to-right box. bidi-override is
          // what holds it: the surrounding line is right-to-left, and a neutral dash between two
          // numbers is exactly what the bidi algorithm was reordering.
          <span
            key={index}
            style={{ direction: "ltr", unicodeBidi: "bidi-override", display: "inline-block" }}
          >
            {part}
          </span>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

export type BoardBeatKind = "sentence" | "curve" | "share_pair" | "range" | "quantity";

export type BoardBeat = {
  beat_id: string;
  kind: BoardBeatKind;
  /** The frames this beat owns, from the direction's own budget. */
  frames: number;
  /** A sentence beat's line. */
  text?: string;
  /** Which lane a sentence beat draws in: the hook's at the top, the closing line's at the foot. */
  lane?: "top" | "foot";
  /** The caption under the beat, drawn verbatim from the direction. */
  caption?: string;
  /**
   * Which of a sentence's lines is its source credit. The credit is the beat's band object, not a line
   * among its words: the builder moves it here, the band draws it, and the band's check measures it.
   */
  caption_line?: number;
  /** A share pair: the two sides, each with the label that says what it counts. */
  values?: { value: string; label: string }[];
  /** A curve: the points it passes through, in order, with the interval each was measured at. */
  points?: { label: string; value: number }[];
  /** A range: the spans it draws, each with its own words. */
  spans?: { label: string; from: number; to: number }[];
  /** The band's thickness in board units: a bar a person reads as a quantity at phone size. */
  thickness?: number;
  /**
   * The bar the span is measured against: the comparison's own unit, drawn on the same axis, in the
   * same row, on the same base. A range with a span and no reference states a length that nothing on
   * the board is the length of.
   */
  reference?: { label: string; from: number; to: number };
  /** A sentence's type size, when the direction sets it rather than taking the board's default. */
  size?: number;
  /**
   * Where a sentence's wipe spends its frames: across the box, as the approved films were drawn, or
   * across the ink, which is what a right-aligned line needs so its draw does not end in blank column.
   * Declared per beat by the direction; nothing defaults it.
   */
  wipe?: "box" | "ink";
  /**
   * Per-line size and treatment for a sentence: a citation line under the words is drawn at the
   * caption's size and colour, so a source reads as a source and not as another sentence.
   */
  line_styles?: { size?: number; color?: "ink" | "citation" }[];
  /** A single quantity: the value, the unit it is counted in, and the direction's source label. */
  value?: string;
  unit?: string;
  label?: string;
  /**
   * The ids the direction declares for this beat, in order: the drawing first, its caption second.
   * The component publishes these rather than the DOM's own names, because rule E asks a direction
   * whether the objects it declared were drawn, and a DOM id is a name no beat declares.
   */
  drawn_ids?: string[];
  /**
   * How each declared object arrives, from the direction's own numbers: a kind, a duration in
   * frames, an easing, an offset from the start of the beat, and a stagger between rows or lines.
   * The component owns no durations; it executes these.
   */
  animations?: BoardAnimation[];
  /** A sentence's own line breaks, as the direction set them: the board writes line by line. */
  lines?: string[];
};

export type BoardBeatsProps = { beats: BoardBeat[] };

/**
 * Every region sits inside the band the board is drawn in (192 to 876 of 1920), so nothing runs past
 * the foot. The sentence lane stacks: a sentence stays on the board when the next one arrives, one
 * line-height plus the board's air below it, and the lane is sized for both. The drawings accumulate
 * in their own slots, which is what the whiteboard does.
 */
/** The board's own air, in px: the strip every pair of consecutive rows leaves between them. It is
 *  the number the board declares to the measurement (data-max-empty-strip), and the lanes below are
 *  laid out from it rather than the other way round, so a row that moves takes the air with it. */
export const BOARD_AIR = 40;
/** The caption floor. 39 px at 1080 is 14.08 px at 390, which is the smallest a caption may be on a
 *  frame nobody can zoom; the lanes below carry two lines at this size. */
export const BOARD_CAPTION_SIZE = 39;
// A citation is one row of the board wherever it stands: under a curve, or under a number that came
// from a source. The two films are one series, so the row that names the source is the same size and
// the same grey in both, and neither may drift from the other.
export const BOARD_CITATION_COLOR = "#3a3a3a";
const CAPTION_LINE = Math.round(BOARD_CAPTION_SIZE * 1.3); // 51
const CAPTION_TWO = CAPTION_LINE * 2; // 102
/** The curve's caption, measured: 118 px at the floor in the board's 888 px column. */
const CURVE_CAPTION = 118;
// The curve's field, in px, after the sentence lane took the two sentences' height. The field is the
// drawing's box: its zero baseline is the box's floor, so a 284 px field draws 284 px of axis.
export const CURVE_FIELD = 510;
// The sentence lane's arithmetic, exported so the props builder and a check can compare them.
// The sentences' measured heights at the board's 84 px size in the 888 px column, after the reviewer
// shortened both to two lines: 227 px each. A lane is its ink, so these are measured numbers, not
// a guess with air added.
export const SENTENCE_LINE = 227;
// The closing sentence has its own lane at the board's foot, reserved from the first frame and
// sized to its measured height, with the board's air above it. A closing line at the foot reads as a
// closing line; a blank band under the title reads as a hole, and stacking both sentences at the top
// took the curve from 529 px to 284 by putting 720 px of text above it.
export const FOOT_LANE = { top: 1597, height: SENTENCE_LINE };

/** Where each beat draws, and where its caption sits inside that lane.
 *
 *  THE LANES ARE DERIVED FROM THE AIR AND THE CAPTION FLOOR, not chosen: a lane's height is its rows
 *  plus the air above the caption plus the caption's own lines, so the strip between any two rows is
 *  the board's declared 40 px and no caption can be drawn on the row under it. The previous numbers
 *  put b3's caption at 1568 while its second row ran to 1604, and the measurement found the overlap
 *  on every frame from 298 on; a lane that carries its caption cannot do that.
 *
 *  Top to bottom: the sentence, the curve's field (which runs until the air above the lower lane is
 *  the board's own air), the pair, the range. The curve's caption needs two lines at the floor, the
 *  two numeric captions one each, so the lanes differ and the air between them does not. */
const REGIONS: Record<BoardBeatKind, { top: number; height: number; captionTop: number; captionHeight: number }> = {
  // The usable region is the frame minus its margin: 72 to 1848 of 1920. A sentence beat is centred
  // in it, the curve takes the upper half, and the pair and the range take the lower half. Nothing
  // inherits the old card grid's band, because this board has no card grid.
  // The sentence lane and the drawing lanes do not overlap: a sentence held while the next beat draws
  // is the board's own accumulation, and accumulation that collides is not a board, it is a pile.
  // The sentence lane stacks: the film states two sentences and neither is taken off the board, so
  // the lane is the sum of their measured heights plus the air between them (340 + 40 + 340 = 720),
  // and the drawing lanes under it move down by the difference. The budget follows the lane.
  sentence: { top: 96, height: SENTENCE_LINE, captionTop: 0, captionHeight: 0 },
  // The curve's field runs from the sentence lane's foot, one air below it, to the air above the pair
  // lane: 529 px of drawing, then the air, then its caption's two lines, then the air again.
  // The curve's caption is the one that wraps: measured at the floor it draws 118 px in the 888 px
  // column, so its lane is 118 and not the two lines the floor was expected to need. A lane declared
  // smaller than the ink it carries is a declaration the drawing contradicts.
  curve: { top: 363, height: CURVE_FIELD + BOARD_AIR + CURVE_CAPTION, captionTop: CURVE_FIELD + BOARD_AIR, captionHeight: CURVE_CAPTION },
  // The pair's rows draw 53 px each with 28 between them, 134 in all: the lane is the drawn height,
  // not the height the row was told to be, because a caption placed from a guess leaves 42 px where
  // the board declares 40. The range's two rows are 130.
  share_pair: { top: 1071, height: 134 + BOARD_AIR + CAPTION_LINE, captionTop: 134 + BOARD_AIR, captionHeight: CAPTION_LINE },
  range: { top: 1336, height: 130 + BOARD_AIR + CAPTION_LINE, captionTop: 130 + BOARD_AIR, captionHeight: CAPTION_LINE },
  // A single quantity is the whole board: there is no second value to compare it with, so it takes
  // the usable region and sits centred in it, value and unit on one line and the source label under.
  // A single quantity is the whole board, so it is centred in the usable region rather than in a
  // lane sized for a sentence: the frame is 72 to 1848 of 1920, and a number alone on it belongs in
  // the middle of that, not at the top of it.
  quantity: { top: 72, height: 1776, captionTop: 0, captionHeight: 0 },
};

/**
 * The lanes a film's beats need, derived from the beats rather than from one film's stack.
 *
 * The five values above were right for the spacing film and were the only film: a range drew at 1336
 * because the spacing film's range did, and a heatpump film with three beats inherited the same
 * absolute tops, leaving a thousand pixels of empty board between its opening sentence and its bar.
 * A lane's top now comes from what is above it: the usable region's top margin, then each beat's own
 * drawn height plus the air above its caption, then the board's air.
 *
 * The slack is the point. A film with fewer rows than the frame has room for would otherwise end
 * early and leave its bottom margin as a hole; the leftover is shared evenly into the gaps between
 * lanes, so the last lane ends exactly at the bottom margin the first one started from and no lane is
 * stretched to hide the difference.
 *
 * THE ACCEPTANCE TEST IS ARITHMETIC, NOT A FIT. The spacing film's five lanes come out at 96, 363,
 * 1071, 1336 and 1597 with the air at 40 and no slack at all - 227 + 40 + 668 + 40 + 225 + 40 + 221 +
 * 40 + 227 = 1728, the usable region exactly - so its 403 stills must stay byte-identical. If this
 * ever stops reproducing those five numbers, the derivation is wrong and the numbers are not to be
 * tuned until they match.
 */
/** The band a range's bars are drawn in, and the line its labels take under them. */
/**
 * The height a quantity draws when it shares the board with other beats.
 *
 * A single quantity is the whole board and keeps the 1776-unit region it was approved in - that case is
 * returned before this table is read. Two quantities in one film are two beats stacked like any other,
 * so each draws its own value line, its label and the air between them rather than claiming the frame.
 */
export const QUANTITY_STACK = 300;

export const RANGE_BAND = 60;
export const RANGE_LABEL_LINE = 56;

/** The height a range beat draws, from what it declares: the band, and the labels under it if any. */
export function rangeDrawnHeight(beat: {
  kind: BoardBeatKind;
  thickness?: number;
  reference?: unknown;
  spans?: unknown[];
}): number {
  if (beat.kind !== "range") return 0;
  // A range with neither a band nor a reference draws in the approved layout, whose height the lane
  // table owns; only a banded range measures itself here.
  if (!beat.thickness && !beat.reference) return 0;
  const labels = Boolean(beat.reference) || Boolean(beat.spans?.length);
  return (beat.thickness ?? RANGE_BAND) + (labels ? BOARD_AIR + RANGE_LABEL_LINE : 0);
}

/**
 * Where a span sits on the column, in percentages of its width.
 *
 * ONE DEFINITION, BOTH FILMS. The column is measured from its left edge, zero at the left, and a span
 * is drawn at its true position on that column: a span from 0.2 to 0.4 covers the fifth of the column
 * from 20 to 40 percent. A bar's right edge is its far end from the zero and stays fixed while the bar
 * is written leftward, which is the reveal; it is not a statement about where the axis starts.
 *
 * Both films read this and nothing else, so a bar in one film cannot mean something the same numbers
 * mean something else in the other. The reference bar - the unit a span is measured against - is drawn
 * by the same function, which is what puts it on the same base as the span it is the unit of.
 */
export function spanBar(span: { from: number; to: number }): { right: number; width: number } {
  return { right: (1 - span.to) * 100, width: (span.to - span.from) * 100 };
}

export function boardLanes(beats: {
  kind: BoardBeatKind;
  caption?: string;
  /** Which of a sentence's lines is its credit, drawn in the band rather than among its words. */
  caption_line?: number;
  thickness?: number;
  reference?: unknown;
  spans?: unknown[];
  lines?: string[];
  size?: number;
  line_styles?: { size?: number; color?: "ink" | "citation" }[];
}[]): {
  top: number;
  height: number;
  captionTop: number;
  captionHeight: number;
}[] {
  const usableTop = 96;
  const usableBottom = 1824;
  // A single quantity is the whole board and keeps the region it was approved in: there is no second
  // row to stack it against, and moving it would move the one film that draws nothing else.
  if (beats.length === 1 && beats[0]!.kind === "quantity") {
    return [{ top: 72, height: 1776, captionTop: 0, captionHeight: 0 }];
  }
  const drawn: Record<BoardBeatKind, number> = {
    sentence: SENTENCE_LINE,
    curve: CURVE_FIELD,
    share_pair: 134,
    range: 130,
    quantity: QUANTITY_STACK,
  };
  const caption: Record<BoardBeatKind, number> = {
    // A sentence has no caption lane: a caption under a sentence has no row of its own on this board,
    // and one drawn there lands on the sentence's own last line.
    sentence: 0,
    curve: CURVE_CAPTION,
    share_pair: CAPTION_LINE,
    range: CAPTION_LINE,
    // A quantity that carries a caption drew it in a zero-height box: the region was 0 tall, so the
    // words sat outside the lane the bounds check measures and a caption with no room passed anyway.
    // A quantity's caption is one line, the same as a span's or a range's.
    quantity: CAPTION_LINE,
  };
  const rows = beats.map((beat) => {
    const hasCaption = Boolean(beat.caption);
    // One number, used twice: a lane's height is the height the beat draws plus the air above its
    // caption and the caption itself. A banded range measures itself (band plus label line), and using
    // the table's 130 for its height while its drawn height was 156 left the lane 26 units short of
    // the beat it holds - a mismatch the bounds check passed only because it fell inside the
    // measurement tolerance.
    // A sentence draws the board's row, or its own lines when they need more: a sentence carrying a
    // citation line under its words needs more than 227, and a lane that stayed 227 would run the last
    // line through its own floor. The height is the sum of the lines the direction declares.
    const sentenceDrawn = (): number => {
      const sizes = (beat.lines ?? []).map((_, index) => beat.line_styles?.[index]?.size ?? beat.size ?? 0);
      if (!sizes.length || sizes.some((size) => !size)) return SENTENCE_LINE;
      const own = sizes.reduce((total, size) => total + Math.round(size * 1.35), 0);
      return Math.max(SENTENCE_LINE, own);
    };
    const beatDrawn =
      beat.kind === "range" && (beat.thickness || beat.reference)
        ? rangeDrawnHeight(beat)
        : beat.kind === "sentence"
          ? sentenceDrawn()
          : drawn[beat.kind];
    const atFoot = beat.kind === "sentence" && beat.caption_line !== undefined;
    const captionHeight = atFoot
      ? Math.round((beat.line_styles?.[beat.caption_line as number]?.size ?? BOARD_CAPTION_SIZE) * 1.35)
      : hasCaption
        ? caption[beat.kind]
        : 0;
    return {
      drawn: beatDrawn,
      captionHeight,
      // A sentence's credit is the strip its last line already occupied: the lane does not grow by it,
      // the band sits at the lane's foot, and the words keep the rows above. Every other kind adds its
      // band under what it draws, which is what the air between them is for.
      height: atFoot ? beatDrawn : beatDrawn + (captionHeight ? BOARD_AIR + captionHeight : 0),
      captionTop: atFoot ? beatDrawn - captionHeight : captionHeight ? beatDrawn + BOARD_AIR : 0,
    };
  });
  const gaps = Math.max(0, rows.length - 1);
  const total = rows.reduce((sum, row) => sum + row.height, 0);
  const slack = Math.max(0, usableBottom - usableTop - total - BOARD_AIR * gaps);
  const gap = gaps === 0 ? 0 : BOARD_AIR + slack / gaps;
  let top = usableTop;
  return rows.map((row) => {
    const lane = {
      top,
      height: row.height,
      captionTop: row.captionTop,
      captionHeight: row.captionHeight,
    };
    top += row.height + gap;
    return lane;
  });
}

/**
 * A caption, wiped line by line inside each line's own ink.
 *
 * The caption wraps in the browser, balanced, exactly as it always did; what changes is what the wipe
 * measures. A single clip across the lane's 888 px column finishes over blank space beside the shorter
 * line, so the last frames of the wipe reveal nothing and the film stands still inside a draw the
 * direction says is still moving. So the line boxes are measured after layout, from the rendered text
 * itself, and each line wipes inside its own box: the wipe ends when that line's last ink appears.
 *
 * The boxes are a measurement, not an editorial field: the direction still declares one animation for
 * the caption. If the line boxes cannot be read, the caption falls back to the single box wipe rather
 * than guessing where its lines are.
 */
/**
 * The mask that writes one line in.
 *
 * The reveal runs from the line's reading edge inward, `progress` of the line's own width, and its
 * leading edge fades over a few pixels instead of stopping dead. The fade is added to the reveal rather
 * than subtracted, so a settled line is fully opaque: at progress 1 the gradient's transparent stop sits
 * outside the line's box.
 */
function lineMask(
  line: { left: number; top: number; width: number; height: number },
  progress: number,
  rtl: boolean,
): CSSProperties {
  const soft = Math.min(14, Math.max(3, line.width * 0.04));
  const reveal = Math.min(line.width + soft, line.width * progress + soft);
  const solid = Math.max(0, reveal - soft);
  const gradient = rtl
    ? `linear-gradient(to left, #000 0px, #000 ${solid}px, rgba(0,0,0,0) ${reveal}px)`
    : `linear-gradient(to right, #000 0px, #000 ${solid}px, rgba(0,0,0,0) ${reveal}px)`;
  return {
    maskImage: gradient,
    maskSize: `${line.width}px ${line.height}px`,
    maskPosition: `${line.left}px ${line.top}px`,
    maskRepeat: "no-repeat",
    WebkitMaskImage: gradient,
    WebkitMaskSize: `${line.width}px ${line.height}px`,
    WebkitMaskPosition: `${line.left}px ${line.top}px`,
    WebkitMaskRepeat: "no-repeat",
  };
}

function BoardCaption({
  beat,
  local,
  rtl,
  lane,
  progress,
  align = "edge",
}: {
  beat: BoardBeat;
  local: number;
  rtl: boolean;
  lane: { captionTop: number; captionHeight: number };
  progress: number;
  /**
   * How the credit is set. A graphic's caption is the board's own credit line and reads from the
   * column's edge; a sentence's credit is the line it used to be and is centred under the words, so
   * the same object draws it in the place the film already had rather than in a new one.
   */
  align?: "edge" | "centre";
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [lines, setLines] = useState<{ left: number; top: number; width: number; height: number }[] | null>(null);
  const caption = beat.caption ?? "";

  useEffect(() => {
    const element = ref.current;
    if (!element || !element.firstChild) return;
    const range = document.createRange();
    range.selectNodeContents(element);
    const box = element.getBoundingClientRect();
    const rects = Array.from(range.getClientRects())
      .filter((rect) => rect.width > 1 && rect.height > 1)
      .map((rect) => ({
        left: rect.left - box.left,
        top: rect.top - box.top,
        width: rect.width,
        height: rect.height,
      }));
    // One rect per line of text. A browser that reports the whole block as one rect tells us nothing
    // the lane did not already say, so the fallback stays in place.
    if (rects.length > 1) setLines(rects);
  }, [caption]);

  const style: CSSProperties = {
    position: "absolute",
    left: 0,
    top: lane.captionTop,
    width: 888,
    height: lane.captionHeight,
    fontFamily: fontFor("whiteboard", caption),
    fontSize: BOARD_CAPTION_SIZE,
    // The band's own leading is 1.3, which is right for a credit that wraps to two lines. A sentence's
    // credit was one line of the sentence's stack and is set at that stack's 1.35, so the line keeps its
    // leading when it moves into the band; the two are the same object drawn in the place it had.
    lineHeight: align === "centre" ? 1.35 : 1.3,
    color: BOARD_CITATION_COLOR,
    direction: rtl ? "rtl" : "ltr",
    textAlign: align === "centre" ? "center" : rtl ? "right" : "left",
    // A caption's lines are balanced: the browser distributes the words over the lines it wraps to, so
    // a last line of one word cannot be left alone at the lane's far edge.
    textWrap: "balance",
  };

  return (
    <div
      ref={ref}
      data-caption-text={`${beat.beat_id}-caption`}
      // A caption is a row of the board, so the air above and below it is measured like the air around
      // any other row. Without this the strip between the curve's foot and the pair read as one 182 px
      // hole with a caption floating in it.
      data-obstacle={`${beat.beat_id}-caption-row`}
      data-drawn-id={beat.drawn_ids?.[1]}
      style={style}
    >
      {lines
        ? lines.map((line, index) => (
            <div
              key={`${beat.beat_id}-line-${index}`}
              aria-hidden={index > 0}
              style={{
                ...style,
                left: 0,
                top: 0,
                // Each line arrives inside its own ink box, and its leading edge is soft: the mask runs
                // from full ink to nothing over a few pixels at the wipe's boundary, so the words read as
                // being written rather than as a rectangle sliding across them. The gradient is the whole
                // mask, so there is no hard clip left anywhere on the line.
                ...lineMask(line, progress, rtl),
              }}
            >
              {caption}
            </div>
          ))
        : (
            <div
              style={{
                ...style,
                left: 0,
                top: 0,
                // The fallback: one wipe across the lane, which is what the board did before the line
                // boxes were read.
                clipPath: rtl ? `inset(0 0 0 ${(1 - progress) * 100}%)` : `inset(0 ${(1 - progress) * 100}% 0 0)`,
              }}
            >
              {caption}
            </div>
          )}
    </div>
  );
}

export function BoardBeats({ beats }: BoardBeatsProps) {
  const frame = useCurrentFrame();
  const t = tokens("whiteboard");
  let cursor = 0;
  const starts = beats.map((beat) => {
    const start = cursor;
    cursor += beat.frames;
    return start;
  });
  const paper = "#fbfaf6";
  const ink = "#141414";
  const accent = "#1f5f8b";
  // The foot lane is the board's bottom margin until the closing sentence is written into it, so it
  // is declared and drawn as a reserved lane from frame 0 rather than left as a hole the empty-strip
  // measure has to explain. It is not drawn once the sentence is there: a lane and the sentence
  // inside it are one object, not two boxes on top of each other.
  const lanes = boardLanes(beats);
  const closeIndex = beats.findIndex((candidate) => candidate.kind === "sentence" && candidate.lane === "foot");
  const closeLane = closeIndex >= 0 ? lanes[closeIndex] : undefined;
  const footStart = beats.reduce((start, candidate, candidateIndex) => {
    if (candidate.kind !== "sentence" || candidate.lane !== "foot") return start;
    const offset = beats.slice(0, candidateIndex).reduce((sum, earlier) => sum + earlier.frames, 0);
    return Math.min(start, offset);
  }, Number.POSITIVE_INFINITY);

  return (
    <AbsoluteFill style={{ backgroundColor: paper, color: ink }}>
      {frame < footStart && closeLane ? (
        <div
          data-obstacle="close-lane"
          data-reserved-lane="the closing sentence's own lane at the board's foot, held from the first frame so the board's bottom margin is declared rather than measured as a hole"
          style={{ position: "absolute", left: 96, top: closeLane.top, width: 888, height: closeLane.height }}
        />
      ) : null}
      {beats.map((beat, index) => {
        const start = starts[index] ?? 0;
        const visible = frame >= start;
        if (!visible) return null;
        const region = lanes[index] ?? REGIONS[beat.kind];
        // The frame this beat has been on the board. Every animation below is measured from it, so a
        // beat's motion starts when the beat starts and not when the film does.
        const local = frame - start;
        // The sentence lane stacks. The film states its claim in two sentences and neither is taken
        // off the board, so the second sits one line-height plus the board's air below the first,
        // inside a lane sized for both. The filter that kept only the latest sentence is what put the
        // closing sentence on top of the hook sentence: both were drawn, both at the lane's foot.
        const laneTop = region.top;
        const laneHeight = region.height;
        // A sentence whose credit is its band object draws its words above the band: the band's rows
        // are the strip its last line already occupied, so the words keep the place they had and the
        // credit is drawn by the band rather than by the line stack.
        // The band's declared height is rounded to whole board units; the line it replaces was drawn at
        // the type's own line height, which is not. Subtracting the rounded box would move every word in
        // the sentence by the rounding (0.35 px at 39/1.35) - invisible, and still a different film. The
        // words keep the rows they had, and the band draws the credit inside the box declared for it.
        const creditSize = beat.line_styles?.[beat.caption_line ?? 0]?.size ?? BOARD_CAPTION_SIZE;
        const sentenceBand =
          beat.kind === "sentence" && beat.caption_line !== undefined ? creditSize * 1.35 : 0;
        const sentenceHeight = laneHeight - sentenceBand;
        // `||` and not `??`: a beat with an empty caption and a quantity graphic has a caption of "",
        // which `??` would accept, and the board would then set an Arabic number line left to right -
        // every glyph correct and the words in the wrong order.
        const rtl = /[\u0600-\u06FF]/.test(
          beat.text || beat.caption || `${beat.value ?? ""}${beat.unit ?? ""}${beat.label ?? ""}`,
        );
        return (
          <div key={beat.beat_id}>
            <div
              style={{
                position: "absolute",
                left: 96,
                top: laneTop,
                width: 888,
                height: laneHeight,
              }}
            >
              {beat.kind === "sentence" && beat.text ? (
                // Centred in the whole usable region, at the largest size the line can carry across
                // it: a sentence alone on a board is the board, not a caption on an empty page.
                <div
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    width: 888,
                    height: sentenceHeight,
                    display: "flex",
                    // A column, so the vertical placement below is the main axis: with the default row
                    // direction justify-content moves the line sideways, which is how the first
                    // attempt at this left the sentence centred and 102 px of empty lane under it.
                    flexDirection: "column",
                    alignItems: "center",
                    // At the lane's foot, not its middle: the strip between a sentence and the beat
                    // under it is the board's declared air, and centring the line in its lane left
                    // 102 px of empty lane below it, which the measurement reads as a hole.
                    justifyContent: "flex-end",
                  }}
                >
                  <div data-drawn-id={beat.drawn_ids?.[0]} data-obstacle={`${beat.beat_id}-sentence`}>
                    {(beat.lines?.length ? beat.lines : [beat.text])
                      .slice(0, beat.caption_line ?? undefined)
                      .map((line, lineIndex) => {
                      // A line may carry its own size and the citation's treatment: that is how a
                      // sentence puts its source under its own words on a board that gives a sentence
                      // no caption lane.
                      const lineStyle = beat.line_styles?.[lineIndex];
                      const lineSize = lineStyle?.size ?? beat.size;
                      const lineColor = lineStyle?.color === "citation" ? BOARD_CITATION_COLOR : undefined;
                      // The direction sets the break and the stagger; the line wipes in from its own
                      // right edge, which is what writing on a board looks like. A fade would read as
                      // a caption appearing, not as a hand.
                      const progress = progressAt(local, animationFor(beat, beat.drawn_ids?.[0]), lineIndex);
                      return (
                        <BoardLine
                          key={line}
                          line={line}
                          progress={progress}
                          rtl={rtl}
                          ink={ink}
                          size={lineSize}
                          color={lineColor}
                          fitWidth={lineSize ? 888 : undefined}
                          // Declared by the direction, never defaulted: the approved films wipe across
                          // the box and are unchanged, and a film that says "ink" spends its frames on
                          // the words themselves.
                          wipeOnInk={beat.wipe === "ink"}
                        />
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {beat.kind === "curve" && beat.points?.length ? (
                <Curve
                  points={beat.points}
                  ink={ink}
                  accent={accent}
                  width={888}
                  height={region.captionTop - BOARD_AIR}
                  drawnId={beat.drawn_ids?.[0]}
                  progress={progressAt(local, animationFor(beat, beat.drawn_ids?.[0]))}
                />
              ) : null}

              {beat.kind === "share_pair" && beat.values?.length === 2 ? (
                <div data-drawn-id={beat.drawn_ids?.[0]} style={{ display: "flex", flexDirection: "column", gap: 28 }}>
                  {beat.values.map((side, rowIndex) => (
                    <div
                      key={side.value}
                      data-board-row={`pair-${side.value}`}
                      data-obstacle={`${beat.beat_id}-value-${side.value}`}
                      style={{
                        display: "flex",
                        justifyContent: "flex-end",
                        // The row and everything in it - the number and its label - arrive as one
                        // object: the row rises the direction's 12 px and comes to full ink, and the
                        // second row starts its own 8 frames later.
                        transform: `translateY(${(1 - progressAt(local, animationFor(beat, beat.drawn_ids?.[0]), rowIndex)) * 12}px)`,
                        opacity: progressAt(local, animationFor(beat, beat.drawn_ids?.[0]), rowIndex),
                      }}
                    >
                      <ValueLine
                        language="whiteboard"
                        quantity={{ value: Number(side.value), metric: side.label, unit: side.label, unit_ar: side.label, scope: "", comparison: "" }}
                        size={t.type.body}
                        unitSize={t.type.note}
                        rowWidth={888}
                        align="right"
                        rtl
                      />
                    </div>
                  ))}
                </div>
              ) : null}

              {beat.kind === "quantity" && beat.value ? (
                // The value arrives whole. There is no tally from zero and no rolling digits: this is
                // a fixed offset between two clocks, stated by its source as one fact, and a number
                // that climbed on screen would read as a quantity changing over time. It is written by
                // the same nib and the same right-to-left wipe as a sentence, and once written it does
                // not move. The label names the source and arrives after the number, the way a caption
                // arrives after its graphic.
                <div
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    width: 888,
                    height: laneHeight,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    // A lone quantity is the whole board and stays centred in it, exactly as approved.
                    // A quantity that shares the board with other beats sits at the top of its own lane:
                    // the value on the grid, its label directly under it, and the caption below both.
                    // Centring it in a 300-unit lane pushed the label down into the caption, and the
                    // two grey lines landed on each other.
                    justifyContent: beats.length === 1 ? "center" : "flex-start",
                    gap: 24,
                  }}
                >
                  <div data-drawn-id={beat.drawn_ids?.[0]} data-obstacle={`${beat.beat_id}-value`} style={{ width: "100%" }}>
                    <BoardLine
                      line={`${beat.value} ${beat.unit ?? ""}`.trim()}
                      progress={progressAt(local, animationFor(beat, beat.drawn_ids?.[0]))}
                      rtl={rtl}
                      ink={ink}
                      size={t.type.display}
                      fitWidth={888}
                      wipeOnInk
                      emphasis={beat.value}
                    />
                  </div>
                  <div data-drawn-id={beat.drawn_ids?.[1]} data-obstacle={`${beat.beat_id}-label`} style={{ width: "100%" }}>
                    <BoardLine
                      line={beat.label ?? ""}
                      progress={progressAt(local, animationFor(beat, beat.drawn_ids?.[1]))}
                      rtl={rtl}
                      ink={ink}
                      size={BOARD_CAPTION_SIZE}
                      // The label is a line like any other and the board's column is 888 wide: an
                      // equation longer than the column was clipped mid-word, so the line that says
                      // what the number is lost the half that says what it came from. Measured and
                      // shrunk to the column, the same rule the value line above already uses.
                      fitWidth={888}
                      color={BOARD_CITATION_COLOR}
                      wipeOnInk
                    />
                  </div>
                </div>
              ) : null}

              {beat.kind === "range" && beat.spans?.length ? (
                beat.thickness || beat.reference ? (
                  <div
                    data-drawn-id={beat.drawn_ids?.[0]}
                    style={{ position: "relative", height: rangeDrawnHeight(beat) }}
                  >
                    {beat.reference ? (
                      <>
                        {/* The unit the span is measured against, drawn by the same function on the same
                            base: the boiler at one, hugging the zero, so "three to five times" is a
                            comparison with something on the board rather than a length on its own. */}
                        <div
                          data-obstacle="range-reference"
                          style={{
                            position: "absolute",
                            right: `${spanBar(beat.reference).right}%`,
                            width: `${spanBar(beat.reference).width}%`,
                            top: 0,
                            height: beat.thickness ?? RANGE_BAND,
                            backgroundColor: ink,
                            opacity: 0.32,
                          }}
                        />
                        <div
                          data-label="range-reference-label"
                          style={{
                            position: "absolute",
                            left: 0,
                            top: (beat.thickness ?? RANGE_BAND) + BOARD_AIR,
                            fontFamily: fontFor("whiteboard", beat.reference.label),
                            fontSize: t.type.note,
                            direction: "rtl",
                            textAlign: "left",
                            color: ink,
                          }}
                        >
                          <BoardText text={beat.reference.label} />
                        </div>
                        {/* THE COLUMN'S OWN SCALE. A bar drawn from 3x to 5x is 2 units long on a
                            column read as 0 to 5, so the eye measured the band's length against the
                            one-times reference and read 1.9x under a label saying 3–5. The ticks put
                            the numbers on the column, so the band's place means what its label says
                            and its length is not the only cue. */}
                        {[
                          { share: 0.2, mark: "1" },
                          { share: 0.6, mark: "3" },
                          { share: 1, mark: "5" },
                        ].map((tick) => (
                          <div key={tick.mark}>
                            <div
                              data-label={`range-scale-tick-${tick.mark}`}
                              style={{
                                position: "absolute",
                                right: `calc(${(1 - tick.share) * 100}% - 1px)`,
                                top: 0,
                                width: 2,
                                height: beat.thickness ?? RANGE_BAND,
                                backgroundColor: ink,
                                opacity: 0.55,
                              }}
                            />
                            <div
                              style={{
                                position: "absolute",
                                right: `calc(${(1 - tick.share) * 100}% - 9px)`,
                                top: (beat.thickness ?? RANGE_BAND) + 2,
                                fontSize: 22,
                                fontFamily: fontFor("whiteboard", tick.mark),
                                color: ink,
                                direction: "ltr",
                              }}
                            >
                              {tick.mark}
                            </div>
                          </div>
                        ))}
                      </>
                    ) : null}
                    {beat.spans.map((span, spanIndex) => {
                      const progress = progressAt(local, animationFor(beat, beat.drawn_ids?.[0]), spanIndex);
                      const box = spanBar(span);
                      const thickness = beat.thickness ?? RANGE_BAND;
                      // Each bar is named where it is: the span's label sits under the band on the side
                      // its bar reaches, the reference's at the zero, so two bars on one base do not
                      // write their names over each other.
                      const atRightEdge = span.to >= 0.999;
                      const atLeftEdge = !atRightEdge && span.from <= 0.001;
                      return (
                        <div key={span.label}>
                          <Nib
                            x={(span.to - (span.to - span.from) * progress) * 888}
                            y={thickness / 2}
                            progress={progress}
                            ink={accent}
                          />
                          <div
                            data-obstacle={`span-${spanIndex}`}
                            style={{
                              position: "absolute",
                              right: `${box.right}%`,
                              width: `${box.width * progress}%`,
                              top: 0,
                              height: thickness,
                              backgroundColor: accent,
                            }}
                          />
                          <div
                            data-label={`span-label-${spanIndex}`}
                            style={{
                              position: "absolute",
                              ...(atRightEdge
                                ? { right: 0, textAlign: "right" as const }
                                : atLeftEdge
                                  ? { left: 0, textAlign: "left" as const }
                                  : { left: `${(1 - span.to) * 100}%`, textAlign: "left" as const }),
                              top: thickness + BOARD_AIR,
                              fontFamily: fontFor("whiteboard", span.label),
                              fontSize: t.type.note,
                              direction: "rtl",
                              color: ink,
                              clipPath: `inset(0 0 0 ${(1 - progress) * 100}%)`,
                            }}
                          >
                            <BoardText text={span.label} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                <div data-drawn-id={beat.drawn_ids?.[0]} style={{ display: "flex", flexDirection: "column", gap: 22 }}>
                  {beat.spans.map((span, spanIndex) => {
                    const progress = progressAt(local, animationFor(beat, beat.drawn_ids?.[0]), spanIndex);
                    return (
                    <div key={span.label} style={{ position: "relative", height: 54 }}>
                      <Nib
                        x={(span.to - (span.to - span.from) * progress) * 888}
                        y={27}
                        progress={progress}
                        ink={accent}
                      />
                      <div
                        data-obstacle={`span-${spanIndex}`}
                        style={{
                          position: "absolute",
                          // The bar is anchored at its label and grows away from it. On this board the
                          // label sits at the span's far end, which is its right edge, so the right edge
                          // is fixed and the bar grows leftward: a bar that grew toward its own label
                          // would grow into the words that name it, and the nib would lead at the end
                          // nearest the number instead of writing the bar out from its origin.
                          right: `${(1 - span.to) * 100}%`,
                          width: `${(span.to - span.from) * 100 * progress}%`,
                          top: 22,
                          height: 10,
                          backgroundColor: accent,
                        }}
                      />
                      <div
                        data-label={`span-label-${spanIndex}`}
                        style={{
                          position: "absolute",
                          // Adjacent to its own span, not at the opposite margin: the label sits just
                          // past the span's far end, so the pair reads as one row. The span's x is its
                          // share of the axis measured from the axis origin (left edge, 0%), so 20% of
                          // the axis is 20% in and the label follows the bar rather than the margin.
                          //
                          // A span that ends at the column's own edge has no room past it, and the
                          // label past the edge ran off the board entirely: on the heatpump film's
                          // three-to-five range the words stacked down the frame's right side, outside
                          // it. When the far end is within a fifth of the edge the label goes inside
                          // the bar instead, ending where the bar ends, so a span that reaches the edge
                          // still names itself on the board. The approved spacing film's spans end at
                          // 20 and 40 percent and take the first branch unchanged.
                          ...(span.to > 0.8
                            ? {
                                // Inside the span means under its bar as well as within it: the label's
                                // line box is taller than the 10 px bar and at the bar's own y it drew
                                // through the words. Below the bar it names, still inside the board.
                                right: `calc(${(1 - span.to) * 100}% + 12px)`,
                                top: 34,
                                textAlign: "right" as const,
                              }
                            : { left: `calc(${span.to * 100}% + 16px)`, top: 0 }),
                          fontFamily: fontFor("whiteboard", span.label),
                          fontSize: t.type.note,
                          direction: "rtl",
                          // The label arrives with its bar rather than before it: a label on the board
                          // with no bar under it names nothing.
                          clipPath: `inset(0 0 0 ${(1 - progress) * 100}%)`,
                        }}
                      >
                        <BoardText text={span.label} />
                      </div>
                    </div>
                    );
                  })}
                </div>
                )
              ) : null}

              {beat.caption ? (
                <BoardCaption
                  beat={beat}
                  local={local}
                  rtl={rtl}
                  lane={region}
                  align={beat.caption_line === undefined ? "edge" : "centre"}
                  // A sentence's credit lands on the stagger of the line it was: the band is drawn by the
                  // band's own component, but its arrival is still the direction's write-lines number.
                  progress={progressAt(
                    local,
                    animationFor(beat, beat.caption_line === undefined ? beat.drawn_ids?.[1] : beat.drawn_ids?.[0]),
                    beat.caption_line,
                  )}
                />
              ) : null}
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
}

/**
 * The decay, plotted from the declared points and nothing else.
 *
 * Time runs left to right and retention runs up, which is the reading the film's own claim makes:
 * the line must fall as it moves right. The first version plotted the points from the right edge for
 * an RTL board and the line climbed to the right, so the picture said retention improves with time -
 * the inverse of its own data. `curveDirectionProblems` is the check that catches that, and it is a
 * test rather than a review note.
 *
 * There is no mark at the end. The last measured interval is thirty-one days and the table gives no
 * point after it, so a mark or an arrow there would claim a continuation the source does not have.
 */
export function plotCurve(
  points: { label: string; value: number }[],
  width: number,
  height: number,
): { x: number; y: number }[] {
  const max = Math.max(...points.map((point) => point.value));
  const pad = 24;
  const stepX = points.length > 1 ? width / (points.length - 1) : width;
  return points.map((point, index) => ({
    x: index * stepX,
    y: height - pad - (point.value / max) * (height - 2 * pad),
  }));
}

/** Every consecutive pair must move on the frame the way its value moved in the data. */
export function curveDirectionProblems(
  points: { label: string; value: number }[],
  plotted: { x: number; y: number }[],
): string[] {
  const problems: string[] = [];
  for (let index = 1; index < points.length; index += 1) {
    const valueFell = points[index]!.value < points[index - 1]!.value;
    const drawnFell = plotted[index]!.y > plotted[index - 1]!.y;
    if (valueFell !== drawnFell) {
      problems.push(
        `${points[index - 1]!.label} -> ${points[index]!.label}: the value ${valueFell ? "falls" : "rises"} ` +
          `and the drawing ${drawnFell ? "falls" : "rises"}; the graphic is the inverse of its own data`,
      );
    }
  }
  return problems;
}

/**
 * The nib: the mark that lays the ink down.
 *
 * One look for every draw on the board - the same size, the same ink colour, the same shape - because it
 * is one instrument, not a decoration per element. It sits on the boundary of what has been revealed and
 * moves at the speed of the ink behind it, which means it stops when the draw stops. It is drawn only
 * while its stroke is still running: at progress 0 and at progress 1 it is not on the board at all, so
 * the frame a draw settles on carries no nib and is identical to the hold that follows it.
 *
 * 14 px at the board's 1080 width is 5.05 px at 390, which reads at the size the film is watched at.
 */
export const NIB_SIZE = 14;

function Nib({ x, y, progress, ink }: { x: number; y: number; progress: number; ink: string }) {
  if (!(progress > 0 && progress < 1)) return null;
  return (
    <div
      data-nib="1"
      style={{
        position: "absolute",
        left: x - NIB_SIZE / 2,
        top: y - NIB_SIZE / 2,
        width: NIB_SIZE,
        height: NIB_SIZE,
        borderRadius: "50%",
        backgroundColor: ink,
      }}
    />
  );
}

/** The point a fraction of the way along a polyline, in the polyline's own coordinates. */
export function pointAlong(points: { x: number; y: number }[], progress: number): { x: number; y: number } {
  if (points.length === 0) return { x: 0, y: 0 };
  const lengths: number[] = [0];
  for (let index = 1; index < points.length; index += 1) {
    const dx = points[index]!.x - points[index - 1]!.x;
    const dy = points[index]!.y - points[index - 1]!.y;
    lengths.push(lengths[index - 1]! + Math.hypot(dx, dy));
  }
  const total = lengths[lengths.length - 1]!;
  const target = Math.min(Math.max(progress, 0), 1) * total;
  for (let index = 1; index < points.length; index += 1) {
    if (target <= lengths[index]!) {
      const span = lengths[index]! - lengths[index - 1]! || 1;
      const ratio = (target - lengths[index - 1]!) / span;
      return {
        x: points[index - 1]!.x + (points[index]!.x - points[index - 1]!.x) * ratio,
        y: points[index - 1]!.y + (points[index]!.y - points[index - 1]!.y) * ratio,
      };
    }
  }
  return points[points.length - 1]!;
}

/**
 * One written line, and the nib that writes it.
 *
 * The line's ink box is measured after layout, so the nib rides the boundary of what has been revealed
 * inside the words themselves rather than across the lane's full width. Where the text sits is a fact
 * about the render, not an editorial decision, so it is measured here and never declared.
 */
function BoardLine({
  line,
  progress,
  rtl,
  ink,
  size = 84,
  fitWidth,
  wipeOnInk = false,
  emphasis,
  color,
}: {
  line: string;
  progress: number;
  rtl: boolean;
  ink: string;
  /** The type size this line is set at, in the board's 1080 coordinate space. */
  size?: number;
  /**
   * Shrink to this width when the line is wider than it, and only then.
   *
   * The scale is measured, not chosen: the line is set at its size, its ink is measured, and the whole
   * block is scaled by the ratio. The nib, the clip and the ink all live in the same scaled space, so
   * they stay in step. A size picked by hand to make a long unit fit would be the guess the size was
   * supposed to prove.
   */
  fitWidth?: number;
  /**
   * Spend the wipe's frames on the ink rather than on the line's box.
   *
   * A sentence's ink nearly fills its box, so a box wipe and an ink wipe are the same drawing and the
   * board's sentences keep the wipe they were approved with. A short line - a number and its unit, a
   * label - sits in the middle of a wide box, and a box wipe would cross empty space for most of its
   * frames and stand still inside its own draw.
   */
  wipeOnInk?: boolean;
  /**
   * The leading run of the line that is set at full size, with the rest of the line at half of it.
   *
   * A quantity's number has to dominate the frame without being detached from what it counts, so the
   * value and the words that name its unit are one line on one baseline at two sizes: the number at
   * display, the phrase at half. Splitting them onto two lines would separate a number from its unit,
   * and setting them all at the smaller size would let the unit decide how big the number gets.
   */
  emphasis?: string;
  /**
   * The row's own colour. A citation states its source in the board's grey rather than its ink, and
   * the number's label is a citation, so it takes the same grey the caption under a curve takes.
   */
  color?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  // The size this line actually sets at, after the fit measurement. A transform would shrink the
  // drawing but leave the clip box where it was, and the clip is what cuts a long unit off; the font
  // size itself has to come down so the ink lands inside the box before anything clips it.
  const [fitted, setFitted] = useState(size);
  const [box, setBox] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
    hostWidth: number;
  } | null>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || !element.firstChild) return;
    const range = document.createRange();
    range.selectNodeContents(element);
    const rects = Array.from(range.getClientRects()).filter((rect) => rect.width > 1 && rect.height > 1);
    if (!rects.length) return;
    const left = Math.min(...rects.map((rect) => rect.left));
    const right = Math.max(...rects.map((rect) => rect.right));
    const top = Math.min(...rects.map((rect) => rect.top));
    const bottom = Math.max(...rects.map((rect) => rect.bottom));
    const host = element.getBoundingClientRect();
    setBox({
      left: left - host.left,
      top: top - host.top,
      width: right - left,
      height: bottom - top,
      hostWidth: host.width,
    });
    if (fitWidth) {
      const target = fitWidth * 0.96;
      const measured = right - left;
      if (measured > target * 1.01) {
        setFitted(Math.max(12, fitted * (target / measured)));
      }
    }
  }, [line, size, fitted, fitWidth]);

  // The ink's own leading and trailing edges, in the box's coordinates, and the fraction of the wipe
  // that happens inside them. Outside that range the line is empty or finished, so the boundary would
  // be crossing nothing.
  const inkStart = box ? box.left : 0;
  const inkEnd = box ? box.left + box.width : 0;
  // The declared frames of the wipe are spent on the ink, not on the blank box beside it: the
  // boundary travels from the ink's leading edge to its last in the time the direction declared. A
  // wipe that crossed the box first would stand still inside its own draw, which is the defect the
  // motion check exists to catch.
  const reveal = Math.min(1, Math.max(0, progress));
  const boxBoundary = box ? (rtl ? box.hostWidth * (1 - reveal) : box.hostWidth * reveal) : 0;
  const boundary = !wipeOnInk
    ? // The board's sentences keep the wipe they were approved with: the boundary runs across the box
      // and the nib is held inside the words, so it never floats in the empty lane beside them.
      Math.min(Math.max(boxBoundary, inkStart), inkEnd)
    : rtl
      ? inkEnd - reveal * (inkEnd - inkStart)
      : inkStart + reveal * (inkEnd - inkStart);
  return (
    <div style={{ position: "relative", width: "100%" }}>
      {box ? (
        <Nib
          // The boundary runs across the ink, not across the box. A short line - a label, a number and
          // its unit - sits in the middle of a wide box, so a wipe measured on the box spends most of
          // its frames crossing blank space and the line stands still inside a draw the direction says
          // is still moving. The boundary starts at the ink's own leading edge and ends at its last.
          x={boundary}
          y={box.top + box.height / 2}
          progress={reveal}
          ink={ink}
        />
      ) : null}
      <div
        ref={ref}
        style={{
          fontFamily: fontFor("whiteboard", line),
          fontSize: fitted,
          color,
          lineHeight: 1.35,
          direction: rtl ? "rtl" : "ltr",
          textAlign: "center",
          whiteSpace: "nowrap",
          // The box wipe keeps its exact percentage: rounding it to three decimals moved the clip by a
          // subpixel and changed 13 frames of an approved film. The ink wipe is a boundary in pixels,
          // so it is expressed as a fraction of the box and nothing is lost.
          clipPath: !wipeOnInk
            ? rtl
              ? `inset(0 0 0 ${(1 - reveal) * 100}%)`
              : `inset(0 ${(1 - reveal) * 100}% 0 0)`
            : rtl
              ? `inset(0 0 0 ${(boundary / Math.max(1, box ? box.hostWidth : 1)) * 100}%)`
              : `inset(0 ${100 - (boundary / Math.max(1, box ? box.hostWidth : 1)) * 100}% 0 0)`,
        }}
      >
        {emphasis && line.startsWith(emphasis) ? (
          <>
            <span>{emphasis}</span>
            <span style={{ fontSize: fitted / 2 }}>{line.slice(emphasis.length)}</span>
          </>
        ) : (
          line
        )}
      </div>
    </div>
  );
}

function Curve({
  points,
  ink,
  accent,
  width,
  height,
  drawnId,
  progress = 1,
}: {
  points: { label: string; value: number }[];
  ink: string;
  accent: string;
  width: number;
  height: number;
  drawnId?: string;
  progress?: number;
}) {
  const plotted = plotCurve(points, width, height);
  const problems = curveDirectionProblems(points, plotted);
  if (problems.length) {
    // A graphic that draws the inverse of its own data is refused rather than rendered.
    throw new Error(`curve: ${problems[0]}`);
  }
  const path = plotted
    .map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)},${point.y.toFixed(1)}`)
    .join(" ");
  const tip = pointAlong(plotted, progress);
  return (
    <div style={{ position: "relative", width, height }}>
    <Nib x={tip.x} y={tip.y} progress={progress} ink={accent} />
    <svg
      data-obstacle="glyph-curve"
      data-drawn-id={drawnId}
      width={width}
      height={height}
      style={{ display: "block" }}
    >
      <path
        d={path}
        fill="none"
        stroke={accent}
        strokeWidth={6}
        strokeLinecap="round"
        // Written along its own polyline from the first point to the last, stroke only: pathLength
        // normalises the dash arithmetic to the path's own length, so the direction's frame count is
        // the whole line whatever the path measures in pixels.
        pathLength={1}
        strokeDasharray={1}
        strokeDashoffset={1 - progress}
      />
    </svg>
    </div>
  );
}
