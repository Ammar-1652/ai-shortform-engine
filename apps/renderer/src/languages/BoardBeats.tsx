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

import { AbsoluteFill, useCurrentFrame } from "remotion";

import { fontFor, tokens } from "./tokens.js";
import { ValueLine } from "./ValueLine.js";

export type BoardBeatKind = "sentence" | "curve" | "share_pair" | "range";

export type BoardBeat = {
  beat_id: string;
  kind: BoardBeatKind;
  /** The frames this beat owns, from the direction's own budget. */
  frames: number;
  /** A sentence beat's line. */
  text?: string;
  /** The caption under the beat, drawn verbatim from the direction. */
  caption?: string;
  /** A share pair: the two sides, each with the label that says what it counts. */
  values?: { value: string; label: string }[];
  /** A curve: the points it passes through, in order, with the interval each was measured at. */
  points?: { label: string; value: number }[];
  /** A range: the spans it draws, each with its own words. */
  spans?: { label: string; from: number; to: number }[];
};

export type BoardBeatsProps = { beats: BoardBeat[] };

/**
 * Every region sits inside the band the board is drawn in (192 to 876 of 1920), so nothing runs past
 * the foot. The sentence lane is shared: a sentence beat replaces the sentence before it, because two
 * statements held at once read as a paragraph nobody wrote. The drawings accumulate in their own
 * slots, which is what the whiteboard does.
 */
/** The board's own air, in px: the strip every pair of consecutive rows leaves between them. It is
 *  the number the board declares to the measurement (data-max-empty-strip), and the lanes below are
 *  laid out from it rather than the other way round, so a row that moves takes the air with it. */
export const BOARD_AIR = 40;
/** The caption floor. 39 px at 1080 is 14.08 px at 390, which is the smallest a caption may be on a
 *  frame nobody can zoom; the lanes below carry two lines at this size. */
export const BOARD_CAPTION_SIZE = 39;
const CAPTION_LINE = Math.round(BOARD_CAPTION_SIZE * 1.3); // 51
const CAPTION_TWO = CAPTION_LINE * 2; // 102
/** The curve's caption, measured: 118 px at the floor in the board's 888 px column. */
const CURVE_CAPTION = 118;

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
  sentence: { top: 96, height: 464, captionTop: 0, captionHeight: 0 },
  // The curve's field runs from the sentence lane's foot, one air below it, to the air above the pair
  // lane: 529 px of drawing, then the air, then its caption's two lines, then the air again.
  // The curve's caption is the one that wraps: measured at the floor it draws 118 px in the 888 px
  // column, so its lane is 118 and not the two lines the floor was expected to need. A lane declared
  // smaller than the ink it carries is a declaration the drawing contradicts.
  curve: { top: 600, height: 529 + BOARD_AIR + CURVE_CAPTION, captionTop: 529 + BOARD_AIR, captionHeight: CURVE_CAPTION },
  // The pair's rows draw 53 px each with 28 between them, 134 in all: the lane is the drawn height,
  // not the height the row was told to be, because a caption placed from a guess leaves 42 px where
  // the board declares 40. The range's two rows are 130.
  share_pair: { top: 1327, height: 134 + BOARD_AIR + CAPTION_LINE, captionTop: 134 + BOARD_AIR, captionHeight: CAPTION_LINE },
  range: { top: 1592, height: 130 + BOARD_AIR + CAPTION_LINE, captionTop: 130 + BOARD_AIR, captionHeight: CAPTION_LINE },
};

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

  return (
    <AbsoluteFill style={{ backgroundColor: paper, color: ink }}>
      {beats.map((beat, index) => {
        const start = starts[index] ?? 0;
        const visible = frame >= start;
        if (!visible) return null;
        const region = REGIONS[beat.kind];
        const latestSentence = beats.reduce((last, candidate, candidateIndex) => (candidate.kind === "sentence" && candidateIndex <= index ? candidateIndex : last), -1);
        if (beat.kind === "sentence" && index !== latestSentence) return null;
        const rtl = /[\u0600-\u06FF]/.test(beat.text ?? beat.caption ?? "");
        return (
          <div key={beat.beat_id}>
            <div
              style={{
                position: "absolute",
                left: 96,
                top: region.top,
                width: 888,
                height: region.height,
              }}
            >
              {beat.kind === "sentence" && beat.text ? (
                // Centred in the whole usable region, at the largest size the line can carry across
                // it: a sentence alone on a board is the board, not a caption on an empty page.
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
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
                  <div
                    data-obstacle={`${beat.beat_id}-sentence`}
                    style={{
                      fontFamily: fontFor("whiteboard", beat.text),
                      fontSize: 84,
                      lineHeight: 1.35,
                      direction: rtl ? "rtl" : "ltr",
                      textAlign: "center",
                    }}
                  >
                    {beat.text}
                  </div>
                </div>
              ) : null}

              {beat.kind === "curve" && beat.points?.length ? (
                <Curve points={beat.points} ink={ink} accent={accent} width={888} height={region.captionTop - BOARD_AIR} />
              ) : null}

              {beat.kind === "share_pair" && beat.values?.length === 2 ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
                  {beat.values.map((side) => (
                    <div
                      key={side.value}
                      data-board-row={`pair-${side.value}`}
                      data-obstacle={`${beat.beat_id}-value-${side.value}`}
                      style={{ display: "flex", justifyContent: "flex-end" }}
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

              {beat.kind === "range" && beat.spans?.length ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
                  {beat.spans.map((span, spanIndex) => (
                    <div key={span.label} style={{ position: "relative", height: 54 }}>
                      <div
                        data-obstacle={`span-${spanIndex}`}
                        style={{
                          position: "absolute",
                          left: `${span.from * 100}%`,
                          width: `${(span.to - span.from) * 100}%`,
                          top: 22,
                          height: 10,
                          backgroundColor: accent,
                        }}
                      />
                      <div
                        data-label={`span-label-${spanIndex}`}
                        style={{
                          position: "absolute",
                          right: 0,
                          top: 0,
                          fontFamily: fontFor("whiteboard", span.label),
                          fontSize: t.type.note,
                          direction: "rtl",
                        }}
                      >
                        {span.label}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}

              {beat.caption ? (
                <div
                  data-caption-text={`${beat.beat_id}-caption`}
                  // A caption is a row of the board, so the air above and below it is measured like the
                  // air around any other row. Without this the strip between the curve's foot and the
                  // pair read as one 182 px hole with a caption floating in it.
                  data-obstacle={`${beat.beat_id}-caption-row`}
                  style={{
                    position: "absolute",
                    left: 0,
                    top: region.captionTop,
                    width: 888,
                    height: region.captionHeight,
                    fontFamily: fontFor("whiteboard", beat.caption),
                    fontSize: BOARD_CAPTION_SIZE,
                    lineHeight: 1.3,
                    color: "#3a3a3a",
                    direction: rtl ? "rtl" : "ltr",
                    textAlign: rtl ? "right" : "left",
                  }}
                >
                  {beat.caption}
                </div>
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

function Curve({
  points,
  ink,
  accent,
  width,
  height,
}: {
  points: { label: string; value: number }[];
  ink: string;
  accent: string;
  width: number;
  height: number;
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
  return (
    <svg data-obstacle="glyph-curve" width={width} height={height} style={{ display: "block" }}>
      <path d={path} fill="none" stroke={accent} strokeWidth={6} strokeLinecap="round" />
    </svg>
  );
}
