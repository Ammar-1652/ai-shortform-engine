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
const REGIONS: Record<BoardBeatKind, { top: number; height: number }> = {
  sentence: { top: 200, height: 150 },
  curve: { top: 360, height: 250 },
  share_pair: { top: 640, height: 110 },
  range: { top: 770, height: 90 },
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
                <div
                  style={{
                    fontFamily: fontFor("whiteboard", beat.text),
                    fontSize: 56,
                    lineHeight: 1.35,
                    direction: rtl ? "rtl" : "ltr",
                    textAlign: rtl ? "right" : "left",
                  }}
                >
                  {beat.text}
                </div>
              ) : null}

              {beat.kind === "curve" && beat.points?.length ? (
                <Curve points={beat.points} ink={ink} accent={accent} width={888} height={region.height} />
              ) : null}

              {beat.kind === "share_pair" && beat.values?.length === 2 ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
                  {beat.values.map((side) => (
                    <div key={side.value} data-value-line={`pair-${side.value}`} style={{ display: "flex", justifyContent: "flex-end" }}>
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
                  style={{
                    position: "absolute",
                    left: 0,
                    top: region.height + 34,
                    width: 888,
                    fontFamily: fontFor("whiteboard", beat.caption),
                    fontSize: 26,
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

/** The decay: a line through the declared points, no axis, no point labels, no interpolation marks. */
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
  const max = Math.max(...points.map((point) => point.value));
  const stepX = width / (points.length - 1);
  const path = points
    .map((point, index) => {
      const x = width - index * stepX;
      const y = height - 40 - (point.value / max) * (height - 80);
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg data-obstacle="glyph-curve" width={width} height={height} style={{ display: "block" }}>
      <path d={path} fill="none" stroke={accent} strokeWidth={6} strokeLinecap="round" />
      <circle cx={width} cy={height - 40 - ((points[0]?.value ?? 0) / max) * (height - 80)} r={9} fill={ink} />
    </svg>
  );
}
