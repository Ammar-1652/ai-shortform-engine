/**
 * Isometric Infographic: 30 degree axes, three tones per face derived from one base colour,
 * painter-sorted blocks, ink leaders and labels, a dot lattice ground, and a slow camera travel.
 */

import { AbsoluteFill, useCurrentFrame } from "remotion";

import { activeSegment, scheduleFor } from "./captionSchedule.js";
import { ValueLine } from "./ValueLine.js";
import { proseRuns, progress, type Scene, type SceneNode } from "./scene.js";
import { captionRuns } from "./captionRuns.js";
import { Primitives } from "../vocabulary/Primitives.js";
import { present, shareFraction } from "../vocabulary/objects.js";
import { fontFor, tokens } from "./tokens.js";
import { firstText } from "./text.js";
import { IsoTimelineRefusal, isoTimeGaps, stationPositions } from "./isoTimeline.js";

export type IsometricProps = {
  /** "reading" paints every statement in turn for the time its own text needs. */
  captionSchedule?: "reading";
  scene: Scene;
  /** Screen scale: px per world unit. */
  scale?: number;
  /** Frames the camera takes to travel one step. */
  stepFrames?: number;
};

const COS30 = Math.cos(Math.PI / 6);
const SIN30 = Math.sin(Math.PI / 6);

/** Upstream projection: x runs down-right, y down-left, z up. */
function project(x: number, y: number, z: number, k: number): { x: number; y: number } {
  return { x: (x - y) * COS30 * k, y: ((x + y) * 0.5 - z) * k };
}

function mix(hex: string, target: string, amount: number): string {
  const parse = (value: string) => {
    const h = value.replace("#", "");
    return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
  };
  const [r1, g1, b1] = parse(hex);
  const [r2, g2, b2] = parse(target);
  const channel = (a: number, b: number) => Math.round(a + (b - a) * amount).toString(16).padStart(2, "0");
  return `#${channel(r1 ?? 0, r2 ?? 0)}${channel(g1 ?? 0, g2 ?? 0)}${channel(b1 ?? 0, b2 ?? 0)}`;
}

/** One hue per role, held for the whole film; the subject keeps its hue. */
// A deliberate ramp along the journey: green at the origin, through teal and blue, to amber at the
// cup. Two adjacent stations never share a tone, which is what a single hue per role produced.
const RAMP = ["#3F7F5E", "#3E9E8B", "#3E6EA8", "#7A5FA8", "#C4661F", "#A8452E"];

type Block = {
  x: number;
  y: number;
  size: number;
  height: number;
  hue: string;
  label: string;
  note?: string;
  object?: string;
  quantity?: { metric: string; value: number; unit?: string; value_second?: number | null };
};

/** The largest value among the nodes that share a metric, so a share is drawn against its own scale. */
function metricMaxShared(metric: string, scene: Scene): number {
  let max = 0;
  for (const node of scene.nodes) {
    if (node.quantity && node.quantity.metric === metric) max = Math.max(max, node.quantity.value);
  }
  return max;
}

/** The centre of a projected face, taken from its own corners: a face's midpoint in world coordinates
 * is not the midpoint of the parallelogram it projects to, and setting text at the world midpoint put
 * the station numbers over the top edge, where half of each digit lost its background. */
function faceCentre(points: { x: number; y: number }[]) {
  return {
    x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
    y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
  };
}

/** True when a point sits inside a convex face polygon, at least `margin` px from every edge. */
function insideFace(point: { x: number; y: number }, polygon: { x: number; y: number }[], margin: number): boolean {
  const centre = faceCentre(polygon);
  for (let index = 0; index < polygon.length; index += 1) {
    const a = polygon[index]!;
    const b = polygon[(index + 1) % polygon.length]!;
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const length = Math.hypot(ex, ey) || 1;
    const nx = ey / length;
    const ny = -ex / length;
    const inward = (centre.x - a.x) * nx + (centre.y - a.y) * ny >= 0 ? 1 : -1;
    const distance = ((point.x - a.x) * nx + (point.y - a.y) * ny) * inward;
    if (distance < margin) return false;
  }
  return true;
}

/** The station number, sized to the face it is set in: the largest size at which both digits stay
 * inside the parallelogram with a margin. It returns null when nothing at or above the legible floor
 * fits, which is what a block mid-entrance looks like - its face is a flat sliver until it has
 * risen - so the number appears when its face can hold it rather than shrinking below the floor. */
function indexFit(polygon: { x: number; y: number }[], digits: number, max = 26, margin = 5, floor = 14) {
  const centre = faceCentre(polygon);
  for (let size = max; size >= floor; size -= 1) {
    const halfWidth = (digits * 0.58 * size) / 2;
    const halfHeight = 0.36 * size;
    const corners = [
      { x: centre.x - halfWidth, y: centre.y - halfHeight },
      { x: centre.x + halfWidth, y: centre.y - halfHeight },
      { x: centre.x + halfWidth, y: centre.y + halfHeight },
      { x: centre.x - halfWidth, y: centre.y + halfHeight },
    ];
    if (corners.every((corner) => insideFace(corner, polygon, margin))) return { size, centre };
  }
  return null;
}

/** The line drawing of a node's own object; the block carries it on its top face. */
function drawingFor(object: string | undefined, fraction?: number, count?: number, fraction2?: number) {
  try {
    return present(object ?? "plate", "line", "rest", { fraction, count, fraction2 }).primitives;
  } catch {
    return present("plate", "line").primitives;
  }
}

export function Isometric({ scene, scale = 112, stepFrames = 30, captionSchedule }: IsometricProps) {
  const frame = useCurrentFrame();
  const t = tokens("iso-infographic");

  // Height encodes a quantity, and only when every quantified node measures the same thing. The old
  // rule scaled by node.value with an index fallback, so a node labelled "38 microseconds" stood
  // taller than one labelled "atomic clocks" because of where it sat in the array. Comparing heights
  // across different metrics would assert a comparison the content never made, so those stay equal.
  const quantified = scene.nodes.flatMap((node) => (node.quantity ? [node.quantity] : []));
  const sharedMetric = quantified.length > 0 && new Set(quantified.map((q) => q.metric)).size === 1;
  const metricMax = Math.max(1, ...quantified.map((q) => q.value));
  // The ratio is clamped at zero at the bottom as well as at three at the top. Without the lower
  // clamp a signed value drove the height negative - a value of -987.6 against a metric maximum of 1
  // gave a block height of -1629 world units - and the fit then shrank the whole chain until every
  // projected side face was about a pixel wide, which is a diagram of slivers with no room for its
  // station numbers. A negative quantity is a low block, not an upside-down one; the clamp changes
  // nothing for a scene whose values are all positive.
  const heightFor = (node: SceneNode): number =>
    sharedMetric && node.quantity
      ? 0.5 + Math.max(0, Math.min(3, (node.quantity.value / metricMax) * 3)) * 0.55
      : 0.9;

  // A steeper spine than a single row: the chain descends as it advances, so the picture uses the
  // height of the frame instead of a thin band across its middle.
  // Blocks must not interpenetrate: two stations overlap unless the difference between their steps
  // is at least the block size, so the step across is wider than the step down plus the block.
  const BLOCK = 1.6;
  // The band is tall and narrow, so the chain has to be too: a flat diagonal makes width bind and
  // leaves the frame half empty. The step across still exceeds the step down by more than a block,
  // so the stations stay separated.
  const STEP_X = 6.2;
  const STEP_Y = 4.4;
  // THE SPINE IS TIME, NOT THE ARRAY. Station position used to be `index * STEP_X`, so the chain
  // advanced by editorial order while looking like a measured progression. It now derives from the
  // node's own `time`, and a scene that cannot supply one is refused rather than laid out by index:
  // the refusal that fails a film runs in calculateMetadata (isoTimeline.ts), and this one keeps a
  // still taken through any other path from quietly drawing the old layout.
  // The chain is the scene's declared stations when it declares them, in the order it names, so a
  // comparison or a caveat in the same content set is not dragged onto the time axis.
  const stationNodes = scene.stations
    ? scene.stations.flatMap((id) => {
        const node = scene.nodes.find((candidate) => candidate.id === id);
        return node ? [node] : [];
      })
    : scene.nodes;
  const timelineGaps = isoTimeGaps(scene);
  if (timelineGaps.length > 0) throw new IsoTimelineRefusal(scene.scene_id ?? "iso-infographic", timelineGaps);
  // The axis's scale is the content's declaration, not this drawing's guess: a forgetting curve is
  // logarithmic in time, and a linear axis stacked its first two facts on top of each other.
  const axisScale = scene.axis?.scale ?? "linear";
  const positions = stationPositions(
    stationNodes.map((node) => node.time?.value ?? 0),
    STEP_X,
    STEP_Y,
    axisScale,
  );
  const blocks: Block[] = stationNodes.map((node, index) => ({
    x: positions[index]?.x ?? 0,
    y: positions[index]?.y ?? 0,
    size: BLOCK,
    height: heightFor(node),
    hue: RAMP[index % RAMP.length] ?? "#3F7F5E",
    label: node.label,
    note: node.note,
    object: node.object,
    quantity: node.quantity
      ? {
          metric: node.quantity.metric,
          value: node.quantity.value,
          unit: node.quantity.unit,
          value_second: node.quantity.value_second,
        }
      : undefined,
  }));

  // Painter sort: depth is x + y + z, far blocks first.
  const sorted = [...blocks].sort((a, b) => a.x + a.y + a.height - (b.x + b.y + b.height));
  // The label allowance is the widest label in this scene, measured in the font the text is drawn
  // in, not a constant: a constant either shrinks the whole picture to leave room nothing uses, or
  // lets a label run past the margin. The column sits as close to the chain as the gate allows.
  const LEAD_GAP = 36;
  const labelWidth = (text: string) => {
    if (typeof document === "undefined") return text.length * 34 * 0.62;
    const context = document.createElement("canvas").getContext("2d");
    if (!context) return text.length * 34 * 0.62;
    context.font = `34px ${fontFor("iso-infographic", text)}`;
    return context.measureText(text).width;
  };
  // A fact plate sits on its node's own annotation line, between the block and its label, so the band
  // reserves the plate's width as well as the label's. The gap after the plate is measured from the
  // label's own text: a glyph with no boundary beside running text reads as part of the text.
  const FACT_PLATE = 185;
  const PLATE_GAP = 26;
  const PLATE_ALLOWANCE = FACT_PLATE + PLATE_GAP;
  const LABEL_ALLOWANCE =
    LEAD_GAP + PLATE_ALLOWANCE + Math.max(...blocks.map((block) => labelWidth(block.label))) + 16;
  // A label wraps inside the frame instead of running past it: the type is drawn at 34 px and does
  // not scale with the drawing, so a long label left the frame at the right edge while the blocks
  // shrank to fit (iso-infographic, spacing set: "التذكر ... مقابل 36.7% مع الح" clipped mid-word).
  const FRAME_WIDTH = 1080;
  const FRAME_MARGIN = 84;
  const wrapLabel = (text: string, maxWidth: number): string[] => {
    const width = Math.max(120, maxWidth);
    const words = text.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = "";
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (labelWidth(next) <= width || !line) line = next;
      else {
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
    return lines;
  };

  const centre = { x: 220, y: 800 };
  // Fit the diagram inside the frame. The grid is laid out from a fixed centre, so a five-station
  // journey put the last block's right corner past x 1073 on a 1080-wide frame: measured 1,162
  // pixels within 12 px of the edge, identical in two different content sets. The projected
  // extent is measured here and the whole group is shifted so it sits inside a 48 px margin.
  const extentAt = (k: number) =>
    blocks.reduce(
      (acc, block) => {
        for (const [dx, dy] of [[0, 0], [block.size, 0], [block.size, block.size], [0, block.size]] as const) {
          for (const z of [0, block.height]) {
            const point = project(block.x + dx, block.y + dy, z, k);
            acc.minX = Math.min(acc.minX, point.x);
            acc.maxX = Math.max(acc.maxX, point.x);
            acc.minY = Math.min(acc.minY, point.y);
            acc.maxY = Math.max(acc.maxY, point.y);
          }
        }
        return acc;
      },
      { minX: Number.POSITIVE_INFINITY, maxX: Number.NEGATIVE_INFINITY, minY: Number.POSITIVE_INFINITY, maxY: Number.NEGATIVE_INFINITY },
    );
  // The drawing has a box of its own: the side margins, the title above and the caption's reserved
  // region below. It is fitted to both axes, and then centred in that box, so no leader has to
  // stretch across the picture to reach a label and no block runs into the caption.
  const SAFE = 72;
  const BAND_TOP = 240;
  // The band ends where the caption's words begin, which is lower than the region reserved for it:
  // the drawing was fitted to a box that stopped short and left a strip nobody uses.
  // The band ends where the combined caption's first line begins: the longer caption reaches
  // higher up the frame, and a band tuned to the shorter one left the drawing 27.6 px from the
  // words, under the 72 px standard.
  const BAND_BOTTOM = 1440;
  // The statement's ink draws below its last line box by the descender this face sets: measured on the
  // spacing film, the caption's box foot sits at 1760 and its ink at 1779.2. A column anchored to the
  // region's own foot would spend that much of the region below the foot, so it is anchored this much
  // higher instead. Rounded up from the measurement, not to it: a box that lands on the region's edge
  // is the shape this round exists to remove.
  const CAPTION_INK_OVERSHOOT = 20;
  const bandW = 1080 - 2 * SAFE;
  const bandH = BAND_BOTTOM - BAND_TOP;
  // The composition is the blocks *and* their labels: the labels hang off the right of the chain,
  // so a fit around the blocks alone centres the wrong shape and leaves the picture sitting left.
  const LABEL_BAND = 200;
  const fitFor = (k: number) => {
    const blockExtent = extentAt(k);
    // Labels sit above their block's corner, so the fit has to reserve that height too or the
    // topmost label rides over the headline.
    // A margin at the foot as well as the top: the fit reserved 70 px above for the label band but
    // nothing below, so the last block's face settled 9 px past the band's bottom edge.
    const extent = {
      ...blockExtent,
      maxX: blockExtent.maxX + LABEL_ALLOWANCE,
      minY: blockExtent.minY - 70,
      maxY: blockExtent.maxY + 16,
    };
    const width = extent.maxX - extent.minX;
    const height = extent.maxY - extent.minY;
    return { extent, width, height };
  };
  const natural = fitFor(scale);
  // Scale up until a real edge is touched: the side margins or the band between the title and the
  // caption. The base scale used to be a ceiling, which left the drawing small in a large field.
  // The band is fitted 20 px short of its foot: the margin above is reserved for the label band, and
  // without the same at the bottom the last block's face settled 2 px past the band's edge on the
  // stroke alone.
  const bandFitH = bandH - 20;
  const fittedScale = scale * Math.min((bandW * 0.995) / Math.max(1, natural.width), (bandFitH * 0.995) / Math.max(1, natural.height));
  const fitExtent = fitFor(fittedScale);
  const fitShift = SAFE + Math.max(0, (bandW - fitExtent.width) / 2) - fitExtent.extent.minX - centre.x;
  const fitShiftY = BAND_TOP + Math.max(0, (bandFitH - fitExtent.height) / 2) - fitExtent.extent.minY - centre.y;
  const camera = -Math.min(1, progress(frame, 0, stepFrames * Math.max(1, blocks.length))) * 60;
  // Each label hangs off its own block's right corner at a constant offset, so every leader is the
  // same short length and the label column follows the spine's diagonal instead of standing off it.
  // The blocks are separated now, so the stagger has room: the next station's silhouette sits a
  // clear step higher than the label beside this one.
  // One label band above the tallest block; labels alternate between two baselines inside it.
  const topOfRow = blocks.reduce((lowest, block) => {
    const point = project(block.x + block.size / 2, block.y + block.size / 2, block.height, fittedScale);
    return Math.min(lowest, centre.y + fitShiftY + point.y);
  }, Number.POSITIVE_INFINITY);
  // A taller label ladder above the tallest block: 96 px put the lowest labels on the block
  // faces, and 54 px between levels was tighter than the label's own line box.
  const labelBand = topOfRow - 190;
  // A fact cannot be read on a block face at this size: the two values on a comparison differ by
  // 0.106 of its span, which displaces the dividers 19.6 px on a 185 px frame and 10.6 px on a 100 px
  // block face. So the cube is the station marker and the fact is drawn on the node's own annotation
  // line, at the width the other languages draw that fact at.
  const plates: {
    label: string;
    left: number;
    top: number;
    size: number;
    height: number;
    viewBox: string;
    preserveAspectRatio: string;
    ink: string;
    primitives: ReturnType<typeof drawingFor>;
    opacity: number;
  }[] = [];
  // A fact draws to its own value by the shared grammar, so 0.5 and 0.2 are different lengths on the
  // face: a share or a comparison fills its whole by its own number (a percent is hundredths), a
  // comparison draws its second value in the same frame, a count is counted, and a curve or a bar
  // rises against the largest value that shares its metric. Before this, a comparison in this
  // language filled its first bar to the whole and its second to nothing, because only `fraction`
  // was passed and the second value never reached the vocabulary.
  // THE AXIS SAYS WHAT THE ROW MEASURES. The stations' times share one metric and one unit (the rule
  // refuses anything else), so the axis names that unit once, in the film's language, at its far end.
  // The label names the unit and, when the axis is logarithmic, says so: a viewer handed a compressed
  // picture with no explanation reads distance as time, and on a log axis distance is a ratio.
  const axisUnitBase = stationNodes[0]?.time?.unit_ar ?? stationNodes[0]?.time?.unit ?? "";
  const axisUnit = axisUnitBase && axisScale === "log" ? `${axisUnitBase}، مقياس لوغاريتمي` : axisUnitBase;
  const axisMetric = stationNodes[0]?.time?.metric ?? "";

  const factFor = (block: Block) => {
    const quantity = block.quantity;
    const share = quantity ? Math.min(1, Math.max(0, shareFraction({ value: quantity.value, unit: quantity.unit ?? "" }))) : 1;
    const againstMetric = (value: number, metric: string) =>
      Math.max(0.18, value / Math.max(1e-6, metricMaxShared(metric, scene)));
    return {
      fraction:
        block.object === "share" || block.object === "comparison"
          ? share
          : block.object === "curve" && quantity
            ? Math.max(0.15, againstMetric(quantity.value, quantity.metric))
            : block.object === "bar" && quantity
              ? againstMetric(quantity.value, quantity.metric)
              : 1,
      count: block.object === "tally" && quantity ? quantity.value : undefined,
      fraction2:
        block.object === "comparison" && quantity?.value_second !== undefined && quantity?.value_second !== null
          ? Math.min(1, Math.max(0, shareFraction({ value: quantity.value_second, unit: quantity.unit ?? "" })))
          : undefined,
    };
  };

  return (
    <AbsoluteFill style={{ backgroundColor: t.surfaces[0] }}>
      {/* Dot lattice ground. */}
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        <g fill={t.quiet} opacity={0.35}>
          {Array.from({ length: 22 }, (_, row) =>
            Array.from({ length: 14 }, (_, column) => {
              const point = project(column * 1.1 - 6, row * 1.1 - 4, 0, fittedScale);
              return (
                <circle key={`dot-${row}-${column}`} cx={centre.x + point.x} cy={centre.y + point.y} r={1.8} />
              );
            }),
          )}
        </g>

        {/* THE TIME BASELINE. The chain advances along time, so the ground carries the axis it
            advances along: one rule from before the first station to past the last, a tick at every
            station's own time, and the unit named at the far end. Its placement is the axis's own -
            it sits in front of the block feet, clear of the route and of the labels, which hang off
            the blocks above. Without it the picture was facts in a row with nothing saying what the
            row measured. */}
        {blocks.length >= 2 && axisUnit
          ? (() => {
              const at = (wx: number, wy: number) => {
                const point = project(wx, wy, 0, fittedScale);
                return { x: centre.x + fitShift + point.x, y: centre.y + fitShiftY + point.y + camera };
              };
              // Clear of the block feet: the rule is the axis's, and a rule grazing a foot reads as
              // part of the block.
              // Perpendicular to the spine in the ground plane, so the rule runs beside the chain
              // rather than through it: (+1,-1) is across the chain, (+1,+1) is along it.
              const SIDE = 1.15;
              const first = blocks[0];
              const last = blocks[blocks.length - 1];
              if (!first || !last) return null;
              // Both ends mean something. The rule starts at the AXIS START, marked with its own bar
              // before the first station, and ends exactly at the last station's tick. It is not an
              // origin: a log axis has no zero - time approaching zero goes to minus infinity on the
              // scale, which is why a station at zero is refused - so the bar marks where the drawn
              // extent begins, which is a choice about what to show rather than a zero point.
              // The start is extended ALONG THE SPINE, not by shifting both coordinates by the same
              // amount: the spine is not at 45 degrees, so adding -1.5 to x and y together turns the
              // rule away from the line the ticks sit on, and a station's tick ends up 33 px beside
              // the rule it is supposed to cross.
              const BACK = 0.22;
              const a = at(first.x + first.size / 2 - SIDE - BACK * STEP_X, first.y + first.size / 2 + SIDE - BACK * STEP_Y);
              const b = at(last.x + last.size / 2 - SIDE, last.y + last.size / 2 + SIDE);
              // The rule's own screen direction, and the perpendicular the ticks are drawn on: computed
              // once here so a tick and the rule cannot disagree about which way the axis runs.
              const axisDx = b.x - a.x;
              const axisDy = b.y - a.y;
              const axisLen = Math.max(1, Math.hypot(axisDx, axisDy));
              const nx = -axisDy / axisLen;
              const ny = axisDx / axisLen;
              const draw = progress(frame, 2, 20);
              if (draw <= 0) return null;
              return (
                <g>
                  <line
                    data-axis-rule=""
                    x1={a.x}
                    y1={a.y}
                    x2={a.x + (b.x - a.x) * draw}
                    y2={a.y + (b.y - a.y) * draw}
                    stroke={t.ink}
                    strokeWidth={t.stroke.rule}
                    opacity={0.9}
                  />
                  {/* THE AXIS START, marked by a tick crossing the rule at its first point - the same mark
                      as a station's, because it is the same kind of thing: a place on the axis. It is
                      not an origin: a log axis has no zero, so the bar says where the drawn extent
                      begins, which is a choice about what to show. */}
                  {(() => {
                    const reach = 26;
                    const start = at(first.x + first.size / 2 - SIDE - BACK * STEP_X, first.y + first.size / 2 + SIDE - BACK * STEP_Y);
                    const p1 = { x: start.x - nx * reach, y: start.y - ny * reach };
                    const p2 = { x: start.x + nx * reach, y: start.y + ny * reach };
                    return (
                      <line
                        x1={p1.x}
                        y1={p1.y}
                        x2={p2.x}
                        y2={p2.y}
                        stroke={t.ink}
                        strokeWidth={t.stroke.heavy}
                        opacity={0.9}
                        data-axis-start=""
                      />
                    );
                  })()}
                  {blocks.map((block, index) => {
                    // A TICK CROSSES THE RULE, PERPENDICULAR TO IT. The first version offset both ends along
                    // (+reach,+reach), which is the spine's own direction, so each stroke lay alongside
                    // the axis instead of across it - and at this angle a vertical stroke is 13 degrees
                    // off perpendicular, which is why one station's mark floated in the margin beside
                    // the rule and the other only looked like it crossed. The perpendicular in the ground
                    // plane is (+1,-1), and the tick is centred on the rule's own point for this station.
                    // PERPENDICULAR ON SCREEN, not in the ground plane. A world-space perpendicular is
                    // distorted by the isometric projection - it lands 16 degrees off across this angle -
                    // so the tick is built from the rule's own screen direction instead.
                    const tick = at(block.x + block.size / 2 - SIDE, block.y + block.size / 2 + SIDE);
                    const reach = 22;
                    // (nx, ny) is the rule's normal. Using its components swapped gives the rule's own
                    // direction, which drew every tick along the axis instead of across it - the same
                    // defect as before in a new place, caught by measuring the angle.
                    const p1 = { x: tick.x - nx * reach, y: tick.y - ny * reach };
                    const p2 = { x: tick.x + nx * reach, y: tick.y + ny * reach };
                    return (
                      <line
                        key={`axis-tick-${index}`}
                        x1={p1.x}
                        y1={p1.y}
                        x2={p2.x}
                        y2={p2.y}
                        stroke={t.ink}
                        strokeWidth={t.stroke.rule}
                        opacity={draw >= 1 ? 0.9 : 0.35}
                        data-axis-tick={tick.x.toFixed(1)}
                      />
                    );
                  })}
                  {draw >= 1 ? (
                    (() => {
                      // HORIZONTAL, IN THE OPEN FIELD, WITH A LEADER. Arabic set along a steep diagonal is
                      // the hardest orientation this script has, and this label is the sentence that makes
                      // the axis honest - so it is the last thing on the frame that may be hard to read.
                      // It sits below the rule in the empty field and points at the rule with a short
                      // leader, which is what makes it belong to the axis rather than to the picture.
                      // Below the rule's end, in the field the chain leaves empty: the one wide area this
                      // frame has that no station label, block face or value line already occupies.
                      const anchorOnRule = { x: a.x + axisDx * 0.8, y: a.y + axisDy * 0.8 };
                      // On the frame's own text margin (84 px), not 36 px inside it: at 390 the old x put the
                      // label's first glyph 14 px left of every other column on the page.
                      const label = { x: 84, y: b.y + 150 };
                      return (
                        <g>
                          <line
                            x1={anchorOnRule.x}
                            y1={anchorOnRule.y}
                            x2={label.x + 14}
                            y2={label.y - 14}
                            stroke={t.ink}
                            strokeWidth={2}
                            opacity={0.7}
                          />
                          <text
                            x={label.x}
                            y={label.y}
                            fill={t.ink}
                            fontSize={40}
                            fontFamily={fontFor("iso-infographic", axisUnit)}
                            textAnchor="start"
                            data-axis-unit={axisMetric}
                            data-axis-scale={axisScale}
                          >
                            {axisUnit}
                          </text>
                        </g>
                      );
                    })()
                  ) : null}
                </g>
              );
            })()
          : null}

        {/* The journey: a ground-plane route from station to station, in front of the block bases. */}
        {blocks.slice(0, -1).map((block, index) => {
          const nextBlock = blocks[index + 1];
          if (!nextBlock) return null;
          const draw = progress(frame, 4 + index * 8, 18);
          if (draw <= 0) return null;
          const a = project(block.x + block.size / 2, block.y + block.size + 0.42, 0, fittedScale);
          const b = project(nextBlock.x + nextBlock.size / 2, nextBlock.y + nextBlock.size + 0.42, 0, fittedScale);
          const ax = centre.x + fitShift + a.x;
          const ay = centre.y + fitShiftY + a.y + camera;
          const bx = centre.x + fitShift + b.x;
          const by = centre.y + fitShiftY + b.y + camera;
          const ex = ax + (bx - ax) * draw;
          const ey = ay + (by - ay) * draw;
          const angle = Math.atan2(by - ay, bx - ax);
          return (
            <g key={`route-${index}`}>
              <line x1={ax} y1={ay} x2={ex} y2={ey} stroke={t.ink} strokeWidth={t.stroke.rule} strokeDasharray="10 8" opacity={0.75} />
              {draw >= 1 ? (
                <polygon
                  points={[
                    `${bx},${by}`,
                    `${bx - 18 * Math.cos(angle) - 9 * Math.sin(angle)},${by - 18 * Math.sin(angle) + 9 * Math.cos(angle)}`,
                    `${bx - 18 * Math.cos(angle) + 9 * Math.sin(angle)},${by - 18 * Math.sin(angle) - 9 * Math.cos(angle)}`,
                  ].join(" ")}
                  fill={t.ink}
                  opacity={0.85}
                />
              ) : null}
            </g>
          );
        })}

        {/* Blocks, far to near. */}
        {sorted.map((block, index) => {
          const draw = progress(frame, 6 + index * 8, 18);
          if (draw <= 0) return null;
          const h = block.height * draw;
          const p = (x: number, y: number, z: number) => {
            const point = project(x, y, z, fittedScale);
            return { x: centre.x + fitShift + point.x, y: centre.y + fitShiftY + point.y + camera };
          };
          const top = [
            p(block.x, block.y, h),
            p(block.x + block.size, block.y, h),
            p(block.x + block.size, block.y + block.size, h),
            p(block.x, block.y + block.size, h),
          ];
          const left = [
            p(block.x, block.y + block.size, h),
            p(block.x + block.size, block.y + block.size, h),
            p(block.x + block.size, block.y + block.size, 0),
            p(block.x, block.y + block.size, 0),
          ];
          const right = [
            p(block.x + block.size, block.y, h),
            p(block.x + block.size, block.y + block.size, h),
            p(block.x + block.size, block.y + block.size, 0),
            p(block.x + block.size, block.y, 0),
          ];
          const toPoints = (points: { x: number; y: number }[]) =>
            points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
          const topColour = mix(block.hue, "#FFF6EC", 0.2);
          const leftColour = mix(block.hue, "#231A2C", 0.1);
          const rightColour = mix(block.hue, "#231A2C", 0.24);
          const anchor = p(block.x + block.size / 2, block.y + block.size / 2, h);
          const foot = p(block.x + block.size / 2, block.y + block.size / 2, 0);
          // A block in the front row labels below its foot, otherwise the label lands on the face of
          // the block behind it. Back-row blocks label above the top face.
          // Each label sits beside its own block: to its right when there is room, to its left when
          // there is not, with a short leader of the same length either way. A label no longer
          // travels to a shared band at the top, so no leader crosses a block and no two cross.
          // The corner the label clears is the outermost corner of the block's whole silhouette, not
          // the midpoint of one face: the faces' bounding boxes run a further half block out, and a
          // label set from the face midpoint lands back on the block.
          const rightFace = p(block.x + block.size, block.y, h);
          const labelY = rightFace.y - 14;
          // The plate goes on the side with room: beside the label when the frame leaves the label its
          // 200 px, and on the block's other side when it does not. Either way the reader sees the
          // block, then its fact, then the label that names it.
          const roomOnRight = FRAME_WIDTH - FRAME_MARGIN - (rightFace.x + LEAD_GAP + PLATE_ALLOWANCE);
          const plateOnRight = roomOnRight >= 200;
          const leaderFrom = rightFace.y;
          const leaderTo = labelY - 6;
          const leaderX = rightFace.x;
          const rtl = /[\u0600-\u06FF]/.test(block.label);
          // A comparison needs 185 px of width and only of width: its two bars are 14 px tall, so its
          // box is 185 x 44 with the drawing cropped to the bars instead of padded into a square the
          // fact does not use. Every other fact is square and smaller, so the cube stays the loudest
          // object on the sheet.
          const plateWidth = block.object === "comparison" ? FACT_PLATE : Math.round(FACT_PLATE * 0.6);
          const plateHeight = block.object === "comparison" ? 44 : Math.round(FACT_PLATE * 0.6);
          const plateBox = block.object === "comparison" ? "0 14 100 72" : "0 0 100 100";
          // The label starts one measured gap after its own fact, not after the widest fact in the
          // scene: a constant allowance left the short facts 100 px away from the words that name them.
          const labelX = plateOnRight ? rightFace.x + LEAD_GAP + plateWidth + PLATE_GAP : rightFace.x + LEAD_GAP;
          // On the mirrored side the plate clears the block's whole silhouette, not just its right
          // corner: measured from the leftmost corner the block projects to, or the plate lands on the
          // cube it annotates.
          const silhouetteLeft = Math.min(...top.map((point) => point.x), ...left.map((point) => point.x));
          const plateLeft = plateOnRight
            ? Math.max(FRAME_MARGIN, Math.min(rightFace.x + LEAD_GAP, FRAME_WIDTH - FRAME_MARGIN - plateWidth))
            : Math.max(FRAME_MARGIN, silhouetteLeft - LEAD_GAP - plateWidth);
          const plateTop = labelY - plateHeight / 2 - 4;
          return (
            <g key={`block-${index}`}>
              <polygon data-obstacle={`face-${block.label}`} points={toPoints(left)} fill={leftColour} stroke={t.ink} strokeWidth={t.stroke.hair} opacity={0.98} />
              <polygon data-obstacle={`face-${block.label}`} points={toPoints(right)} fill={rightColour} stroke={t.ink} strokeWidth={t.stroke.hair} opacity={0.98} />
              <polygon data-obstacle={`face-${block.label}`} points={toPoints(top)} fill={topColour} stroke={t.ink} strokeWidth={t.stroke.hair} />
              {/* The station number sits on the block's own visible left face, at that face's own
                  centre and at a size the face can hold: a readable index rather than a smudge at the
                  leader's head, and never a digit cut by the face's edge. */}
              {(() => {
                const digits = String(blocks.indexOf(block) + 1).padStart(2, "0");
                const fitted = indexFit(left, digits.length);
                if (!fitted) {
                  // A block that has not finished rising has a face too flat to hold its number. The
                  // number arrives with the face; a settled block that cannot hold it is a layout
                  // failure, and says so with its own measurements rather than drawing a smaller one.
                  if (draw >= 0.98) {
                    const xs = left.map((point) => point.x);
                    const ys = left.map((point) => point.y);
                    throw new Error(
                      `iso: station ${digits} has no room for its number on a settled block ` +
                        `(face ${(Math.max(...xs) - Math.min(...xs)).toFixed(1)} x ` +
                        `${(Math.max(...ys) - Math.min(...ys)).toFixed(1)} px)`,
                    );
                  }
                  return null;
                }
                return (
                  <text
                    data-obstacle={`index-${block.label}`}
                    x={fitted.centre.x}
                    y={fitted.centre.y + 0.36 * fitted.size}
                    textAnchor="middle"
                    fontFamily={t.fontLatin}
                    fontSize={fitted.size}
                    fontWeight={700}
                    fill="#FFFFFF"
                    opacity={0.92 * draw}
                  >
                    {digits}
                  </text>
                );
              })()}
              <text
                data-obstacle={`label-${block.label}`}
                data-label={`label-${block.label}`}
                x={labelX}
                y={labelY}
                textAnchor={rtl ? "end" : "start"}
                fontFamily={fontFor("iso-infographic", block.label)}
                fontSize={34}
                fill={t.ink}
                direction={rtl ? "rtl" : "ltr"}
              >
                {(() => {
                  const labelSpace = FRAME_WIDTH - FRAME_MARGIN - labelX;
                  if (labelSpace < 200) {
                    throw new Error(
                      `iso: the label column has ${labelSpace.toFixed(0)} px for "${block.label.slice(0, 24)}" ` +
                        `(needs 200) - the plate and the label do not both fit beside this block`,
                    );
                  }
                  const lines = wrapLabel(block.label, labelSpace);
                  return lines.map((line, lineIndex) => (
                    <tspan key={`line-${lineIndex}`} x={labelX} dy={lineIndex === 0 ? 0 : 40}>
                      {line}
                    </tspan>
                  ));
                })()}
              </text>
              {block.object ? (
                <g>
                  {/* The tick sits at the block end of the leader, so the eye reads block, fact, label. */}
                  <line
                    data-obstacle={`leader-${block.label}`}
                    x1={plateOnRight ? rightFace.x : silhouetteLeft}
                    y1={rightFace.y}
                    x2={plateOnRight ? plateLeft : plateLeft + plateWidth}
                    y2={plateTop + plateHeight / 2}
                    stroke={t.quiet}
                    strokeWidth={t.stroke.hair}
                    opacity={draw}
                  />
                  <line
                    data-obstacle={`tick-${block.label}`}
                    x1={plateOnRight ? rightFace.x : silhouetteLeft}
                    y1={rightFace.y - 6}
                    x2={plateOnRight ? rightFace.x : silhouetteLeft}
                    y2={rightFace.y + 6}
                    stroke={t.ink}
                    strokeWidth={t.stroke.rule}
                    opacity={draw}
                  />
                  {plates.push({
                    label: block.label,
                    left: plateLeft,
                    top: plateTop,
                    size: plateWidth,
                    height: plateHeight,
                    viewBox: plateBox,
                    preserveAspectRatio: block.object === "comparison" ? "none" : "xMidYMid meet",
                    ink: mix(block.hue, "#231A2C", 0.78),
                    primitives: drawingFor(block.object, factFor(block).fraction, factFor(block).count, factFor(block).fraction2),
                    opacity: draw,
                  })}
                </g>
              ) : null}
            </g>
          );
        })}
      </svg>

      {/* A fact too fine for a block face is drawn on its own plate, at the width the other
          languages draw that fact at, so it is read at a size the eye can follow. */}
      {plates.map((plate) => (
        <div
          key={`plate-${plate.label}`}
          data-obstacle={`plate-${plate.label}`}
          style={{ position: "absolute", left: plate.left, top: plate.top, width: plate.size, height: plate.height, opacity: plate.opacity }}
        >
          <Primitives
            primitives={plate.primitives}
            left={0}
            top={0}
            size={plate.size}
            height={plate.height}
            viewBox={plate.viewBox}
            preserveAspectRatio={plate.preserveAspectRatio}
            ink={plate.ink}
            strokeWidth={4}
          />
        </div>
      ))}

      {/* Headline: the story line, drawn last. */}
      {(() => {
        const reveal = progress(frame, 20 + blocks.length * 8, 20);
        if (reveal <= 0) return null;
        const line = scene.title;
        const rtl = /[\u0600-\u06FF]/.test(line);
        return (
          <div
            data-obstacle="headline"
            style={{
              position: "absolute",
              left: 84,
              right: 84,
              top: 150,
              opacity: reveal,
              fontFamily: fontFor("iso-infographic", line),
              fontSize: 54,
              lineHeight: 1.16,
              color: t.ink,
              direction: rtl ? "rtl" : "ltr",
              textAlign: rtl ? "right" : "left",
            }}
          >
            {line}
          </div>
        );
      })()}
      {/* The value line and the closing statement at the foot, ink on ground.
          iso's caption region is the only declared slack this language has: the band stops at 1440
          and the caption's ink bottom is 1760, so a one-line caption leaves 267.2 px between the
          drawing and the words and a three-line caption leaves 161.6. The value line goes in that
          slack above the caption, never below it, at the language's body size with the note size for
          its unit, and the caption keeps 40 px of it rather than the 32 px floor, because a pass at
          exactly the floor is the shape this round exists to remove. The column is anchored at the
          foot, so the line sits 40 px above the caption whatever the caption wraps to. */}
      {(() => {
        const headlineNode = scene.headline_quantity
          ? scene.nodes.find((node) => node.id === scene.headline_quantity)
          : undefined;
        const headline = headlineNode?.quantity;
        const schedule = captionSchedule === "reading"
          ? scheduleFor("iso-infographic", scene.statements, scene.nodes.length, stepFrames ?? 19)
          : null;
        const segment = schedule ? activeSegment(schedule, frame) : null;
        if (schedule && !segment) return null;
        const reveal = progress(frame, segment ? segment.from : 30 + blocks.length * 8, 20);
        if (reveal <= 0) return null;
        // The caption carries both sources the scene draws from, so it is the first statement in
        // the content set: one caption that accounts for every node, not one source per stem.
        // Isolated, so bidi cannot reorder a range or orphan its percent sign: the caption is prose
        // and prose is where the numbers of a citation live.
        const line = firstText(segment?.text, scene.statements[0], scene.subtitle);
        if (!line && !headline) return null;
        const rtl = /[\u0600-\u06FF]/.test(line);
        const valueRtl = /[\u0600-\u06FF]/.test(headline?.unit_ar ?? "");
        return (
          <div
            style={{
              position: "absolute",
              left: 84,
              right: 84,
              // Anchored to the foot of the statement region declared for this language (the frame's
              // safe margin, 1920 - 72), not to a hand-set offset above it. At 160 the column sat
              // 68.8 px above that foot, which spent the slack the value line needs: on the spacing
              // film the longest caption pushed the value line's ink 39.9 px past the band's foot into
              // the drawing, and on the shorter captions the same line sat 12.9 px below the foot,
              // under the 20 px floor its placement declares. The value line's floor below the band's
              // foot and above the caption's ink is checked on every frame of the pass, so this anchor
              // is what gives the line the room the declaration already promised it.
              bottom: SAFE + CAPTION_INK_OVERSHOOT,
              display: "flex",
              flexDirection: "column",
              // The gap is between boxes, and the boxes are taller than their ink: at 40 px of box
              // gap the statement's ink sat 20 px under the number's, below the floor. The gap is
              // the separation plus the leading the two line boxes keep inside themselves, so it
              // is set from the measured ink and not from the intent.
              gap: 58,
            }}
          >
            {headline ? (
              <ValueLine
                language="iso-infographic"
                quantity={headline}
                size={t.type.body}
                unitSize={t.type.note}
                align={valueRtl ? "right" : "left"}
                rtl={valueRtl}
              />
            ) : null}
            {line ? (
              <div
                style={{
                  opacity: reveal,
                  fontFamily: fontFor("iso-infographic", line),
                  fontSize: 44,
                  lineHeight: 1.2,
                  color: t.ink,
                  direction: rtl ? "rtl" : "ltr",
                  textAlign: rtl ? "right" : "left",
                }}
              >
                <span data-caption-text="statement">{captionRuns(line, proseRuns)}</span>
              </div>
            ) : null}
          </div>
        );
      })()}
    </AbsoluteFill>
  );
}
