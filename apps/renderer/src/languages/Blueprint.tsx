/**
 * Blueprint: pale ruled drawing on a dark ground, dimension lines with arrowheads, a title block,
 * and strokes that draw on along their length in drafting order.
 */

import { AbsoluteFill, useCurrentFrame } from "remotion";

import { activeSegment, scheduleFor } from "./captionSchedule.js";
import { progress, type Scene, type SceneQuantity } from "./scene.js";
import { fontFor, tokens } from "./tokens.js";
import { Primitives } from "../vocabulary/Primitives.js";
import { present } from "../vocabulary/objects.js";

export type BlueprintProps = {
  /** "reading" paints every statement in turn for the time its own text needs. */
  captionSchedule?: "reading";
  scene: Scene;
  stepFrames?: number;
};

// The label's drawn height under a plate, ink measured on the settled frame. Module scope because the
// row derivation and the dimension callout both need it, and a second copy would drift.
// The label band is an output of the text, not a constant: the source's own wording wraps to three
// lines at the three-column width, and a two-line reserve let the third line run into the callout
// and the relation runs (2286 label collisions, heat-pump blueprint, rep247). Three lines of 34 plus
// the 12 px gap under the plate.
const PLATE_LABEL_INK = 124;
/** The row reserves the dimension callout as well as the label: svg 14 + 24 clearance + the text.
 *  The text is an output of the column width, not a constant: at the three-column width the longest
 *  callout in the heat-pump and GPS scenes wraps to three lines of 34, and the measured callout in
 *  rep236/rep237 (frame 89) is 119 px tall, which ran 45 px past a block that reserved two lines.
 *  So the block reserves three lines: 14 + 24 + 102 = 140. Module scope because the relation router
 *  has to clear the same block. */
const CALLOUT_BLOCK = 140;

type Placement = { id: string; label: string; note?: string; object?: string; x: number; y: number; w: number; h: number; quantity?: SceneQuantity };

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
  const LABEL_INK = PLATE_LABEL_INK;
  const ROW_GAP = Math.round((BAND.bottom - BAND.top) * 0.1);
  const ROW_BLOCK = (BAND.bottom - BAND.top - ROW_GAP * (rows - 1)) / rows;
  // The dimension callout is part of the row, not an afterthought hung below it: at 74 px under the
  // plate the callout ran 56 px past the band's bottom into the caption zone (rep222), because the
  // row block was derived as plate plus label and nothing else. The row now reserves the callout too,
  // so the plate is what remains after the label and the callout.
  const PLATE_H = ROW_BLOCK - LABEL_INK - CALLOUT_BLOCK;
  const cellH = rows > 1 ? ROW_BLOCK + ROW_GAP : 0;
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
      y: sheet.top + 72 + row * cellH,
      w: cellW - 30,
      h: PLATE_H,
      quantity: node.quantity,
    };
  });
}

/** The line drawing of a plate's own object, falling back to the generic plate if the vocabulary
 *  has no rest state for it, so a missing state never breaks a render. */
function drawingFor(object: string | undefined, fraction?: number) {
  try {
    return present(object ?? "plate", "line", "rest", { fraction }).primitives;
  } catch {
    return present("plate", "line").primitives;
  }
}

export function Blueprint({ scene, stepFrames = 24, captionSchedule }: BlueprintProps) {
  const frame = useCurrentFrame();
  const t = tokens("blueprint");
  const ink = t.ink;
  // 1450 not 1500: the caption below the sheet needs the band the stress fixture occupies, and
  // the drawing gives up the height rather than the caption giving up its type size.
  const sheet = { left: 84, top: 120, width: 912, height: 1330 };

  const drawn = (index: number) => progress(frame, 6 + index * 8, 20);
  const placements = place(scene, sheet);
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
      {/* Sheet and drafting grid. */}
      <div
        style={{
          position: "absolute",
          left: sheet.left,
          top: sheet.top,
          width: sheet.width,
          height: sheet.height,
          backgroundColor: t.surfaces[1],
          border: `1px solid ${t.quiet}`,
        }}
      />
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        <defs>
          <pattern id="hatch" width="12" height="12" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
            <line x1="0" y1="0" x2="0" y2="12" stroke={t.signal} strokeWidth={2} />
          </pattern>
        </defs>
        <g stroke={t.quiet} strokeWidth={1} opacity={0.28}>
          {Array.from({ length: 24 }, (_, index) => (
            <line key={`gv-${index}`} x1={sheet.left + index * 40} y1={sheet.top} x2={sheet.left + index * 40} y2={sheet.top + sheet.height} />
          ))}
          {Array.from({ length: 38 }, (_, index) => (
            <line key={`gh-${index}`} x1={sheet.left} y1={sheet.top + index * 40} x2={sheet.left + sheet.width} y2={sheet.top + index * 40} />
          ))}
        </g>

        {/* Nodes, each plate drawn on its own stroke. */}
        <g fill="none" stroke={ink} strokeWidth={t.stroke.rule} strokeLinecap="round">
          {placements.map((item, index) => {
            const p = drawn(index);
            if (p <= 0) return null;
            const dash = 4000;
            const style = { strokeDasharray: dash, strokeDashoffset: dash * (1 - p) };
            const c = 14;
            const path = `M ${item.x + c} ${item.y} H ${item.x + item.w - c} L ${item.x + item.w} ${item.y + c} V ${item.y + item.h - c} L ${item.x + item.w - c} ${item.y + item.h} H ${item.x + c} L ${item.x} ${item.y + item.h - c} V ${item.y + c} Z`;
            return (
              <g key={`node-${item.id}`}>
                <path data-obstacle={`plate-${item.id}`} d={path} style={style} />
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
            const p = progress(frame, 40 + index * 6, 18);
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
            const idealCross = fromPlate.y + fromPlate.h + PLATE_LABEL_INK + CALLOUT_BLOCK + 20;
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
        const p = drawn(index);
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
              primitives={drawingFor(item.object, scale)}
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

      {/* A dimension only where the content has a measurement. The bar is scaled against nodes that
          share its metric and the callout states the value with its unit; no millimetres are invented
          for a subject that has no physical size. Numbers are isolated so Arabic text and a Latin
          range do not reorder each other. */}
      {placements.map((item, index) => {
        if (!item.quantity) return null;
        const p = progress(frame, 70 + index * 6, 20);
        if (p <= 0) return null;
        const max = metrics.get(item.quantity.metric) ?? item.quantity.value;
        const width = 60 + (item.quantity.value / Math.max(1, max)) * (item.w - 120);
        // The annotation speaks the film's language and prints the range the label prints: both come
        // from this one quantity, so the two cannot disagree on the frame that shows them together.
        // In an RTL annotation only the number is isolated, the way every Arabic statement in this
        // project isolates its numerals: the words keep their right-to-left order and the number is
        // an LTR island at the start of the line. Isolating the whole string put the number last.
        const unitText = item.quantity.unit_ar ?? item.quantity.unit;
        const numberText = item.quantity.value_max !== undefined && item.quantity.value_max !== null
          ? `${item.quantity.value}-${item.quantity.value_max}`
          : `${item.quantity.value}`;
        const rtl = /[\u0600-\u06FF]/.test(unitText);
        return (
          <div key={`dim-${item.id}`} data-dimension={item.id} data-label={`dimension-${item.id}`} data-label-owner={`dimension-${item.id}`} style={{ position: "absolute", left: item.x + 20, top: item.y + item.h + PLATE_LABEL_INK + 2, width: item.w - 40, opacity: p }}>
            <svg width={item.w - 40} height={14} style={{ display: "block" }}>
              {/* Witness lines drop from the plate edge; the dimension line runs between them with
                  arrowheads at both ends. */}
              <line x1={0} y1={0} x2={0} y2={10} stroke={t.signal} strokeWidth={t.stroke.hair} opacity={0.7} />
              <line x1={0} y1={7} x2={width * p} y2={7} stroke={t.signal} strokeWidth={t.stroke.hair} />
              {p >= 1 ? (
                <>
                  <polygon points={`0,7 10,3 10,11`} fill={t.signal} />
                  <polygon points={`${width},7 ${width - 10},3 ${width - 10},11`} fill={t.signal} />
                  <line x1={width} y1={0} x2={width} y2={10} stroke={t.signal} strokeWidth={t.stroke.hair} opacity={0.7} />
                </>
              ) : null}
            </svg>
            <div
              style={{
                // The callout clears its own dimension line by the same margin every other subject
                // uses, not by whatever was left under the arrowheads: at 6 px the line and the
                // arrowheads sat on the words in the bottom row (parent, 8 December).
                marginTop: 24,
                fontFamily: fontFor("blueprint", unitText),
                fontSize: 20,
                lineHeight: 1.25,
                color: t.signal,
                direction: rtl ? "rtl" : "ltr",
                unicodeBidi: "plaintext",
                textAlign: rtl ? "right" : "left",
                whiteSpace: "normal",
                overflowWrap: "break-word",
                wordBreak: "break-word",
              }}
            >
              {rtl
                ? `\u2066${numberText}\u2069 ${unitText}`
                : `\u2066${numberText} ${unitText}\u2069`}
            </div>
          </div>
        );
      })}

      {/* Leaders: a drafting tick from each plate's lower edge to the label that names it, so the
          label is attached to its element the way a technical drawing attaches a callout. */}
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        <g stroke={t.signal} fill={t.signal} strokeWidth={t.stroke.hair}>
          {placements.map((item, index) => {
            const p = progress(frame, 16 + index * 6, 14);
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
        const p = progress(frame, 10 + index * 8, 16);
        if (p <= 0) return null;
        const rtl = /[\u0600-\u06FF]/.test(item.label);
        return (
          <div
            key={`label-${item.id}`}
            data-obstacle={`label-${item.id}`}
            data-label={`label-${item.id}`}
            // The label's own plate and its own callout tick are not collisions: they are the
            // annotation the label belongs to, declared rather than inferred.
            data-label-owner={`plate-${item.id},leader-${item.id}`}
            style={{
              position: "absolute",
              // Inset labels were tried and reverted: at 64 px a side the Arabic labels broke words
              // across lines ("ميكروثاني / ة يوميا"), which is worse than the collision. The label
              // box stays the plate's width and the relation has to be routed, not the words
              // squeezed.
              left: item.x,
              top: item.y + item.h + 12,
              width: item.w,
              // The label is right-aligned in an RTL sheet, so its ink sits at the box's right edge
              // and reaches towards the gutter a relation runs down. The padding holds the ink back
              // from the edge without narrowing the box and breaking words.
              paddingLeft: 20,
              paddingRight: 20,
              display: "flex",
              alignItems: "flex-start",
              justifyContent: rtl ? "flex-end" : "flex-start",
              fontFamily: fontFor("blueprint", item.label),
              // The label wraps inside the plate rather than spilling past its edge: 26 px holds a
              // three-word Arabic phrase on two lines in a 170 px plate.
              fontSize: 26,
              lineHeight: 1.3,
              wordBreak: "break-word",
              color: ink,
              opacity: p,
              direction: rtl ? "rtl" : "ltr",
              unicodeBidi: "plaintext",
              textAlign: rtl ? "right" : "left",
            }}
          >
            {item.label}
          </div>
        );
      })}


      {/* Title block: sheet number, scale, revision. */}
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


      {/* The one sentence of explanation, in the drafting voice. */}
      {(() => {
        const schedule = captionSchedule === "reading"
          ? scheduleFor("blueprint", scene.statements, scene.nodes.length, stepFrames ?? 19)
          : null;
        const segment = schedule ? activeSegment(schedule, frame) : null;
        if (schedule && !segment) return null;
        const p = progress(frame, segment ? segment.from : 96, 22);
        if (p <= 0) return null;
        const line = segment ? segment.text : scene.statements[0] ?? "";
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
            <span data-caption-text="statement">{line}</span>
          </div>
        );
      })()}
    </AbsoluteFill>
  );
}
