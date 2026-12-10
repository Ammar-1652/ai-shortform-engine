import { describe, expect, it } from "vitest";

import { curveDirectionProblems, plotCurve } from "./BoardBeats.js";

const HELD = [
  { label: "19 minutes", value: 58.2 },
  { label: "63 minutes", value: 44.2 },
  { label: "one day", value: 33.8 },
  { label: "two days", value: 27.8 },
  { label: "six days", value: 25.2 },
  { label: "31 days", value: 21.1 },
];

describe("the curve draws its own data", () => {
  it("plots the held values so the line falls left to right", () => {
    const plotted = plotCurve(HELD, 888, 250);
    expect(curveDirectionProblems(HELD, plotted)).toEqual([]);
    expect(plotted[0]!.x).toBeLessThan(plotted[plotted.length - 1]!.x);
    expect(plotted[0]!.y).toBeLessThan(plotted[plotted.length - 1]!.y);
  });

  it("refuses a plot that is the inverse of its data", () => {
    const inverted = plotCurve(HELD, 888, 250).map((point, index, all) => ({
      x: point.x,
      y: all[all.length - 1 - index]!.y,
    }));
    expect(curveDirectionProblems(HELD, inverted).length).toBeGreaterThan(0);
  });

  it("refuses a rising series drawn as falling", () => {
    const rising = [
      { label: "a", value: 10 },
      { label: "b", value: 20 },
    ];
    const plotted = [
      { x: 0, y: 0 },
      { x: 10, y: 50 },
    ];
    expect(curveDirectionProblems(rising, plotted)).toHaveLength(1);
  });
});
