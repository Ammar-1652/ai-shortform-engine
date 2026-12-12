/**
 * The gates exist twice: once in TypeScript for the composition, once in plain JavaScript for the
 * measure pass, because the pass runs under node and cannot import a .tsx. Two copies of a rule
 * drift, and a gate that has drifted reports on a rule nobody holds, which is worse than no gate.
 *
 * This runs both copies over one table of cases and fails if any case answers differently. The
 * table carries the plants as well as the passes: a plant is a case the rule must reject, and a
 * table without one would pass for a function that always returns nothing.
 */

import { describe, expect, it } from "vitest";
import { inkOverflowViolations as tsInk, glyphBoxViolations as tsGlyph } from "./textInk.js";
import { anchoringViolations as tsAnchoring } from "./ValueLine.js";
// @ts-ignore - the plain-JS twins carry no type declarations; they are the pass's copies.
import { inkOverflowViolations as jsInk, glyphBoxViolations as jsGlyph } from "../../scripts/text-ink.mjs";
// @ts-ignore - as above.
import { anchoringViolations as jsAnchoring, observedSide as jsObservedSide } from "../../scripts/value-anchoring.mjs";

/** The whiteboard card's lettering box before the fix: 145.2 px declared, 156.2 px of ink. */
const INK_PLANT = { name: "card lettering", boxTop: 400, boxBottom: 545.2, inkTop: 394.8, inkBottom: 550.4 };
/** The same box with the ink it was given. */
const INK_PASS = { name: "card lettering", boxTop: 400, boxBottom: 545.2, inkTop: 400.2, inkBottom: 545 };
/** A share glyph drawn in a 138.6 square while its 50 unit band needs 69.3 px. */
const GLYPH_PLANT = { name: "glyph-share", boxWidth: 138.6, boxHeight: 138.6, bandHeight: 50 };
/** The same glyph with a box as tall as its band. */
const GLYPH_PASS = { name: "glyph-share", boxWidth: 138.6, boxHeight: 69.3, bandHeight: 50 };
/** A frame-anchored line that leaves a void on the side the composition hangs from. */
const ANCHOR_FRAME_PLANT = { side: "right" as const, anchor: "frame" as const, margin: 72, frameWidth: 1080, blockLeft: 200, blockRight: 900, rowLeft: 72, rowRight: 1008 };
/** A frame-anchored line that meets the margin: swiss, at its measured figures. */
const ANCHOR_FRAME_PASS = { side: "right" as const, anchor: "frame" as const, margin: 72, frameWidth: 1080, blockLeft: 400, blockRight: 1008, rowLeft: 72, rowRight: 1008 };
/** A row-anchored line that runs past the row it hangs in. */
const ANCHOR_ROW_PLANT = { side: "right" as const, anchor: "row" as const, margin: 84, frameWidth: 1080, blockLeft: 500, blockRight: 1060, rowLeft: 100, rowRight: 1008 };
/** A centred line 20 px off the middle of its row. */
const ANCHOR_CENTRE_PLANT = { side: "centre" as const, anchor: "row" as const, margin: 84, frameWidth: 1080, blockLeft: 140, blockRight: 500, rowLeft: 100, rowRight: 500 };
/** The whiteboard's centred line: equal void on both sides, 28 px each in the film. */
const ANCHOR_CENTRE_PASS = { side: "centre" as const, anchor: "row" as const, margin: 84, frameWidth: 1080, blockLeft: 128, blockRight: 468, rowLeft: 100, rowRight: 496 };
/** A row-anchored line that meets its row and is nowhere near the frame margin: keynote's shape. */
const ANCHOR_ROW_PASS = { side: "right" as const, anchor: "row" as const, margin: 84, frameWidth: 1080, blockLeft: 300, blockRight: 515, rowLeft: 100, rowRight: 515 };

describe("the pass's copy of each gate answers exactly as the component's", () => {
  it("agrees on ink against a declared box", () => {
    for (const input of [INK_PLANT, INK_PASS]) {
      expect(jsInk(input)).toEqual(tsInk(input));
    }
  });

  it("agrees on a glyph box against its ink band", () => {
    for (const input of [GLYPH_PLANT, GLYPH_PASS]) {
      expect(jsGlyph(input)).toEqual(tsGlyph(input));
    }
  });

  it("observes the side the ink meets instead of recomputing the derivation", () => {
    // What this replaces was a tautology: two copies of one piece of reasoning answering alike, and
    // they answered alike on every rtl film while both were wrong. The twin now reads where the ink
    // landed and the pass compares that with what the component declared, so agreement means the
    // declaration matches the drawing.
    //
    // Planted in both directions, each failing if the observation returns the other:
    expect(jsObservedSide({ blockLeft: 600, blockRight: 1008, rowLeft: 72, rowRight: 1008 })).toBe("right");
    expect(jsObservedSide({ blockLeft: 72, blockRight: 480, rowLeft: 72, rowRight: 1008 })).toBe("left");
    // A block that fills its row is consistent with either declaration, and one that meets neither
    // edge is neither - the pass reports that against the declaration rather than inventing a side.
    expect(jsObservedSide({ blockLeft: 72, blockRight: 1008, rowLeft: 72, rowRight: 1008 })).toBe("both");
    expect(jsObservedSide({ blockLeft: 300, blockRight: 800, rowLeft: 72, rowRight: 1008 })).toBe("neither");
    // The pass's copy still answers the declaration-only questions the component asks.
    for (const input of [ANCHOR_FRAME_PLANT, ANCHOR_FRAME_PASS, ANCHOR_ROW_PLANT, ANCHOR_ROW_PASS]) {
      expect(jsAnchoring(input)).toEqual(tsAnchoring(input));
    }
  });
});

describe("each gate rejects its plant and passes its shipped case", () => {
  it("fails the lettering box that spilled 5.8 px above and 5.2 below", () => {
    expect(tsInk(INK_PLANT).length).toBe(2);
    expect(tsInk(INK_PASS)).toEqual([]);
  });

  it("fails the square glyph box that reserves 69.3 px of nothing", () => {
    expect(tsGlyph(GLYPH_PLANT).length).toBe(1);
    expect(tsGlyph(GLYPH_PASS)).toEqual([]);
  });

  it("fails a frame-anchored void, and hands the row overflow to the observation", () => {
    expect(tsAnchoring(ANCHOR_FRAME_PLANT).length).toBeGreaterThan(0);
    expect(tsAnchoring(ANCHOR_FRAME_PASS)).toEqual([]);
    // A block that runs past its row is no longer the anchoring function's question: it declared a
    // side, and the question is whether the ink met it. The observation answers "neither" here, and
    // the pass reports that against the declaration.
    expect(tsAnchoring(ANCHOR_ROW_PLANT)).toEqual([]);
    expect(jsObservedSide(ANCHOR_ROW_PLANT)).toBe("neither");
    expect(tsAnchoring(ANCHOR_ROW_PASS)).toEqual([]);
    expect(jsObservedSide(ANCHOR_ROW_PASS)).toBe("right");
    expect(tsAnchoring(ANCHOR_CENTRE_PLANT).length).toBeGreaterThan(0);
    expect(tsAnchoring(ANCHOR_CENTRE_PASS)).toEqual([]);
    expect(jsObservedSide(ANCHOR_CENTRE_PASS)).toBe("centre");
  });
});
