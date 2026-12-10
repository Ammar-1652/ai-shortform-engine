import { describe, expect, it } from "vitest";

import { boardLanes, curveDirectionProblems, plotCurve } from "./BoardBeats.js";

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

describe("the lanes a film's beats need", () => {
  // The acceptance test for the derivation: the approved five-beat film's own numbers, which were
  // arrived at one lane at a time and are not to be tuned. 227 + 40 + 668 + 40 + 225 + 40 + 221 + 40
  // + 227 = 1728, the usable region exactly, so this film has no slack to distribute.
  const spacing = [
    { kind: "sentence" as const, caption: "" },
    { kind: "curve" as const, caption: "إبنجهاوس 1885/1913، فصل 7، مقاطع لا معنى لها، مُختبَر واحد" },
    { kind: "share_pair" as const, caption: "14,811 مشاركًا في 254 دراسة" },
    { kind: "range" as const, caption: "1354 مشاركًا في تجارب سيبيدا 2008" },
    { kind: "sentence" as const, caption: "" },
  ];

  it("reproduces the approved spacing film's five lanes exactly", () => {
    const lanes = boardLanes(spacing);
    expect(lanes.map((lane) => lane.top)).toEqual([96, 363, 1071, 1336, 1597]);
    expect(lanes.map((lane) => lane.height)).toEqual([227, 668, 225, 221, 227]);
    expect(lanes[lanes.length - 1]!.top + lanes[lanes.length - 1]!.height).toBe(1824);
  });

  it("shares a short film's slack evenly into the gaps and still ends at the bottom margin", () => {
    const lanes = boardLanes([
      { kind: "sentence" as const, caption: "" },
      { kind: "range" as const, caption: "وكالة الطاقة الدولية 2022" },
      { kind: "sentence" as const, caption: "" },
    ]);
    const first = lanes[0]!;
    const middle = lanes[1]!;
    const last = lanes[2]!;
    expect(first.top).toBe(96);
    expect(last.top + last.height).toBe(1824);
    const gapOne = middle.top - (first.top + first.height);
    const gapTwo = last.top - (middle.top + middle.height);
    expect(gapOne).toBeCloseTo(gapTwo, 6);
    expect(gapOne).toBeGreaterThan(40);
    expect(middle.height).toBe(221);
  });

  it("keeps a lone quantity in the region it was approved in", () => {
    expect(boardLanes([{ kind: "quantity" as const, caption: "" }])).toEqual([
      { top: 72, height: 1776, captionTop: 0, captionHeight: 0 },
    ]);
  });
});
