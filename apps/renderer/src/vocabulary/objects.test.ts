import { describe, expect, it } from "vitest";

import { present, scaleShare, type Primitive } from "./objects.js";

/** The tally's strokes are the vertical lines; its strikes are the diagonal paths. */
function tallyShape(count: number) {
  const primitives = present("tally", "line", "rest", { count }).primitives;
  const strokes = primitives.filter(
    (primitive: Primitive) => primitive.shape === "line" && Math.abs(primitive.x1 - primitive.x2) < 0.001 && primitive.y2 - primitive.y1 > 40,
  ).length;
  const strikes = primitives.filter((primitive: Primitive) => primitive.shape === "path" && primitive.d.includes("L")).length;
  return { strokes, strikes };
}

describe("the tally takes its count", () => {
  // The tally was a fixed five-mark drawing: a card whose label said four printed the mark for five.
  it("draws four strokes and no strike for four", () => {
    expect(tallyShape(4)).toEqual({ strokes: 4, strikes: 0 });
  });

  it("draws four strokes and one strike for five", () => {
    expect(tallyShape(5)).toEqual({ strokes: 4, strikes: 1 });
  });

  it("draws a struck five plus two strokes for seven", () => {
    expect(tallyShape(7)).toEqual({ strokes: 6, strikes: 1 });
  });
});

function rectWidth(primitive: Primitive | undefined): number {
  if (!primitive || primitive.shape !== "rect") throw new Error("expected a rect primitive");
  return primitive.w;
}

describe("the share frame takes its fraction", () => {
  const frame = [
    { shape: "rect" as const, x: 0, y: 25, w: 100, h: 50 },
    { shape: "rect" as const, x: 0, y: 25, w: 100, h: 50, fill: true },
  ];

  it("fills a tenth of the whole at 10% and leaves the frame whole", () => {
    const scaled = scaleShare(frame, 0.1);
    expect(rectWidth(scaled[0])).toBe(100);
    expect(rectWidth(scaled[1])).toBeCloseTo(10, 5);
  });

  it("fills six tenths of the whole at 60%", () => {
    expect(rectWidth(scaleShare(frame, 0.6)[1])).toBeCloseTo(60, 5);
  });

  it("keeps a fraction larger than the whole inside its frame", () => {
    expect(rectWidth(scaleShare(frame, 1.4)[1])).toBe(100);
  });
});
