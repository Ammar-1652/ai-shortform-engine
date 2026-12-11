/**
 * The isometric chain is a timeline, and a timeline has to carry times.
 *
 * THE DEFECT THIS CLOSES. Station position was the array index: `x: index * STEP_X, y: index * STEP_Y`
 * in Isometric.tsx. The chain therefore advanced by editorial order while looking like a measured
 * progression, and there was nothing in the scene a time axis could be drawn from - which is why the
 * Round 40 flat-projection repair rendered a picture with no axis in it. A diagram that says "this
 * came after that" by position, with no value behind the position, is a spatial costume over a list.
 *
 * THE RULE, IN THREE PARTS. A station's place on the spine derives from its `time`, never from where
 * it sits in the array. The times are a quantity, the same shape `quantity` uses, so they carry their
 * metric, unit, scope and comparison rather than a bare number. And the build refuses, naming the
 * nodes, when the chain cannot honestly be a timeline: a station with no time, a station measuring a
 * different metric from the rest, a unit that is not a unit of time, or a set of times with no span
 * to lay out along.
 *
 * WHY THE REFUSAL IS HERE AND NOT IN THE COMPONENT. A throw inside a React tree unmounts it and the
 * renderer writes a fully transparent frame with exit 0 - measured on this box and recorded in
 * advancePreflight.ts. So the refusal is called from the composition's `calculateMetadata`, in the
 * renderer's own process, before frame 0. The component still calls the same functions, so a still
 * taken through another path cannot quietly draw index-spaced stations either.
 */
import type { Scene, SceneNode, SceneQuantity } from "./scene.js";

/** Units a time may be measured in. A share of 2021 is not a time, and "2021" is not a unit. */
export const TIME_UNITS = [
  "second",
  "seconds",
  "minute",
  "minutes",
  "hour",
  "hours",
  "day",
  "days",
  "week",
  "weeks",
  "month",
  "months",
  "year",
  "years",
] as const;

export type IsoTimeGap =
  | { kind: "no-time"; id: string; label: string }
  | { kind: "mixed-metric"; id: string; label: string; metric: string; expected: string }
  | { kind: "not-a-time-unit"; id: string; label: string; unit: string }
  | { kind: "no-span"; ids: string[] }
  | { kind: "shared-time"; ids: string[]; value: number }
  | { kind: "unknown-station"; id: string; label: string }
  | { kind: "timed-but-not-a-station"; id: string; label: string }
  | { kind: "zero-on-log-axis"; id: string; label: string };

export class IsoTimelineRefusal extends Error {
  readonly sceneId: string;
  readonly gaps: IsoTimeGap[];

  constructor(sceneId: string, gaps: IsoTimeGap[]) {
    super(`${sceneId}: ${describe(gaps)}`);
    this.name = "IsoTimelineRefusal";
    this.sceneId = sceneId;
    this.gaps = gaps;
  }
}

function describe(gaps: IsoTimeGap[]): string {
  return gaps
    .map((gap) => {
      switch (gap.kind) {
        case "no-time":
          return `station "${gap.id}" (${gap.label}) carries no time`;
        case "mixed-metric":
          return `station "${gap.id}" (${gap.label}) measures "${gap.metric}", not "${gap.expected}"`;
        case "not-a-time-unit":
          return `station "${gap.id}" (${gap.label}) measures time in "${gap.unit}", which is not a unit of time`;
        case "no-span":
          return `the chain has no span in time to lay out along: ${gap.ids.map((id) => `"${id}"`).join(", ")} all carry the same time`;
        case "unknown-station":
          return `the chain names station "${gap.id}", which is not a node in the scene`;
        case "timed-but-not-a-station":
          return `station "${gap.id}" (${gap.label}) carries a time and the chain leaves it out`;
        case "zero-on-log-axis":
          return `station "${gap.id}" (${gap.label}) sits at time zero, and a log axis has no zero: the axis starts before the first station, and that start is a choice about what to show, not a zero point`;
        case "shared-time":
          return `${gap.ids.map((id) => `"${id}"`).join(", ")} share the time ${gap.value}, and a chain has one place per moment`;
      }
    })
    .join("; ");
}

/** Every reason this scene cannot honestly be drawn as a timeline. Empty means it can. */
export function isoTimeGaps(scene: Scene): IsoTimeGap[] {
  const all = scene.nodes ?? [];
  if (all.length === 0) return [];

  // The chain is the scene's declared stations, or every node when it declares none.
  const declared = (scene as { stations?: string[] }).stations;
  const stations = declared ? all.filter((node) => declared.includes(node.id)) : all;
  const gaps: IsoTimeGap[] = [];
  if (declared) {
    for (const id of declared) {
      if (!all.some((node) => node.id === id)) {
        gaps.push({ kind: "unknown-station", id, label: id });
      }
    }
    // A timed fact left off the chain: the axis exists and the film is hiding part of it.
    for (const node of all) {
      if (node.time && !declared.includes(node.id)) {
        gaps.push({ kind: "timed-but-not-a-station", id: node.id, label: node.label });
      }
    }
  }
  const nodes = stations;
  const timed: { node: SceneNode; time: SceneQuantity }[] = [];
  for (const node of nodes) {
    if (!node.time) {
      gaps.push({ kind: "no-time", id: node.id, label: node.label });
      continue;
    }
    if (!(TIME_UNITS as readonly string[]).includes(node.time.unit)) {
      gaps.push({ kind: "not-a-time-unit", id: node.id, label: node.label, unit: node.time.unit });
      continue;
    }
    timed.push({ node, time: node.time });
  }

  // One metric, the same rule the block heights already follow: comparing two things measured
  // differently asserts a comparison the content never made.
  const first = timed[0];
  if (first) {
    for (const { node, time } of timed.slice(1)) {
      if (time.metric !== first.time.metric) {
        gaps.push({ kind: "mixed-metric", id: node.id, label: node.label, metric: time.metric, expected: first.time.metric });
      }
    }
  }

  // A log axis cannot carry a station at zero. The origin is the start of the rule, and a station
  // placed there would be a mark at minus infinity.
  const scale = (scene as { axis?: { scale?: "linear" | "log" } | null }).axis?.scale ?? "linear";
  if (scale === "log") {
    for (const { node, time } of timed) {
      if (!(time.value > 0)) gaps.push({ kind: "zero-on-log-axis", id: node.id, label: node.label });
    }
  }
  const values = timed.map((entry) => entry.time.value);
  if (values.length > 1) {
    const span = Math.max(...values) - Math.min(...values);
    if (span === 0) {
      gaps.push({ kind: "no-span", ids: timed.map((entry) => entry.node.id) });
    } else {
      const seen = new Map<number, string[]>();
      for (const { node, time } of timed) {
        seen.set(time.value, [...(seen.get(time.value) ?? []), node.id]);
      }
      for (const [value, ids] of seen) {
        if (ids.length > 1) gaps.push({ kind: "shared-time", ids, value });
      }
    }
  }

  return gaps;
}

/** Refuse a scene whose chain cannot be a timeline, in the renderer's process, before frame 0. */
export function assertIsoTimeline(language: string, sceneId: string, scene: Scene | undefined): void {
  if (language !== "iso-infographic" || !scene) return;
  const gaps = isoTimeGaps(scene);
  if (gaps.length > 0) throw new IsoTimelineRefusal(sceneId, gaps);
}

/**
 * Where each station stands on the spine, in world units.
 *
 * Evenly spaced times reproduce the old index layout exactly - a scene whose stations are one hour,
 * two hours, three hours apart lays out where it always did - while a gap in time opens a gap on the
 * spine. The span of the chain is the same span the count produced, so the fit-to-frame arithmetic
 * below it does not change; only the distribution along that span does.
 */
export function stationPositions(
  times: number[],
  stepX: number,
  stepY: number,
  scale: "linear" | "log" = "linear",
): { x: number; y: number }[] {
  const count = times.length;
  if (count === 0) return [];
  // On a log axis the distance between two stations is the ratio of their times, which is what makes
  // a forgetting curve legible: one hour and one month are 720 apart linearly and about 6.6 apart
  // logarithmically. The span is the log span, and a time at or below zero is refused before this runs.
  const placed = scale === "log" ? times.map((time) => (time > 0 ? Math.log(time) : Number.NaN)) : times;
  const min = Math.min(...placed);
  const max = Math.max(...placed);
  const span = max - min;
  const reach = Math.max(1, count - 1);
  return placed.map((time, index) => {
    // A single station, or a span of zero that the refusal has already rejected: fall back to the
    // index so the geometry stays defined rather than dividing by zero.
    const fraction = span === 0 ? index / reach : (time - min) / span;
    return { x: fraction * reach * stepX, y: fraction * reach * stepY };
  });
}
