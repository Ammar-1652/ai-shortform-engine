/**
 * Blueprint: pale ruled drawing on a dark ground, dimension lines with arrowheads, a title block,
 * and strokes that draw on along their length in drafting order.
 */

import { AbsoluteFill, useCurrentFrame } from "remotion";

import { activeSegment, scheduleFor } from "./captionSchedule.js";
import { progress, valueLine, type Scene, type SceneQuantity } from "./scene.js";
import { separationFloor, ValueLine, valueLineHeight } from "./ValueLine.js";
import { fontFor, tokens } from "./tokens.js";
import { Primitives } from "../vocabulary/Primitives.js";
import { present, shareFraction } from "../vocabulary/objects.js";
import { firstText } from "./text.js";
import { proseRuns } from "./scene.js";
import { captionRuns } from "./captionRuns.js";

/** A window in frames: when it starts, and how long it takes. */
export type RevealWindow = [number, number];

/** When one plate's outline, glyph, label, value line and leader arrive. */
export type PlateReveal = {
  plate: RevealWindow;
  glyph: RevealWindow;
  label: RevealWindow;
  value: RevealWindow;
  leader: RevealWindow;
};

/**
 * Where every part of the sheet arrives, built by scripts/build_visual_language_props.py from the
 * scene's own reveal beats and the reading schedule.
 *
 * The plan travels in the props rather than being derived here for the same reason the board's beats
 * do: the props are what the film was told to draw, so the check that judges whether the film moves
 * reads the same numbers the film drew from. A component that decided its own schedule could not be
 * judged against a declaration, and a drawing with no declaration is how this film came to finish
 * itself in its first 120 frames of 904.
 */
export type RevealPlan = {
  declared: boolean;
  entrance: { sheet: RevealWindow; grid: RevealWindow; title_block: RevealWindow };
  plates: Record<string, PlateReveal>;
  edges: Record<string, RevealWindow>;
  windows: { statement: number; from: number; frames: number; draw_end: number }[];
  tail: RevealWindow;
  settle_frames: number;
};

export type BlueprintProps = {
  /** "reading" paints every statement in turn for the time its own text needs. */
  captionSchedule?: "reading";
  scene: Scene;
  stepFrames?: number;
  /** Where each part of the sheet arrives; absent means the pre-plan fixed entrance. */
  revealPlan?: RevealPlan;
};

// The label's drawn height under a plate, ink measured on the settled frame. Module scope because the
// row derivation and the dimension callout both need it, and a second copy would drift.
// The label band is an output of the text, not a constant: the source's own wording wraps to three
// lines at the three-column width, and a two-line reserve let the third line run into the callout
// and the relation runs (2286 label collisions, heat-pump blueprint, rep247). Three lines of 34 plus
// the 12 px gap under the plate.
const PLATE_LABEL_INK = 12 + 49 * 3;

/** How many lines a label takes in a plate of this width. Arabic sets about 13 px a character at
 *  26 px type, so the plate's inner width gives the characters a line holds. */
export function labelLines(label: string, charsPerLine: number): number {
  return Math.max(1, Math.ceil(label.length / Math.max(1, charsPerLine)));
}

/** The band a label needs: its lines at 26 px type with 1.3 leading, plus the 12 px gap under the
 *  plate. The line is 49 px, not 38 and not 34: a four-line label measured 150 px of ink and ran 6 px
 *  past a band that allowed 34 px a line (spacing set, rep268), and 38 was the line box, while the ink
 *  of a 26 px Arabic line measures 49 on the settled frame (label-meta, 1289.59 to 1338.59). A band
 *  built from the box reserves 11 px less than the label draws, for every line. */
export function labelBandFor(lines: number): number {
  return 12 + 49 * Math.max(1, lines);
}

export type RowLayout =
  | { ok: true; plateHeight: number; rowGap: number; rowBands: number[] }
  | { ok: false; reason: string; needed: number; band: number };

/** Total derivation of a stacked layout: band, per-row label bands and the void floor in, a plate
 *  height and a row gap out, for any input, or a refusal that names the numbers.
 *
 *  The gap never exceeds the void floor less a margin, so the empty strip between two rows stays
 *  inside the floor. The plate is what remains of the band after the row gaps and the label bands.
 *  When that leaves less than a plate's minimum, this refuses rather than shaving: a silently
 *  smaller plate is exactly the class of defect the rule is here to stop. */
export function deriveRows(input: { band: number; rowBands: number[]; voidFloor: number; minPlate?: number }): RowLayout {
  const rows = input.rowBands.length;
  const minPlate = input.minPlate ?? 160;
  const rowGap = Math.min(Math.max(24, input.voidFloor - 8), Math.round(input.band * 0.1));
  const bands = input.rowBands.reduce((total, band) => total + band, 0);
  const gaps = rowGap * Math.max(0, rows - 1);
  const plateHeight = (input.band - bands - gaps) / rows;
  if (!Number.isFinite(plateHeight) || plateHeight < minPlate) {
    const needed = rows * (minPlate + 0) + bands + gaps;
    return {
      ok: false,
      reason:
        `${rows} rows of ${input.rowBands.map((band) => `${band}`).join("+")} px label bands and ${rowGap} px gaps ` +
        `leave ${Math.round(plateHeight)} px for a plate in a ${input.band} px band; the minimum is ${minPlate}`,
      needed,
      band: input.band,
    };
  }
  return { ok: true, plateHeight, rowGap, rowBands: input.rowBands };
}

type Placement = { id: string; label: string; note?: string; object?: string; x: number; y: number; w: number; h: number; quantity?: SceneQuantity; labelBand: number; carriesValue?: boolean };

/**
 * Lay the scene out from its own structure. Nodes are ordered by walking the edges, so the drawing
 * follows the graph rather than the array, and a branching scene reads as a branch.
 */
function place(scene: Scene, sheet: { left: number; top: number; width: number; height: number }): Placement[] {
  const byId = new Map(scene.nodes.map((node) => [node.id, node]));
  const degree = new Map<string, number>();
  for (const node of scene.nodes) degree.set(node.id, 0);
  for (const edge of scene.edges) {
    degree.set(edge.from, (degree.get(edge.from) ?? 0) + 1);
    degree.set(edge.to, (degree.get(edge.to) ?? 0) + 1);
  }
  const order: string[] = [];
  const seen = new Set<string>();
  const walk = (id: string) => {
    if (seen.has(id) || !byId.has(id)) return;
    seen.add(id);
    order.push(id);
    for (const edge of scene.edges) {
      if (edge.from === id) walk(edge.to);
      if (edge.to === id) walk(edge.from);
    }
  };
  // Start at an end of the graph when there is one, so a chain reads in its own direction.
  const ends = scene.nodes.filter((node) => (degree.get(node.id) ?? 0) <= 1).map((node) => node.id);
  for (const id of [...ends, ...scene.nodes.map((node) => node.id)]) walk(id);

  // Three columns from four nodes up, not from five: the title block is a cell on the sheet too, and
  // at two columns a four-node scene fills the bottom-right cell it needs, which is how the block
  // came to be painted inside the fourth card (3998 collisions, heat-pump set, 8 December). At three
  // columns the last row holds the fourth plate and leaves the block's corner free.
  const columns = order.length >= 4 ? 3 : 2;
  const rows = Math.ceil(order.length / columns);
  const cellW = (sheet.width - 100) / columns;
  // Rows fill the sheet rather than crowding into its top: a schematic that uses a third of the page
  // reads as an unfinished drawing. They are pulled together until the gap between them is the
  // widest the void floor allows, because the old pitch left a 253 px strip between the two rows
  // (rep173) while the drawing itself ended at the label above it. The cost is stated rather than
  // hidden: two rows of 457 px plus a 125 px gap span 1039 px of the 1248 px band, 83.3%, which is
  // under the 85% fill floor. Filling the band would mean growing the plates to suit the number.
  // The plate is an output of the space, not an input to it. The band is 192-1440 (1248 px), there
  // are `rows` rows, and the gap between rows is the void floor expressed as geometry: a tenth of the
  // band, 125 px. What is left divides into the rows, and the ink of the label under each plate takes
  // its own 87 px, so the plate is what remains: (1248 - 125) / 2 = 561.5 per row, minus 87 = 474.5.
  // Asked why the plates are that size, the answer is the band, the row count and the gap rule; the
  // fill floor is not part of the derivation.
  const BAND = { top: 192, bottom: 1440 };
  // The plate, the label band and the row gap are one derivation, not three constants: a fixed 87 px
  // band, a fixed callout block and a fixed row gap were the same mistake three times, a constant
  // standing where an output belonged. Each row's band is its own tallest label, the gap is the void
  // floor less a margin, and the plate is whatever remains for the given band and row count.
  const plateWidth = cellW - 30;
  const charsPerLine = Math.max(8, Math.floor((plateWidth - 40) / 13));
  const rowBands: number[] = [];
  order.forEach((id, index) => {
    const row = Math.floor(index / columns);
    rowBands[row] = Math.max(rowBands[row] ?? 0, labelBandFor(labelLines(byId.get(id)?.label ?? "", charsPerLine)));
  });
  // The value line sits under the headline node's label, in the same column, so the label band of
  // that row reserves it: the line's own height plus a 12 px gap, and two rows when the quantity is
  // a comparison. The plate is what remains of the band after the label bands and the gaps, so this
  // is a real cost paid by the drawing and it is named rather than absorbed: with two rows of
  // 1248 px band and a 117 px gap, a single value takes the plate from 477.5 to 448.82 and a
  // comparison from 439.5 to 445.14 once the freed band is counted. The 160 px plate floor is not
  // breached, so the derivation accepts it.
  const headlineId = scene.headline_quantity;
  const headlineIndex = headlineId ? order.indexOf(headlineId) : -1;
  const headlineRow = headlineIndex >= 0 ? Math.floor(headlineIndex / columns) : -1;
  const headlineQuantity = headlineIndex >= 0 ? byId.get(headlineId ?? "")?.quantity : undefined;
  if (headlineRow >= 0 && headlineQuantity) {
    // The line's own drawn height, from the rows it has and the wrap of each side, plus the
    // separation the column keeps above it. `body * 1.08 * rows` reserved one row for a comparison
    // that draws two, and a side that wraps makes a row taller than its number's line box.
    const lineHeight =
      valueLineHeight("blueprint", valueLine(headlineQuantity), cellW - 30, tokens("blueprint").type.body, tokens("blueprint").type.note) +
      separationFloor(tokens("blueprint").type.note);
    rowBands[headlineRow] = (rowBands[headlineRow] ?? 0) + lineHeight;
  }
  const bandHeight = BAND.bottom - BAND.top;
  const layout = deriveRows({ band: bandHeight, rowBands, voidFloor: Math.round(bandHeight * 0.1) });
  if (!layout.ok) {
    // Refuse with the numbers rather than shaving the plate to fit: a drawing that silently shrinks
    // below the minimum is the defect this rule exists to prevent.
    throw new Error(`blueprint layout refused: ${layout.reason}`);
  }
  const PLATE_H = layout.plateHeight;
  const rowTops: number[] = [];
  let cursor = BAND.top;
  for (let row = 0; row < rows; row += 1) {
    rowTops[row] = cursor;
    cursor += PLATE_H + (layout.rowBands[row] ?? 0) + layout.rowGap;
  }
  return order.map((id, index) => {
    const node = byId.get(id)!;
    const column = index % columns;
    const row = Math.floor(index / columns);
    return {
      id,
      label: node.label,
      note: node.note,
      object: node.object,
      x: sheet.left + 50 + column * cellW,
      y: rowTops[row] ?? BAND.top,
      w: cellW - 30,
      h: PLATE_H,
      quantity: node.quantity,
      // The label's own band, not the row's: the row band of the node that carries the value
      // already includes the value line's height and the separation floor under it, so giving the
      // label the whole row band pushed the value line out of the band entirely. On blueprint
      // spacing the label box filled 1239.4 to 1440 and the value line then drew 1458 to 1591.6,
      // 151.6 px past a band that ends at 1440 and straight through the statement caption. The row
      // band stays in layout.rowBands where the layout arithmetic needs it.
      labelBand: labelBandFor(labelLines(node.label ?? "", charsPerLine)),
      carriesValue: Boolean(headlineQuantity) && node.id === headlineId,
    };
  });
}

/** A share's fraction, read from the unit the source states: a percent is a hundredth, and a
 *  quantity the source already states as a fraction of the whole is used as it stands. Dividing 0.5
 *  by a hundred drew half of a whole as nothing. */
/** The line drawing of a plate's own object, falling back to the generic plate if the vocabulary
 *  has no rest state for it, so a missing state never breaks a render. */
function drawingFor(object: string | undefined, fraction?: number, count?: number, fraction2?: number) {
  try {
    return present(object ?? "plate", "line", "rest", { fraction, count, fraction2 }).primitives;
  } catch {
    return present("plate", "line").primitives;
  }
}

export function Blueprint({ scene, stepFrames = 24, captionSchedule, revealPlan }: BlueprintProps) {
  const frame = useCurrentFrame();
  const t = tokens("blueprint");
  const ink = t.ink;
  // 1450 not 1500: the caption below the sheet needs the band the stress fixture occupies, and
  // the drawing gives up the height rather than the caption giving up its type size.
  const sheet = { left: 84, top: 120, width: 912, height: 1330 };

  const schedule = captionSchedule === "reading"
    ? scheduleFor("blueprint", scene.statements, scene.nodes.length, stepFrames ?? 19)
    : null;
  // The entrance: the sheet is ruled, then the grid is drawn, then the title block is uncovered.
  // Without a plan every part is simply there, which is what the films before this one drew.
  const entrance = (key: keyof RevealPlan["entrance"]) =>
    revealPlan ? progress(frame, revealPlan.entrance[key][0], revealPlan.entrance[key][1]) : 1;
  /**
   * When one part of one plate arrives. With a plan, from the plan; without one, the fixed entrance
   * every blueprint film drew before: plates eight frames apart, labels two frames later.
   */
  const arrival = (id: string, key: keyof PlateReveal, index: number, offset: number, frames: number) => {
    const window = revealPlan?.plates[id]?.[key];
    return window ? progress(frame, window[0], window[1]) : progress(frame, offset + index * 8, frames);
  };
  const refusal = (() => {
    try {
      return { ok: true as const, placements: place(scene, sheet) };
    } catch (error) {
      // A layout that refuses its own numbers says so in the frame, not only in a stack trace. The throw
      // reached the measure as an empty scene with no reason attached - no_union, no_leaders,
      // no_captions and not one number - and the reason is the one thing an operator needs. The refusal
      // is drawn as an empty frame carrying its numbers, and the gate reports it as refused_layout.
      return { ok: false as const, reason: error instanceof Error ? error.message : String(error) };
    }
  })();
  if (!refusal.ok) {
    return (
      <AbsoluteFill>
        <div data-refusal={refusal.reason} style={{ position: "absolute", inset: 0 }} />
      </AbsoluteFill>
    );
  }
  const placements = refusal.placements;
  const centre = new Map(placements.map((item) => [item.id, { x: item.x + item.w / 2, y: item.y + item.h / 2 }]));
  const plates = new Map(placements.map((item) => [item.id, item]));
  // A quantity is drawn to scale only against nodes that measure the same thing.
  // Exactly one element is cross-sectioned: the one carrying the largest declared quantity, so the
  // hatch marks the dimensioned part of the drawing rather than every plate.
  let hatched: string | null = null;
  let hatchedValue = Number.NEGATIVE_INFINITY;
  for (const item of placements) {
    if (item.quantity && item.quantity.value > hatchedValue) {
      hatched = item.id;
      hatchedValue = item.quantity.value;
    }
  }
  const titleColumns = scene.nodes.length > 4 ? 3 : 2;
  const titleCellW = (sheet.width - 100) / titleColumns;
  const metrics = new Map<string, number>();
  for (const item of placements) {
    if (item.quantity) metrics.set(item.quantity.metric, Math.max(metrics.get(item.quantity.metric) ?? 0, item.quantity.value));
  }

  return (
    <AbsoluteFill style={{ backgroundColor: t.surfaces[0] }}>
      {/* Sheet and drafting grid. The sheet is ruled on, and the grid grows out of the sheet's own
          edges rather than being there before the film starts: a drawing that arrives finished is the
          defect this direction exists to remove. */}
      <div
        style={{
          position: "absolute",
          left: sheet.left,
          top: sheet.top,
          width: sheet.width,
          height: sheet.height,
          backgroundColor: t.surfaces[1],
        }}
      />
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        <defs>
          <pattern id="hatch" width="12" height="12" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
            <line x1="0" y1="0" x2="0" y2="12" stroke={t.signal} strokeWidth={2} />
          </pattern>
        </defs>
        {(() => {
          const ruled = entrance("sheet");
          if (ruled <= 0) return null;
          return (
            <rect
              data-obstacle="sheet"
              x={sheet.left}
              y={sheet.top}
              width={sheet.width}
              height={sheet.height}
              fill="none"
              stroke={t.quiet}
              strokeWidth={1}
              pathLength={1}
              style={{ strokeDasharray: 1, strokeDashoffset: 1 - ruled }}
            />
          );
        })()}
        <g stroke={t.quiet} strokeWidth={1} opacity={0.28}>
          {Array.from({ length: 24 }, (_, index) => (
            <line
              key={`gv-${index}`}
              x1={sheet.left + index * 40}
              y1={sheet.top}
              x2={sheet.left + index * 40}
              y2={sheet.top + sheet.height * entrance("grid")}
            />
          ))}
          {Array.from({ length: 38 }, (_, index) => (
            <line
              key={`gh-${index}`}
              x1={sheet.left}
              y1={sheet.top + index * 40}
              x2={sheet.left + sheet.width * entrance("grid")}
              y2={sheet.top + index * 40}
            />
          ))}
        </g>

        {/* Nodes, each plate drawn on its own stroke. */}
        <g fill="none" stroke={ink} strokeWidth={t.stroke.rule} strokeLinecap="round">
          {placements.map((item, index) => {
            const p = arrival(item.id, "plate", index, 6, 20);
            if (p <= 0) return null;
            // pathLength normalises the path to 1, so the dash offset is the drawn fraction of THIS
            // plate. A fixed 4000-unit dash against a 1376-unit perimeter drew the whole outline
            // from p=0 to p=0.66 and then nothing: eleven identical frames in the middle of a plate's
            // own draw window, which is the same class of defect as a film that never moves.
            const style = { strokeDasharray: 1, strokeDashoffset: 1 - p };
            const c = 14;
            const path = `M ${item.x + c} ${item.y} H ${item.x + item.w - c} L ${item.x + item.w} ${item.y + c} V ${item.y + item.h - c} L ${item.x + item.w - c} ${item.y + item.h} H ${item.x + c} L ${item.x} ${item.y + item.h - c} V ${item.y + c} Z`;
            return (
              <g key={`node-${item.id}`}>
                <path data-obstacle={`plate-${item.id}`} d={path} pathLength={1} style={style} />
                {item.id === hatched ? (
                  // The section is hatched only where the content gives it a measurable extent.
                  <path d={path} fill="url(#hatch)" stroke="none" opacity={0.3 * p} />
                ) : null}
              </g>
            );
          })}
        </g>

        {/* Relations, drawn from the scene's own edges and labelled with what they assert. */}
        <g fill="none" stroke={t.signal} strokeWidth={t.stroke.hair}>
          {scene.edges.map((edge, index) => {
            const from = centre.get(edge.from);
            const to = centre.get(edge.to);
            const fromPlate = plates.get(edge.from);
            const toPlate = plates.get(edge.to);
            if (!from || !to || !fromPlate || !toPlate) return null;
            const p = revealPlan?.edges[String(index)]
              ? progress(frame, revealPlan.edges[String(index)]![0], revealPlan.edges[String(index)]![1])
              : progress(frame, 40 + index * 6, 18);
            if (p <= 0) return null;
            // A relation runs orthogonally and keeps to the gutters between plates: it leaves the
            // edge facing its target, turns in the gutter, and enters the target's facing edge, so
            // it never crosses a plate, a label or a dimension line.
            const midA = fromPlate.y + fromPlate.h / 2;
            // A relation that changes row enters the target at its top edge rather than at its
            // middle: the middle of a plate in the row below is reached by a run down the gutter
            // that passes through the label band under the plate above, which is where the line was
            // landing on النسبة.
            const sameRow = Math.abs(fromPlate.y - toPlate.y) < 2;
            const midB = sameRow ? toPlate.y + toPlate.h / 2 : toPlate.y + 14;
            const aRight = fromPlate.x + fromPlate.w;
            const bRight = toPlate.x + toPlate.w;
            // Two plates in one column are joined by a run down the side of the column, not between
            // them: the label band under the upper plate spans its full width, so any gutter inside
            // that width puts the vertical run through the words.
            // A last-row plate has no row gap under it: dropping the cross-run below its callout
            // left the band (1460 in a band that ends at 1440, heat-pump blueprint, frame 58,
            // rep241). The run takes its y from the row the plate is in, so a middle-row plate
            // drops below its callout and a last-row plate goes up through the gap above its row.
            const bandBottom = sheet.top + 72 + sheet.height - 82;
            const idealCross = fromPlate.y + fromPlate.h + fromPlate.labelBand + 20;
            const crossY = idealCross > bandBottom - 40 ? fromPlate.y - 60 : idealCross;
            const sameColumn = Math.abs(fromPlate.x - toPlate.x) < 2;
            const goesRight = sameColumn ? true : toPlate.x > fromPlate.x;
            // The gutter clears the plates' label boxes, which are wider than the plates' edges:
            // 15 px put the vertical run inside the label band and the line ended on the words.
            // The label's ink, not its box, is what the run has to clear: a short word in a
            // plate-wide box ends well before the box does, and the ink measurement found the line
            // 8 px inside it at 44.
            const pts: Array<[number, number]> =
              Math.abs(midA - midB) < 2
                ? [
                    [goesRight ? aRight : fromPlate.x, midA],
                    [goesRight ? toPlate.x : bRight, midB],
                  ]
                : [
                    // A relation that changes row runs below the source plate's label band before
                    // it turns across: turning at the plate's mid-height put the vertical run
                    // through the label's ink, which the ink-rect measurement showed plainly.
                    // The run drops at the plate's facing edge rather than at a fixed offset from
                    // it: with a column gap narrower than the offset, relativity's drop at 68 px
                    // left of x 675 landed at 607, inside clocks, and the run crossed clocks' label
                    // ink at x 525. Dropping at the edge itself clears both plates and both label
                    // bands, and the cross-run stays below them.
                    [goesRight ? aRight : fromPlate.x, midA],
                    [goesRight ? aRight + 20 : fromPlate.x, crossY],
                    [goesRight ? toPlate.x : bRight + 20, crossY],
                    [goesRight ? toPlate.x : bRight, midB],
                  ];
            const segments = pts.length - 1;
            let remaining = p * segments;
            const drawnPts: string[] = [`${pts[0]![0]},${pts[0]![1]}`];
            for (let i = 0; i < segments && remaining > 0; i += 1) {
              const [x1, y1] = pts[i]!;
              const [x2, y2] = pts[i + 1]!;
              const f = Math.min(1, remaining);
              drawnPts.push(`${x1 + (x2 - x1) * f},${y1 + (y2 - y1) * f}`);
              remaining -= 1;
            }
            const tip = pts[pts.length - 1]!;
            return (
              <g key={`edge-${index}`}>
                <polyline
                  data-obstacle={`relation-${index}`}
                  points={drawnPts.join(" ")}
                  strokeDasharray={edge.relation === "supports" || edge.relation === "measures" ? "10 8" : undefined}
                />
                {p >= 1 ? <circle cx={tip[0]} cy={tip[1]} r={5} fill={t.signal} stroke="none" opacity={0.85} /> : null}
              </g>
            );
          })}
        </g>

      </svg>

      {/* Each plate carries a line drawing of the object it stands for, so the sheet reads as detail
          views of the parts rather than as empty boxes on a grid. */}
      {placements.map((item, index) => {
        const p = arrival(item.id, "glyph", index, 6, 20);
        if (p <= 0) return null;
        const size = Math.min(item.w, item.h) - 56;
        // A quantity draws to its own value against the other nodes that measure the same thing, so
        // 0.5 and 0.2 are different drawings rather than the same shape with different numbers.
        const scale =
          item.object === "bar" && item.quantity
            ? Math.max(0.15, item.quantity.value / Math.max(1e-6, metrics.get(item.quantity.metric) ?? item.quantity.value))
            : 1;
        return (
          <div
            key={`drawing-${item.id}`}
            data-obstacle={`glyph-${item.id}`}
            style={{
              position: "absolute",
              left: item.x + (item.w - size) / 2,
              top: item.y + (item.h - size) / 2,
              width: size,
              height: size,
              opacity: p,
            }}
          >
            <Primitives
              primitives={drawingFor(
                item.object,
                // A glyph that carries a value draws to that value, not to the entrance's progress:
                // a share fills its whole by its own number, and a curve rises to its own height
                // against the largest value that shares its metric. Both still grow with the draw,
                // so a plate does not appear with a finished glyph.
                item.object === "share" && item.quantity
                  ? Math.min(1, Math.max(0, shareFraction(item.quantity))) * scale
                  : item.object === "comparison" && item.quantity
                    ? Math.min(1, Math.max(0, shareFraction(item.quantity))) * scale
                  : item.object === "curve" && item.quantity
                    ? Math.max(0.15, item.quantity.value / Math.max(1e-6, metrics.get(item.quantity.metric) ?? item.quantity.value)) * scale
                    : scale,
                // A count is counted: four is four strokes.
                item.object === "tally" && item.quantity ? item.quantity.value : undefined,
                // A comparison draws its second value in the same frame, against the same whole.
                item.object === "comparison" && item.quantity && item.quantity.value_second !== undefined && item.quantity.value_second !== null
                  ? Math.min(1, Math.max(0, shareFraction({ value: item.quantity.value_second, unit: item.quantity.unit }))) * scale
                  : undefined,
              )}
              left={0}
              top={0}
              size={size}
              ink={ink}
              accent={t.signal}
              strokeWidth={2.6}
            />
          </div>
        );
      })}


      {/* Leaders: a drafting tick from each plate's lower edge to the label that names it, so the
          label is attached to its element the way a technical drawing attaches a callout. */}
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        <g stroke={t.signal} fill={t.signal} strokeWidth={t.stroke.hair}>
          {placements.map((item, index) => {
            const p = arrival(item.id, "leader", index, 16, 14);
            if (p <= 0) return null;
            const x1 = item.x + 12;
            const y1 = item.y + item.h;
            const x2 = item.x + 12;
            // The tick's dot stops clear of the label's ink: at +10 with a 3 px dot the leader's
            // own box reached into the label and every frame measured as a collision.
            const y2 = item.y + item.h + 5;
            // Marked on the group, not the line: a vertical hairline has zero width and the
            // obstacle sweep drops zero-area boxes, so the line alone would never be measured.
            return (
              <g key={`leader-${item.id}`} data-obstacle={`leader-${item.id}`} opacity={p}>
                <line x1={x1} y1={y1} x2={x1 + (x2 - x1) * p} y2={y1 + (y2 - y1) * p} />
                <circle cx={x2} cy={y2} r={3} />
              </g>
            );
          })}
        </g>
      </svg>

      {/* Node labels, inside their plates and wrapping there. */}
      {placements.map((item, index) => {
        const p = arrival(item.id, "label", index, 10, 16);
        const v = arrival(item.id, "value", index, 10, 16);
        if (p <= 0) return null;
        const rtl = /[\u0600-\u06FF]/.test(item.label);
        return (
          <div
            key={`label-${item.id}`}
            style={{
              position: "absolute",
              left: item.x,
              top: item.y + item.h + 12,
              width: item.w,
              display: "flex",
              flexDirection: "column",
              alignItems: rtl ? "flex-end" : "flex-start",
              gap: separationFloor(t.type.note),
            }}
          >
          <div
            data-obstacle={`label-${item.id}`}
            data-label={`label-${item.id}`}
            // The label's own plate and its own callout tick are not collisions: they are the
            // annotation the label belongs to, declared rather than inferred.
            data-label-owner={`plate-${item.id},leader-${item.id}`}
            style={{
              // In flow, so the value line that follows it starts where the label's band ends. As an
              // absolutely positioned box the label was out of the column's flow, so the line took
              // the column's first slot and drew on the words: frame 35 of the spacing film, where
              // label-meta and value-number-0 overlapped at x 305-355, y 1304-1345. The box is the
              // plate's width with border-box, which is the width labelBandFor assumed when it
              // counted the lines this band has to hold.
              width: item.w,
              boxSizing: "border-box",
              // Inset labels were tried and reverted: at 64 px a side the Arabic labels broke words
              // across lines ("ميكروثاني / ة يوميا"), which is worse than the collision. The label
              // box stays the plate's width and the relation has to be routed, not the words
              // squeezed.
              // The label is right-aligned in an RTL sheet, so its ink sits at the box's right edge
              // and reaches towards the gutter a relation runs down. The padding holds the ink back
              // from the edge without narrowing the box and breaking words.
              paddingLeft: 20,
              paddingRight: 20,
              // The element's own box is sized from the ink metric, not from the nominal line box: a
              // 26 px Arabic line draws 49 px of ink, so an element built from the line boxes measured
              // 67.6 px while its ink was 83, and the ink ran 7.9 px above its own element and 7.5 px
              // below it. The band already reserves 49 a line; the element now holds what the band
              // reserves, less the 12 px gap under the plate.
              minHeight: Math.max(0, item.labelBand - 12),
              display: "flex",
              alignItems: "flex-start",
              // flex-start is the reading edge: the right in an RTL sheet, the left in an LTR one.
              // flex-end put a one-word Arabic label at the left of its box while its neighbours,
              // which wrap to the full width, stayed right, so التذكر sat 136 px left of every
              // label beside it.
              justifyContent: "flex-start",
              fontFamily: fontFor("blueprint", item.label),
              // The label wraps inside the plate rather than spilling past its edge: 26 px holds a
              // three-word Arabic phrase on two lines in a 170 px plate.
              fontSize: 26,
              lineHeight: 1.3,
              wordBreak: "break-word",
              color: ink,
              opacity: p,
              // The label is written on rather than faded in: a clip that opens along the reading edge
              // is what a drafting hand looks like, and it keeps changing ink on every frame of a long
              // window, which a fade does not once the opacity steps fall below a pixel.
              clipPath: rtl
                ? `inset(0 ${Math.max(0, (1 - p) * 100)}% 0 0)`
                : `inset(0 0 0 ${Math.max(0, (1 - p) * 100)}%)`,
              direction: rtl ? "rtl" : "ltr",
              unicodeBidi: "plaintext",
              textAlign: rtl ? "right" : "left",
            }}
          >
            {item.label}
          </div>
            {item.carriesValue && item.quantity ? (
              <div
                style={{
                  width: "100%",
                  opacity: v,
                  clipPath: rtl
                    ? `inset(0 ${Math.max(0, (1 - v) * 100)}% 0 0)`
                    : `inset(0 0 0 ${Math.max(0, (1 - v) * 100)}%)`,
                }}
              >
                <ValueLine
                  language="blueprint"
                  quantity={item.quantity}
                  size={t.type.body}
                  unitSize={t.type.note}
                  rowWidth={item.w - 40}
                  align={rtl ? "right" : "left"}
                  rtl={rtl}
                />
              </div>
            ) : null}
          </div>
        );
      })}


      {/* Title block: sheet number, scale, revision. It is uncovered from its top edge rather than
          faded in, so the block is drawn into place while the sheet is still being ruled. */}
      {(() => {
        const p = entrance("title_block");
        if (p <= 0) return null;
        return (
      <div
        data-headline="artwork"
        style={{
          position: "absolute",
          // The title block sits inside the last column's cell, so it never lands on a plate or a
          // label when the rows use the whole sheet.
          left: sheet.left + 50 + (titleColumns - 1) * titleCellW,
          top: sheet.top + sheet.height - 250,
          width: titleCellW - 30,
          border: `1px solid ${t.quiet}`,
          fontFamily: t.fontLatin,
          fontSize: 18,
          color: ink,
          // The block's ink is what moves, so the opacity carries the whole window: a clip that
          // uncovers the block's own bottom padding stops changing pixels before the window ends.
          opacity: p,
        }}
      >
        {[
          ["TITLE", scene.title],
          ["SHEET", "01 of 01"],
          ["SCALE", "1:2"],
          ["REV", "C"],
        ].map(([label, value], index) => (
          <div
            key={`tb-${index}`}
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: 12,
              padding: "10px 12px",
              borderTop: index === 0 ? "none" : `1px solid ${t.quiet}`,
            }}
          >
            <span style={{ color: t.quiet, letterSpacing: "0.1em" }}>{label}</span>
            <span
              style={{
                fontFamily: fontFor("blueprint", value ?? ""),
                textAlign: "right",
                direction: /[\u0600-\u06FF]/.test(value ?? "") ? "rtl" : "ltr",
              }}
            >
              {value}
            </span>
          </div>
        ))}
      </div>
        );
      })()}


      {/* The one sentence of explanation, in the drafting voice. */}
      {(() => {
        const segment = schedule ? activeSegment(schedule, frame) : null;
        if (schedule && !segment) return null;
        const p = progress(frame, segment ? segment.from : 96, 22);
        if (p <= 0) return null;
        const line = firstText(segment?.text, scene.statements[0]);
        const rtl = /[\u0600-\u06FF]/.test(line);
        return (
          <div
            style={{
              position: "absolute",
              left: sheet.left + 40,
              right: 120,
              top: sheet.top + sheet.height + 40,
              opacity: p,
              fontFamily: fontFor("blueprint", line),
              fontSize: 38,
              lineHeight: 1.2,
              color: ink,
              direction: rtl ? "rtl" : "ltr",
              textAlign: rtl ? "right" : "left",
            }}
          >
            <span data-caption-text="statement">{captionRuns(line, proseRuns)}</span>
          </div>
        );
      })()}
    </AbsoluteFill>
  );
}
