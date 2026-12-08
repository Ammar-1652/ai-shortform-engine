/**
 * Isometric Infographic: 30 degree axes, three tones per face derived from one base colour,
 * painter-sorted blocks, ink leaders and labels, a dot lattice ground, and a slow camera travel.
 */

import { AbsoluteFill, useCurrentFrame } from "remotion";

import { activeSegment, scheduleFor } from "./captionSchedule.js";
import { progress, type Scene, type SceneNode } from "./scene.js";
import { Primitives } from "../vocabulary/Primitives.js";
import { present, shareFraction } from "../vocabulary/objects.js";
import { fontFor, tokens } from "./tokens.js";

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
  quantity?: { metric: string; value: number; unit?: string; value_second?: number };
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
  const heightFor = (node: SceneNode): number =>
    sharedMetric && node.quantity ? 0.5 + Math.min(3, (node.quantity.value / metricMax) * 3) * 0.55 : 0.9;

  // A steeper spine than a single row: the chain descends as it advances, so the picture uses the
  // height of the frame instead of a thin band across its middle.
  // Blocks must not interpenetrate: two stations overlap unless the difference between their steps
  // is at least the block size, so the step across is wider than the step down plus the block.
  const BLOCK = 1.6;
  // The band is tall and narrow, so the chain has to be too: a flat diagonal makes width bind and
  // leaves the frame half empty. The step across still exceeds the step down by more than a block,
  // so the stations stay separated.
  const STEP_X = 4.0;
  const STEP_Y = 2.2;
  const blocks: Block[] = scene.nodes.map((node, index) => ({
    x: index * STEP_X,
    y: index * STEP_Y,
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
  const LABEL_ALLOWANCE = LEAD_GAP + Math.max(...blocks.map((block) => labelWidth(block.label))) + 16;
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
  const bandW = 1080 - 2 * SAFE;
  const bandH = BAND_BOTTOM - BAND_TOP;
  // The composition is the blocks *and* their labels: the labels hang off the right of the chain,
  // so a fit around the blocks alone centres the wrong shape and leaves the picture sitting left.
  const LABEL_BAND = 200;
  const fitFor = (k: number) => {
    const blockExtent = extentAt(k);
    // Labels sit above their block's corner, so the fit has to reserve that height too or the
    // topmost label rides over the headline.
    const extent = { ...blockExtent, maxX: blockExtent.maxX + LABEL_ALLOWANCE, minY: blockExtent.minY - 70 };
    const width = extent.maxX - extent.minX;
    const height = extent.maxY - extent.minY;
    return { extent, width, height };
  };
  const natural = fitFor(scale);
  // Scale up until a real edge is touched: the side margins or the band between the title and the
  // caption. The base scale used to be a ceiling, which left the drawing small in a large field.
  const fittedScale = scale * Math.min((bandW * 0.995) / Math.max(1, natural.width), (bandH * 0.995) / Math.max(1, natural.height));
  const fitExtent = fitFor(fittedScale);
  const fitShift = SAFE + Math.max(0, (bandW - fitExtent.width) / 2) - fitExtent.extent.minX - centre.x;
  const fitShiftY = BAND_TOP + Math.max(0, (bandH - fitExtent.height) / 2) - fitExtent.extent.minY - centre.y;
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
  // A fact that cannot be read on a block face is drawn on a plate of its own instead. The measured
  // reason: the two values on a comparison differ by 0.106 of its span, which displaces the dividers
  // 19.6 px on a 185 px frame and 10.6 px on a 100 px block face, so the comparison is not readable
  // at the size a face can offer here. The plate is 185 px, the frame the other languages use.
  const FACT_PLATE = 185;
  const plates: {
    label: string;
    left: number;
    top: number;
    size: number;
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
          const labelX = rightFace.x + LEAD_GAP;
          const leaderFrom = rightFace.y;
          const leaderTo = labelY - 6;
          const leaderX = rightFace.x;
          const rtl = /[\u0600-\u06FF]/.test(block.label);
          // A comparison is not readable on a face this size, so it gets a plate of its own at the
          // 185 px the other languages draw it at: in the free space under its own block, with a
          // short leader from the block's foot, so no line crosses another block.
          const plateLeft = Math.max(
            FRAME_MARGIN,
            Math.min(foot.x - FACT_PLATE - 48, FRAME_WIDTH - FRAME_MARGIN - FACT_PLATE),
          );
          const plateTop = Math.min(foot.y + 40, BAND_BOTTOM - FACT_PLATE - 16);
          return (
            <g key={`block-${index}`}>
              <polygon data-obstacle={`face-${block.label}`} points={toPoints(left)} fill={leftColour} stroke={t.ink} strokeWidth={t.stroke.hair} opacity={0.98} />
              <polygon data-obstacle={`face-${block.label}`} points={toPoints(right)} fill={rightColour} stroke={t.ink} strokeWidth={t.stroke.hair} opacity={0.98} />
              <polygon data-obstacle={`face-${block.label}`} points={toPoints(top)} fill={topColour} stroke={t.ink} strokeWidth={t.stroke.hair} />
              {/* Leader and label sit above the block, in ink. */}
              <line
                data-obstacle={`leader-${block.label}`}
                x1={leaderX}
                y1={leaderFrom}
                x2={labelX - 10}
                y2={leaderTo}
                stroke={t.ink}
                strokeWidth={t.stroke.rule}
              />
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
                  const lines = wrapLabel(block.label, rtl ? labelX - FRAME_MARGIN : FRAME_WIDTH - FRAME_MARGIN - labelX);
                  return lines.map((line, lineIndex) => (
                    <tspan key={`line-${lineIndex}`} x={labelX} dy={lineIndex === 0 ? 0 : 40}>
                      {line}
                    </tspan>
                  ));
                })()}
              </text>
              {block.object === "comparison" ? (
                <g>
                  <line
                    data-obstacle={`plate-leader-${block.label}`}
                    x1={foot.x}
                    y1={foot.y}
                    x2={plateLeft + FACT_PLATE}
                    y2={plateTop + 24}
                    stroke={t.ink}
                    strokeWidth={t.stroke.rule}
                    opacity={draw}
                  />
                  {plates.push({
                    label: block.label,
                    left: plateLeft,
                    top: plateTop,
                    size: FACT_PLATE,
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
          style={{ position: "absolute", left: plate.left, top: plate.top, width: plate.size, height: plate.size, opacity: plate.opacity }}
        >
          <svg width={plate.size} height={plate.size} style={{ position: "absolute", left: 0, top: 0 }}>
            <rect
              x={0.5}
              y={0.5}
              width={plate.size - 1}
              height={plate.size - 1}
              rx={10}
              fill="#FFFFFF"
              stroke={t.ink}
              strokeWidth={t.stroke.hair}
            />
          </svg>
          <Primitives
            primitives={plate.primitives}
            left={0}
            top={0}
            size={plate.size}
            ink={plate.ink}
            strokeWidth={4}
          />
        </div>
      ))}

      {/* Each block carries the object it stands for, lying on its top face in the same 30 degree
          plane, so the block itself says what it is and the number is only a caption. */}
      {sorted.map((block, index) => {
        const draw = progress(frame, 6 + index * 8, 18);
        if (draw < 0.98) return null;
        const point = project(block.x + block.size / 2, block.y + block.size / 2, block.height, fittedScale);
        const cx = centre.x + fitShift + point.x;
        const cy = centre.y + fitShiftY + point.y + camera;
        const side = block.size * fittedScale * 0.92;
        // A comparison is not readable at the size a block face offers here, so it is drawn on its
        // own plate under the label instead of on the face.
        if (block.object === "comparison") return null;
        const fact = factFor(block);
        return (
          <div
            key={`glyph-${index}`}
            data-obstacle={`glyph-${block.label}`}
            style={{
              position: "absolute",
              left: cx - side / 2,
              top: cy - side / 2,
              width: side,
              height: side,
              transform: "matrix(0.866, 0.5, -0.866, 0.5, 0, 0)",
              opacity: draw,
            }}
          >
            <Primitives
              primitives={drawingFor(block.object, fact.fraction, fact.count, fact.fraction2)}
              left={0}
              top={0}
              size={side}
              ink={mix(block.hue, "#231A2C", 0.78)}
              strokeWidth={4}
            />
          </div>
        );
      })}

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
      {/* Closing statement at the foot, ink on ground. */}
      {(() => {
        const schedule = captionSchedule === "reading"
          ? scheduleFor("iso-infographic", scene.statements, scene.nodes.length, stepFrames ?? 19)
          : null;
        const segment = schedule ? activeSegment(schedule, frame) : null;
        if (schedule && !segment) return null;
        const reveal = progress(frame, segment ? segment.from : 30 + blocks.length * 8, 20);
        if (reveal <= 0) return null;
        // The caption carries both sources the scene draws from, so it is the first statement in
        // the content set: one caption that accounts for every node, not one source per stem.
        const line = segment ? segment.text : scene.statements[0] ?? scene.subtitle ?? "";
        if (!line) return null;
        const rtl = /[\u0600-\u06FF]/.test(line);
        return (
          <div
            style={{
              position: "absolute",
              left: 84,
              right: 84,
              // Below the plot: at 470 the closing caption drew over the block faces in the
              // later frames. 160 puts it under the diagram's measured bottom with clearance.
              bottom: 160,
              opacity: reveal,
              fontFamily: fontFor("iso-infographic", line),
              fontSize: 44,
              lineHeight: 1.2,
              color: t.ink,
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
