import { describe, expect, it } from "vitest";

import { boardLanes, curveDirectionProblems, plotCurve, QUANTITY_STACK, rangeDrawnHeight, spanBar } from "./BoardBeats.js";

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

  it("gives a stacked quantity's caption a lane of its own", () => {
    // The defect this exists for: a quantity in a stack drew its caption in a zero-height box, so the
    // words were outside the region the fit check measures and a caption that overflowed passed.
    const lanes = boardLanes([{ kind: "sentence" as const, caption: "" }, { kind: "quantity" as const, caption: "المصدر" }]);
    expect(lanes[1]!.height).toBe(QUANTITY_STACK + 40 + 51);
    expect(lanes[1]!.captionTop).toBe(QUANTITY_STACK + 40);
    expect(lanes[1]!.captionHeight).toBe(51);
  });

  it("grows a sentence's lane only when its own lines need more than the board's row", () => {
    // A sentence carrying a citation line under its words needs more than 227. A sentence whose lines
    // fit keeps the row it was approved in, so the two approved films do not move.
    const fits = boardLanes([{ kind: "sentence" as const, lines: ["a", "b"], size: 72 }]);
    expect(fits[0]!.height).toBe(227);
    const carries = boardLanes([
      {
        kind: "sentence" as const,
        lines: ["a", "b", "c", "المصدر: gps.gov"],
        size: 56,
        line_styles: [{}, {}, {}, { size: 39, color: "citation" as const }],
      },
    ]);
    expect(carries[0]!.height).toBe(Math.round(56 * 1.35) * 3 + Math.round(39 * 1.35));
    expect(carries[0]!.height).toBe(281);
  });

  it("keeps a lone quantity in the region it was approved in", () => {
    expect(boardLanes([{ kind: "quantity" as const, caption: "" }])).toEqual([
      { top: 72, height: 1776, captionTop: 0, captionHeight: 0 },
    ]);
  });
});

describe("the column a range is drawn on", () => {
  // Both films read one definition: the column is measured from its left edge, zero at the left, and a
  // span sits at its true position on it. The spacing film's two approved spans are the proof that the
  // definition did not move, and the heatpump's two bars are the proof that a reference shares the zero.
  it("places every span at its true position from the left edge", () => {
    expect(spanBar({ from: 0.2, to: 0.4 })).toEqual({ right: 60, width: 20 });
    expect(spanBar({ from: 0.05, to: 0.1 })).toEqual({ right: 90, width: 5 });
    // the heatpump's 3 to 5 of a 0 to 5 column: the rightmost two fifths, its far end at the edge
    expect(spanBar({ from: 0.6, to: 1 })).toEqual({ right: 0, width: 40 });
    // the boiler at 1: the first fifth, hugging the zero the heat pump's span is measured from
    expect(spanBar({ from: 0, to: 0.2 })).toEqual({ right: 80, width: 20 });
  });

  it("sizes a banded range's lane by the height it draws, not by the kind's table entry", () => {
    // The defect this exists for: the lane height came from the table's 130 for a range while the beat
    // drew 156, so the lane was 26 units short of its own beat and its caption sat past the lane's
    // floor. It passed the bounds check only because 1.2 units is inside the measurement tolerance.
    const lanes = boardLanes([
      { kind: "range", thickness: 60, reference: { label: "x", from: 0, to: 0.2 }, caption: "c" },
    ]);
    expect(lanes[0]!.height).toBe(156 + 40 + 51);
    expect(lanes[0]!.captionTop).toBe(156 + 40);
  });

  it("sizes a banded range by its band and the line under it, and leaves a plain range alone", () => {
    expect(rangeDrawnHeight({ kind: "range", thickness: 60, reference: { label: "x", from: 0, to: 0.2 } })).toBe(156);
    expect(rangeDrawnHeight({ kind: "range" })).toBe(0);
  });
});
