import { describe, expect, it } from "vitest";

import { IsoTimelineRefusal, assertIsoTimeline, isoTimeGaps, stationPositions } from "./isoTimeline.js";
import type { Scene, SceneNode } from "./scene.js";

const time = (value: number, unit = "hour", metric = "elapsed time since learning") => ({
  metric,
  unit,
  value,
  scope: "test",
  comparison: "point",
});

const node = (id: string, value?: number, unit = "hour"): SceneNode => ({
  id,
  label: id,
  role: "step",
  ...(value === undefined ? {} : { time: time(value, unit) }),
});

const scene = (nodes: SceneNode[]): Scene =>
  ({ scene_id: "test-scene", nodes, statements: [], sources: [] }) as unknown as Scene;

describe("an isometric chain is a timeline", () => {
  it("refuses a station with no time and names it", () => {
    const gaps = isoTimeGaps(scene([node("a", 1), node("b")]));
    expect(gaps).toEqual([{ kind: "no-time", id: "b", label: "b" }]);
    expect(() => assertIsoTimeline("iso-infographic", "test-scene", scene([node("a", 1), node("b")]))).toThrow(
      /station "b" \(b\) carries no time/,
    );
  });

  it("refuses a unit that is not a unit of time", () => {
    const gaps = isoTimeGaps(scene([node("a", 1), node("b", 2021, "share of 2021")]));
    expect(gaps.map((gap) => gap.kind)).toEqual(["not-a-time-unit"]);
  });

  it("refuses two metrics on one axis", () => {
    const mixed = scene([
      { ...node("a", 1), time: time(1, "hour", "elapsed time since learning") },
      { ...node("b", 2), time: time(2, "month", "time to review") },
    ]);
    expect(isoTimeGaps(mixed)).toEqual([
      { kind: "mixed-metric", id: "b", label: "b", metric: "time to review", expected: "elapsed time since learning" },
    ]);
  });

  it("refuses a chain with no span and a chain with two stations at one moment", () => {
    expect(isoTimeGaps(scene([node("a", 3), node("b", 3)])).map((gap) => gap.kind)).toEqual(["no-span"]);
    const shared = isoTimeGaps(scene([node("a", 1), node("b", 2), node("c", 1)]));
    expect(shared).toEqual([{ kind: "shared-time", ids: ["a", "c"], value: 1 }]);
  });

  it("passes a chain that carries one metric of time", () => {
    expect(isoTimeGaps(scene([node("a", 0), node("b", 1), node("c", 24)]))).toEqual([]);
    expect(() => assertIsoTimeline("iso-infographic", "s", scene([node("a", 0), node("b", 1)]))).not.toThrow();
  });

  it("does not police languages that are not the isometric chain", () => {
    expect(() => assertIsoTimeline("whiteboard", "s", scene([node("a"), node("b")]))).not.toThrow();
  });

  it("throws a refusal that carries the gaps", () => {
    try {
      assertIsoTimeline("iso-infographic", "test-scene", scene([node("a")]));
      throw new Error("should have refused");
    } catch (error) {
      expect(error).toBeInstanceOf(IsoTimelineRefusal);
      expect((error as IsoTimelineRefusal).gaps).toHaveLength(1);
    }
  });
});

describe("station positions come from the times", () => {
  it("reproduces the old index layout when the times are evenly spaced", () => {
    expect(stationPositions([0, 1, 2], 6.2, 4.4)).toEqual([
      { x: 0, y: 0 },
      { x: 6.2, y: 4.4 },
      { x: 12.4, y: 8.8 },
    ]);
  });

  it("opens a gap on the spine where the times leave a gap", () => {
    const positions = stationPositions([0, 1, 24], 6.2, 4.4);
    // The third station is 24 hours out, so it sits at the end of the chain and the one-hour station
    // sits a twenty-fourth of the way along it - the gap is the picture, not the count.
    expect(positions[2]).toEqual({ x: 12.4, y: 8.8 });
    expect(positions[1]?.x).toBeCloseTo(12.4 / 24, 6);
  });

  it("keeps a single station defined", () => {
    expect(stationPositions([5], 6.2, 4.4)).toEqual([{ x: 0, y: 0 }]);
  });
});

describe("the axis declares its scale", () => {
  const logScene = (times: { id: string; value: number }[]): Scene =>
    ({
      scene_id: "log-scene",
      nodes: times.map((entry) => ({ ...node(entry.id, entry.value), time: time(entry.value) })),
      statements: [],
      sources: [],
      axis: { scale: "log" },
    }) as unknown as Scene;

  it("refuses a station at zero, and says the origin is the start of the rule", () => {
    const gaps = isoTimeGaps(logScene([{ id: "origin", value: 0 }, { id: "hour", value: 1 }]));
    expect(gaps).toEqual([{ kind: "zero-on-log-axis", id: "origin", label: "origin" }]);
    expect(() => assertIsoTimeline("iso-infographic", "log-scene", logScene([{ id: "origin", value: 0 }]))).toThrow(
      /a log axis has no zero: the origin is where the rule starts, not a station/,
    );
  });

  it("spaces stations by the ratio of their times, not by their difference", () => {
    // 1 and 720 hours are 719 apart linearly and about 6.6 apart logarithmically: on a log axis the
    // second station is the whole chain and the first is its start.
    const linear = stationPositions([1, 720], 6.2, 4.4, "linear");
    const log = stationPositions([1, 720], 6.2, 4.4, "log");
    expect(linear[0]).toEqual(log[0]);
    expect(log[1]).toEqual({ x: 6.2, y: 4.4 });
    // The geometric mean of two times is the halfway point on a log axis, and 720's arithmetic
    // midpoint is not: that is the whole reason the scale is declared.
    const mid = stationPositions([1, 720, Math.sqrt(720)], 6.2, 4.4, "log");
    expect(mid[2]?.x).toBeCloseTo(6.2, 6);
    const arithmetic = stationPositions([1, 720, (1 + 720) / 2], 6.2, 4.4, "linear");
    expect(arithmetic[2]?.x).toBeCloseTo(6.2, 6);
  });
});
