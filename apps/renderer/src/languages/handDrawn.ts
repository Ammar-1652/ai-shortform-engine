/**
 * Hand-drawn stroke geometry, deterministic by seed.
 *
 * The upstream whiteboard grammar asks for low-frequency hand wobble along the normal, a finer
 * tremor, and overshoot past closure on circles. All of it is derived from the stroke's seed, so
 * the same frame renders the same wobble on every run.
 */

export type Point = { x: number; y: number };

/** Deterministic pseudo-random in [0,1) from an integer seed (xorshift32). */
export function seeded(seed: number): () => number {
  let state = seed >>> 0 || 0x9e3779b9;
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 0xffffffff;
  };
}

function wobble(points: Point[], seed: number, amplitude: number): Point[] {
  const random = seeded(seed);
  const phase = random() * Math.PI * 2;
  const phase2 = random() * Math.PI * 2;
  return points.map((point, index) => {
    const t = index / Math.max(1, points.length - 1);
    const low = Math.sin(t * Math.PI * 1.7 + phase) * amplitude;
    const fine = Math.sin(t * Math.PI * 11 + phase2) * amplitude * 0.35;
    return { x: point.x, y: point.y + low + fine };
  });
}

function toPath(points: Point[]): string {
  if (points.length === 0) return "";
  return points
    .map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
    .join(" ");
}

/** A hand-drawn straight stroke with slight overshoot at both ends. */
export function strokeLine(from: Point, to: Point, seed: number, amplitude = 3): string {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const overshoot = Math.min(14, length * 0.04);
  const dx = (to.x - from.x) / (length || 1);
  const dy = (to.y - from.y) / (length || 1);
  const samples = Math.max(6, Math.round(length / 22));
  const points: Point[] = [];
  for (let index = 0; index <= samples; index += 1) {
    const t = index / samples;
    points.push({
      x: from.x + (to.x - from.x) * t - dx * overshoot * (index === 0 ? 1 : 0) + dx * overshoot * (index === samples ? 1 : 0),
      y: from.y + (to.y - from.y) * t - dy * overshoot * (index === 0 ? 1 : 0) + dy * overshoot * (index === samples ? 1 : 0),
    });
  }
  return toPath(wobble(points, seed, amplitude));
}

/** A hand-drawn rectangle as four strokes, with corner overshoot. */
export function strokeRect(
  x: number,
  y: number,
  width: number,
  height: number,
  seed: number,
  amplitude = 3,
): string {
  const corners: Point[] = [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + height },
    { x, y: y + height },
    { x: x + 6, y: y - 2 },
  ];
  const paths: string[] = [];
  for (let index = 0; index < corners.length - 1; index += 1) {
    const a = corners[index];
    const b = corners[index + 1];
    if (!a || !b) continue;
    paths.push(strokeLine(a, b, seed + index * 977, amplitude));
  }
  return paths.join(" ");
}

/** A circle drawn as an open curve that overlaps past its start, as a marker would. */
export function strokeCircle(cx: number, cy: number, radius: number, seed: number, amplitude = 3): string {
  const random = seeded(seed);
  const start = random() * Math.PI * 2;
  const sweep = Math.PI * 2 * 1.08;
  const samples = Math.max(24, Math.round(radius / 4));
  const points: Point[] = [];
  for (let index = 0; index <= samples; index += 1) {
    const t = index / samples;
    const angle = start + sweep * t;
    const r = radius * (1 + Math.sin(t * Math.PI * 2.3 + start) * 0.012);
    points.push({ x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r });
  }
  return toPath(wobble(points, seed, amplitude));
}

/** Dash values that draw a path on from 0 to 1 along its length. */
export function drawOn(pathLength: number, progressValue: number): { strokeDasharray: number; strokeDashoffset: number } {
  const p = Math.min(1, Math.max(0, progressValue));
  return { strokeDasharray: pathLength, strokeDashoffset: pathLength * (1 - p) };
}
