/**
 * Pictogram Motion: flat geometric pictograms on a square grid, at most two tones each, one hero
 * object on a sun disc, entrances locked to beats with a step rather than a spring.
 */

import { AbsoluteFill, useCurrentFrame } from "remotion";

import { activeSegment, scheduleFor } from "./captionSchedule.js";
import { ValueLine } from "./ValueLine.js";
import { progress, snap, type Scene } from "./scene.js";
import { Primitives } from "../vocabulary/Primitives.js";
import { ARCHETYPES, present, shareFraction } from "../vocabulary/objects.js";
import { LABEL_INK_HEIGHT } from "./label-ink.generated.js";
import { fontFor, tokens } from "./tokens.js";
import { firstText } from "./text.js";
import { proseRuns } from "./scene.js";
import { captionRuns } from "./captionRuns.js";

export type PictogramProps = {
  /** "reading" paints every statement in turn for the time its own text needs. */
  captionSchedule?: "reading";
  scene: Scene;
  /** Frames per beat. */
  beatFrames?: number;
};

const CREAM = "#FFF6E8";
const INK = "#1C1C1C";
const GOLD = "#F5C518";
const GOLD_DARK = "#D9A800";
const SKY = "#7FA8C9";

/** A beat-locked entrance: the pictogram steps in on its beat, no overshoot. */
function stepped(frame: number, start: number, beat: number): number {
  const steps = 4;
  const p = progress(frame, start, beat);
  return Math.round(snap(p) * steps) / steps;
}

export function Pictogram({ scene, beatFrames = 20, captionSchedule }: PictogramProps) {
  const frame = useCurrentFrame();
  const t = tokens("pictogram-motion");
  const grid = 320; // one square cell = 1/6 of the frame height
  // The glyph is sized for legibility at 1080 wide, and the rows spread over the drawing band so the
  // sheet is used rather than leaving two thirds of it blank above and below the pictograms.
  const GLYPH = 250;
  // The band the rows live in, as the gate reads it: the frame's top margin to the caption zone's
  // top. The rows spread across it instead of sitting on a fixed pitch. A fixed 620 px pitch put two
  // rows at y 255 and y 875 inside a band of 192-1320, which left 313 px empty between them and
  // 138 px below them: one cause, and the fill (82.2%) and the void (313 px) were the same defect
  // seen twice. Spreading the rows fixes both at once, and the glyphs are not scaled to do it.
  const BAND_TOP = 192;
  // The band's foot is the caption zone's top, 1320. The rows are no longer fitted to it (see the
  // pitch below): they are placed from the clearance under the lowest label, which leaves a strip
  // at that foot.
  // Up to three rows: with five pictograms a 3x2 grid cannot fill this band without opening a gap
  // wider than the band's own void floor, which is the arithmetic that produced the 313 px strip.
  const rows = Math.max(1, Math.min(3, Math.ceil(scene.nodes.length / 2)));
  const columns = Math.max(1, Math.ceil(scene.nodes.length / rows));
  // The rows are placed from the clearance under them, not from the band's foot. The lowest row's
  // label has to clear the caption column by the gate's 72 px floor, and on the settled frame that
  // label's ink ends 199 px below its glyph's centre while the caption's ink starts at 1360
  // (rep301: last centre 1118, label ink 1317, statement ink 1360, clearance 43). Placing the last
  // centre at 1360 - 72 - 199 = 1089 closes the pitch by 14.5 px per row and leaves a 32 px strip
  // at the band's foot: the rows are no longer spread to fill the band, which is what the clearance
  // costs. Fitting the band was what put the lowest label inside the floor.
  // The label's ink below the centre, measured on a settled frame, plus the value line that now sits
  // under the headline node's label at the language's body size with a 12 px gap. The rows are placed
  // from the clearance under the lowest label, so a taller label column closes the pitch rather than
  // pushing the last row into the caption's floor: 383 to 360.32 with three rows, 766 to 720.64 with
  // two. Nothing comes from the type size and nothing from the 72 px floor.
  const headlineNode = scene.headline_quantity
    ? scene.nodes.find((node) => node.id === scene.headline_quantity)
    : undefined;
  const headline = headlineNode?.quantity;
  const VALUE_LINE_H = t.type.body * 1.08;
  const CAPTION_INK_TOP = 1360;
  const CLEARANCE_FLOOR = 72;
  // The rows are packed at their natural pitch and the block is centred in the band. Spreading the
  // rows to the band's top and the clearance foot put two rows at cy 323 and cy 1029.5 and left a
  // 305 px strip between row one's label ink (599) and row two's glyph top (904.5), which the void
  // gate read as an empty band over its 113 px floor. The strip was the pitch, not a missing
  // drawing: at a 250 px glyph there is no pitch that both fills the band and leaves a gap under
  // 113 px, because closing the strip by spreading needs a 466 px glyph. So the pitch comes from
  // the label ink each row actually carries plus the clearance floor, and the space the rows give
  // up goes to the band's edges, which the void measure does not count.
  const BAND_BOTTOM = 1320;
  const headlineRow = headlineNode ? Math.floor(scene.nodes.indexOf(headlineNode) / columns) : -1;
  // The label ink below a row's centre is measured, not estimated: 199 was a reserve nobody had
  // compared with the drawn label, which sits 36 px tall starting 14 px under the glyph's foot, so
  // 125 + 14 + 36 = 175.2. Keyed by the label's own string, so a label that wraps carries its own
  // number. A string the table does not carry falls back to the tallest label this language has
  // drawn, and the block-fit check is what catches an under-reserve rather than a quiet clamp.
  const drawnLabelInk = LABEL_INK_HEIGHT["pictogram-motion"] ?? {};
  const tallestDrawnLabel = Math.max(0, ...Object.values(drawnLabelInk));
  const labelGapUnderGlyph = 14;
  const inkBelow = (row: number) => {
    const inRow = scene.nodes.filter((_, index) => Math.floor(index / columns) === row);
    const ink = Math.max(0, ...inRow.map((node) => drawnLabelInk[node.label ?? ""] ?? tallestDrawnLabel));
    return GLYPH / 2 + labelGapUnderGlyph + ink + (row === headlineRow && headline ? VALUE_LINE_H + 12 : 0);
  };
  const pitches = Array.from({ length: Math.max(0, rows - 1) }, (_, index) => inkBelow(index) + CLEARANCE_FLOOR + GLYPH / 2);
  const blockH = pitches.reduce((sum, pitch) => sum + pitch, 0) + GLYPH / 2 + inkBelow(rows - 1);
  // No clamp. max(0, ...) used to push the block's top to the band the moment it stopped fitting,
  // which moved every px of the overflow to the foot, and the foot is where the caption zone begins:
  // the block spilled 6 px at the top and 31 px at the foot on the spacing film, so the clamp turned
  // a block that does not fit into a collision with the statement. Centring it splits the overflow
  // evenly and leaves the disagreement visible in both directions instead of relocating it into text.
  const blockTop = BAND_TOP + (BAND_BOTTOM - BAND_TOP - blockH) / 2;
  const cyOf = (row: number) => blockTop + GLYPH / 2 + pitches.slice(0, row).reduce((sum, pitch) => sum + pitch, 0);

  const slots = new Map<string, { cx: number; cy: number }>();
  scene.nodes.forEach((node, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const cellW = 960 / columns;
    slots.set(node.id, { cx: 60 + cellW * column + cellW / 2, cy: cyOf(row) });
  });
  const slot = (id: string) => slots.get(id);
  // A bar drawn at a fixed height for every value would assert that 0.5 and 0.2 are the same size.
  // Bars are scaled by their quantity, and only against nodes that measure the same thing.
  const metricMax = new Map<string, number>();
  for (const node of scene.nodes) {
    if (node.object === "bar" && node.quantity) {
      metricMax.set(node.quantity.metric, Math.max(metricMax.get(node.quantity.metric) ?? 0, node.quantity.value));
    }
  }
  const barScale = (id: string) => {
    const node = scene.nodes.find((item) => item.id === id);
    if (!node || node.object !== "bar" || !node.quantity) return 1;
    const max = metricMax.get(node.quantity.metric) ?? node.quantity.value;
    return Math.max(0.12, node.quantity.value / Math.max(0.0001, max));
  };
  // A share and a comparison carry their own fraction, and it has to reach the drawing: only bars
  // were scaled, so every share drew its portion at the full width of its frame and the pictogram
  // showed a solid rectangle where the content said half, or a fifth. The number was in the payload
  // and in the label, and the drawing disagreed with both.
  const fractionFor = (id: string, second = false): number | undefined => {
    const node = scene.nodes.find((item) => item.id === id);
    const quantity = node?.quantity;
    if (!quantity) return undefined;
    if (node?.object === "share") return shareFraction(quantity);
    if (node?.object === "comparison") {
      if (!second) return shareFraction(quantity);
      const other = (quantity as { value_second?: number | null }).value_second;
      return other == null ? undefined : shareFraction({ value: other, unit: quantity.unit });
    }
    return undefined;
  };
  // While a pictogram enters, show the strongest state its archetype actually has; the vocabulary
  // refuses a state an archetype does not define, and that refusal is the point.
  const enteringState = (id: string, step: number) => {
    if (step >= 1) return "rest" as const;
    const states = ARCHETYPES[id]?.states ?? ["rest"];
    return (states.includes("active") ? "active" : states.includes("highlighted") ? "highlighted" : "rest") as
      | "rest"
      | "active"
      | "highlighted"
      | "measured";
  };

  return (
    <AbsoluteFill style={{ backgroundColor: CREAM }}>
      {/* One pictogram per node of the scene, in the vocabulary's pictogram presentation. Nothing
          here names a subject: a satellite is a unit, a clock is an instrument, and the same code
          draws whatever the next scene asks for. */}
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        {scene.edges.map((edge, index) => {
          const from = slot(edge.from);
          const to = slot(edge.to);
          if (!from || !to) return null;
          const step = stepped(frame, beatFrames * (1 + index), beatFrames);
          if (step <= 0) return null;
          return (
            <line
              key={`edge-${index}`}
              x1={from.cx}
              y1={from.cy}
              x2={from.cx + (to.cx - from.cx) * step}
              y2={from.cy + (to.cy - from.cy) * step}
              stroke={INK}
              strokeWidth={t.stroke.rule}
              strokeDasharray={edge.relation === "supports" || edge.relation === "measures" ? "14 10" : undefined}
              opacity={0.7}
            />
          );
        })}
      </svg>

      {scene.nodes.map((node, index) => {
        const step = stepped(frame, beatFrames * index, beatFrames);
        if (step <= 0) return null;
        const spot = slot(node.id);
        if (!spot) return null;
        // One presentation, used twice: the glyph draws from it and the label hangs from the ink
        // it actually paints. An interval's bracket sits between 24 and 64 of its 100-unit box, so a
        // label placed under the box floated 36 units below the drawing it names.
        const presented = present(node.object ?? "plate", "pictogram", enteringState(node.object ?? "plate", step), {
          fraction: fractionFor(node.id),
          fraction2: fractionFor(node.id, true),
        });
        return (
          <div key={`node-${node.id}`}>
            <div
              data-obstacle={`glyph-${node.id}`}
              style={{
                position: "absolute",
                left: spot.cx - GLYPH / 2,
                top: spot.cy - GLYPH / 2,
                width: GLYPH,
                height: GLYPH,

              }}
            >
              <Primitives
                primitives={presented.primitives}
                left={0}
                top={0}
                size={GLYPH}
                ink={INK}
                accent={GOLD}
                strokeWidth={6}
                opacity={step}
              />
            </div>
            <div
              // The label names the glyph above it and its ink meets the glyph's box by a few
              // pixels: they are one object, declared rather than treated as a collision. The value
              // line hangs under the label in the same column, so the glyph, its name and its number
              // read as one thing and the column grows downward instead of being positioned twice.
              style={{
                position: "absolute",
                left: spot.cx - 150,
                top: spot.cy + GLYPH / 2 + 8,
                width: 300,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 12,
                opacity: step,
              }}
            >
              <div
                data-obstacle={`label-${node.id}`}
                data-label={`label-${node.id}`}
                data-label-owner={`glyph-${node.id}`}
                style={{
                  textAlign: "center",
                  fontFamily: fontFor("pictogram-motion", node.label),
                  fontSize: 30,
                  lineHeight: 1.2,
                  color: INK,
                  direction: /[\u0600-\u06FF]/.test(node.label) ? "rtl" : "ltr",
                  unicodeBidi: "plaintext",
                }}
              >
                {node.label}
              </div>
              {headline && node.id === headlineNode?.id ? (
                <ValueLine
                  language="pictogram-motion"
                  quantity={headline}
                  size={t.type.body}
                  unitSize={t.type.note}
                  align="center"
                  rtl={/[\u0600-\u06FF]/.test(headline.unit_ar ?? "")}
                />
              ) : null}
            </div>
          </div>
        );
      })}

      {/* Text column: ink on cream, Arabic and Latin resolved per line. */}
      {(() => {
        const schedule = captionSchedule === "reading"
          ? scheduleFor("pictogram-motion", scene.statements, scene.nodes.length, beatFrames)
          : null;
        const segment = schedule ? activeSegment(schedule, frame) : null;
        if (schedule && !segment) return null;
        const reveal = stepped(frame, segment ? segment.from : beatFrames * 3, beatFrames);
        if (reveal <= 0) return null;
        const line = firstText(segment?.text, scene.statements[0], scene.title);
        const rtl = /[\u0600-\u06FF]/.test(line);
        return (
          <div
            style={{
              position: "absolute",
              left: 96,
              right: 96,
              top: 1360,
              opacity: reveal,
              fontFamily: fontFor("pictogram-motion", line),
              fontSize: 62,
              lineHeight: 1.16,
              color: INK,
              direction: rtl ? "rtl" : "ltr",
              textAlign: rtl ? "right" : "left",
            }}
          >
            <span data-caption-text="statement">{captionRuns(line, proseRuns)}</span>
          </div>
        );
      })()}

      {/* The gold rule is the closing mark of the text column: it sits directly under the last line
          and its width is the column's, not a floating bar in an empty band. */}
      {(() => {
        const reveal = stepped(frame, beatFrames * 3, beatFrames);
        if (reveal <= 0) return null;
        return (
          <div
            style={{
              position: "absolute",
              left: 96,
              right: 96,
              // Below the whole paragraph, not at a fixed offset: a fixed top put the rule between
              // the second and third lines of a longer caption and read as a strikethrough. Anchored
              // to the safe bottom it clears the longest caption the layout admits.
              bottom: 96,
              opacity: reveal,
            }}
          >
            <div style={{ width: `${reveal * 42}%`, height: 14, backgroundColor: GOLD }} />
          </div>
        );
      })()}
    </AbsoluteFill>
  );
}
