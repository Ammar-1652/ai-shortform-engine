/**
 * Isometric Infographic: 30 degree axes, three tones per face derived from one base colour,
 * painter-sorted blocks, ink leaders and labels, a dot lattice ground, and a slow camera travel.
 */

import { AbsoluteFill, useCurrentFrame } from "remotion";

import { progress, type Scene, type SceneNode } from "./scene.js";
import { Primitives } from "../vocabulary/Primitives.js";
import { present } from "../vocabulary/objects.js";
import { fontFor, tokens } from "./tokens.js";

export type IsometricProps = {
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
  quantity?: { metric: string; value: number };
};

/** The largest value among the nodes that share a metric, so a share is drawn against its own scale. */
function metricMaxShared(metric: string, scene: Scene): number {
  let max = 0;
  for (const node of scene.nodes) {
    if (node.quantity && node.quantity.metric === metric) max = Math.max(max, node.quantity.value);
  }
  return max;
}

/** The line drawing of a node's own object; the block carries it on its top face. */
function drawingFor(object: string | undefined, fraction?: number) {
  try {
    return present(object ?? "plate", "line", "rest", { fraction }).primitives;
  } catch {
    return present("plate", "line").primitives;
  }
}

export function Isometric({ scene, scale = 112, stepFrames = 30 }: IsometricProps) {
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
  const STEP_X = 2.0;
  const STEP_Y = 1.15;
  const blocks: Block[] = scene.nodes.map((node, index) => ({
    x: index * STEP_X,
    y: index * STEP_Y,
    size: 1.6,
    height: heightFor(node),
    hue: RAMP[index % RAMP.length] ?? "#3F7F5E",
    label: node.label,
    note: node.note,
    object: node.object,
    quantity: node.quantity ? { metric: node.quantity.metric, value: node.quantity.value } : undefined,
  }));

  // Painter sort: depth is x + y + z, far blocks first.
  const sorted = [...blocks].sort((a, b) => a.x + a.y + a.height - (b.x + b.y + b.height));

  const centre = { x: 220, y: 800 };
  // Fit the diagram inside the frame. The grid is laid out from a fixed centre, so a five-station
  // journey put the last block's right corner past x 1073 on a 1080-wide frame: measured 1,162
  // pixels within 12 px of the edge, identical in two different content sets. The projected
  // extent is measured here and the whole group is shifted so it sits inside a 48 px margin.
  const extentAt = (k: number) =>
    blocks.reduce(
      (acc, block) => {
        for (const [dx, dy] of [[0, 0], [block.size, 0], [block.size, block.size], [0, block.size]] as const) {
          const point = project(block.x + dx, block.y + dy, block.height, k);
          acc.min = Math.min(acc.min, point.x);
          acc.max = Math.max(acc.max, point.x);
        }
        return acc;
      },
      { min: Number.POSITIVE_INFINITY, max: Number.NEGATIVE_INFINITY },
    );
  // Fit the whole chain inside a 72 px margin at 1080 wide. The extent grows with the scale, so the
  // scale itself is reduced when the chain is wider than the band it has to live in; without this the
  // last station ran off the right edge and read as a crop rather than the end of a sequence.
  const SAFE = 72;
  const band = 1080 - 2 * SAFE;
  const natural = extentAt(scale);
  const fittedScale = Math.min(scale, (scale * band) / Math.max(1, natural.max - natural.min));
  const fitExtent = extentAt(fittedScale);
  const fitWidth = fitExtent.max - fitExtent.min;
  const fitShift = SAFE + Math.max(0, (band - fitWidth) / 2) - fitExtent.min - centre.x;
  const camera = -Math.min(1, progress(frame, 0, stepFrames * Math.max(1, blocks.length))) * 60;
  // One label band above the tallest block; labels alternate between two baselines inside it.
  const topOfRow = blocks.reduce((lowest, block) => {
    const point = project(block.x + block.size / 2, block.y + block.size / 2, block.height, fittedScale);
    return Math.min(lowest, centre.y + point.y);
  }, Number.POSITIVE_INFINITY);
  // A taller label ladder above the tallest block: 96 px put the lowest labels on the block
  // faces, and 54 px between levels was tighter than the label's own line box.
  const labelBand = topOfRow - 190;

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
          const ay = centre.y + a.y + camera;
          const bx = centre.x + fitShift + b.x;
          const by = centre.y + b.y + camera;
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
            return { x: centre.x + fitShift + point.x, y: centre.y + point.y + camera };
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
          const labelBelow = false;
          // Three baselines, not two: with five stations the alternating pair put neighbours'
          // labels on the same line and they collided. Three levels separate every neighbour.
          const labelY = labelBand - (index % 3) * 70;
          // The leader leaves from the back edge of the top face, so it does not cross the object
          // drawing that now sits on that face.
          const leaderAnchor = p(block.x + block.size / 2, block.y, h);
          const leaderFrom = leaderAnchor.y;
          const leaderTo = labelY + 16;
          const rtl = /[\u0600-\u06FF]/.test(block.label);
          // A centred label on a block near the frame edge runs past the picture: the first
          // render put a final Arabic letter at x 1074-1079 on a 1080-wide frame. The label is
          // clamped into the safe band using a width estimate, and the leader line follows it so
          // the label still points at its block. The estimate is checked against measured pixels
          // after the render rather than trusted.
          const estimatedHalfWidth = Math.min(240, (block.label.length * 34 * 0.52) / 2);
          const labelX = Math.min(Math.max(anchor.x, 48 + estimatedHalfWidth), 1080 - 48 - estimatedHalfWidth);
          return (
            <g key={`block-${index}`}>
              <polygon points={toPoints(left)} fill={leftColour} stroke={t.ink} strokeWidth={t.stroke.hair} opacity={0.98} />
              <polygon points={toPoints(right)} fill={rightColour} stroke={t.ink} strokeWidth={t.stroke.hair} opacity={0.98} />
              <polygon points={toPoints(top)} fill={topColour} stroke={t.ink} strokeWidth={t.stroke.hair} />
              {/* Leader and label sit above the block, in ink. */}
              <line
                x1={leaderAnchor.x}
                y1={leaderFrom}
                x2={labelX}
                y2={leaderTo}
                stroke={t.ink}
                strokeWidth={t.stroke.rule}
              />
              {/* The station number sits on the block's own left face, in the spine's order, clear of
                  the leader: a readable index rather than a smudge at the leader's head. */}
              <text
                x={p(block.x, block.y + block.size / 2, h / 2).x}
                y={p(block.x, block.y + block.size / 2, h / 2).y + 9}
                textAnchor="middle"
                fontFamily={t.fontLatin}
                fontSize={26}
                fontWeight={700}
                fill="#FFFFFF"
                opacity={0.92 * draw}
              >
                {String(blocks.indexOf(block) + 1).padStart(2, "0")}
              </text>
              <text
                x={labelX}
                y={labelY}
                textAnchor="middle"
                fontFamily={fontFor("iso-infographic", block.label)}
                fontSize={34}
                fill={t.ink}
                direction={rtl ? "rtl" : "ltr"}
              >
                {block.label}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Each block carries the object it stands for, lying on its top face in the same 30 degree
          plane, so the block itself says what it is and the number is only a caption. */}
      {sorted.map((block, index) => {
        const draw = progress(frame, 6 + index * 8, 18);
        if (draw < 0.98) return null;
        const point = project(block.x + block.size / 2, block.y + block.size / 2, block.height, fittedScale);
        const cx = centre.x + fitShift + point.x;
        const cy = centre.y + point.y + camera;
        const side = block.size * fittedScale * 0.92;
        // A share draws to its own value, so 0.5 and 0.2 are different lengths on the face.
        const valueScale =
          block.object === "bar" && block.quantity
            ? Math.max(0.18, block.quantity.value / Math.max(1e-6, metricMaxShared(block.quantity.metric, scene)))
            : 1;
        return (
          <div
            key={`glyph-${index}`}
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
              primitives={drawingFor(block.object, valueScale)}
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
        const reveal = progress(frame, 30 + blocks.length * 8, 20);
        if (reveal <= 0) return null;
        const line = scene.statements[1] ?? scene.subtitle ?? "";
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
