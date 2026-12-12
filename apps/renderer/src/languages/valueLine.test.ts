import { describe, expect, it } from "vitest";

import { anchoredSide, anchoringViolations, assertAdvances, assertDeclaredSize, crossAxisAlign } from "./ValueLine.js";
import { tokens } from "./tokens.js";
// @ts-ignore - the plain-JS twin carries no type declarations; it is the pass's copy.
import { observedSide } from "../../scripts/value-anchoring.mjs";

const LANGUAGES = [
  "swiss-motion",
  "iso-infographic",
  "blueprint",
  "pictogram-motion",
  "whiteboard",
  "dark-keynote",
] as const;

describe("the value line may only be drawn at a declared type size", () => {
  it("accepts every size in each language's own scale", () => {
    for (const language of LANGUAGES) {
      const scale = tokens(language).type;
      for (const size of [scale.display, scale.headline, scale.body, scale.note]) {
        expect(() => assertDeclaredSize(language, size, scale.note)).not.toThrow();
      }
    }
  });

  // The plant. Without it the guard would pass against a function that did nothing, and a shrunken
  // value line is the exact defect the rule exists to stop: it renders, it reads, nobody sees it.
  it("refuses a size the language never declares, and names the scale", () => {
    expect(() => assertDeclaredSize("swiss-motion", 72, 26)).toThrow(/72 px is not in the type scale/);
    expect(() => assertDeclaredSize("swiss-motion", 96, 22)).toThrow(/unitSize 22 px/);
    expect(() => assertDeclaredSize("whiteboard", 40, 26)).toThrow(/whiteboard/);
  });

  it("refuses a size that belongs to another language's scale", () => {
    // 96 is swiss's headline and nothing in whiteboard's scale, so a caller that reaches for the
    // number that worked in one language cannot land it in another.
    expect(() => assertDeclaredSize("whiteboard", 96, 26)).toThrow(/not in the type scale/);
  });
});

describe("the value block hangs off the edge its composition hangs from", () => {
  it("maps the requested alignment through the writing direction", () => {
    // flex-start and flex-end are direction-relative. An RTL row that asks for right alignment has
    // to be given flex-start, or it is packed against the left edge while its call site says right.
    expect(crossAxisAlign("right", true)).toBe("flex-start");
    expect(crossAxisAlign("left", true)).toBe("flex-end");
    expect(crossAxisAlign("right", false)).toBe("flex-end");
    expect(crossAxisAlign("left", false)).toBe("flex-start");
    expect(crossAxisAlign("center", true)).toBe("center");
  });

  // The plant, with the rects the swiss still actually showed at frame 76: the block ended at x 418
  // of a row running to 1008, with the composition's ink hanging from the right margin at 84.
  it("observes the block packed against the wrong edge of its own row", () => {
    // The component declares right; the ink meets the row's left edge and leaves 590 px on the
    // right. The observation is what reports that, against the declaration.
    const geometry = { rowLeft: 84, rowRight: 1008, blockLeft: 84, blockRight: 418 };
    expect(observedSide(geometry)).toBe("left");
    expect(observedSide(geometry)).not.toBe("right");
  });

  it("passes a block that meets the right margin and leaves its void on the left", () => {
    const violations = anchoringViolations({
      side: "right",
      anchor: "frame",
      margin: 84,
      frameWidth: 1080,
      rowLeft: 84,
      rowRight: 996,
      blockLeft: 662,
      blockRight: 996,
    });
    expect(violations).toEqual([]);
  });

  // keynote and pictogram put the line inside the claim card and inside the label column: its edge
  // meets the row's and sits nowhere near the frame margin, which is correct for them.
  it("passes a block anchored to its own row when it is not at the frame margin", () => {
    const violations = anchoringViolations({
      side: "right",
      anchor: "row",
      margin: 84,
      frameWidth: 1080,
      rowLeft: 200,
      rowRight: 600,
      blockLeft: 260,
      blockRight: 600,
    });
    expect(violations).toEqual([]);
  });

  it("observes a block that is centred when the composition hangs from one edge", () => {
    const geometry = { rowLeft: 84, rowRight: 996, blockLeft: 300, blockRight: 780 };
    expect(observedSide(geometry)).toBe("centre");
    expect(observedSide(geometry)).not.toBe("right");
  });
});

describe("the side a value line hangs from is derived from the alignment it is drawn with", () => {
  // Planted in both directions. A derivation that answers "left" for every film is the bug that
  // shipped; a derivation that answers "right" for every film would be the same bug wearing the
  // fix. Each direction is asserted against the alignment the component actually applies, so the
  // pair cannot agree with itself and be wrong together.
  it("derives right for an rtl row whose block is drawn at the right", () => {
    // align="right" draws with alignItems flex-start, and flex-start on the cross axis of a column
    // flex with direction rtl is the physical right.
    expect(crossAxisAlign("right", true)).toBe("flex-start");
    expect(anchoredSide("right", true)).toBe("right");
  });

  it("derives left for an ltr row whose block is drawn at the left", () => {
    expect(crossAxisAlign("left", false)).toBe("flex-start");
    expect(anchoredSide("left", false)).toBe("left");
  });

  it("does not answer the same side for opposite alignments", () => {
    expect(anchoredSide("right", true)).not.toBe(anchoredSide("left", true));
    expect(anchoredSide("left", false)).not.toBe(anchoredSide("right", false));
    expect(anchoredSide("center", true)).toBe("centre");
  });
});

describe("a string with no measured advance is a refusal, not an estimate", () => {
  it("names the missing key and the table it looked in", () => {
    const line = { rows: [{ number: "⁦99.9⁩", side: "كلمة لم تُقس" }] } as unknown as Parameters<typeof assertAdvances>[1];
    expect(() => assertAdvances("swiss-motion", line, 44, 44)).toThrow(/no entry for number "⁦99.9⁩" at 44px/);
    expect(() => assertAdvances("swiss-motion", line, 44, 44)).toThrow(/measure-unit-advance/);
  });

  it("passes a line whose strings are all measured", () => {
    const line = { rows: [{ number: "⁦47.3%⁩", side: "الحشو" }] } as unknown as Parameters<typeof assertAdvances>[1];
    expect(() => assertAdvances("swiss-motion", line, 44, 44)).not.toThrow();
  });
});
