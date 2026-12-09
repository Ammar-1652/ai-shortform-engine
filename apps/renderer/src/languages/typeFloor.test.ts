import { describe, expect, it } from "vitest";

import { READABLE_FLOOR_PX, TypeFloorViolation, phonePx, readableSize, underFloor } from "./typeFloor.js";

describe("the legibility floor is applied to the type size, and its exemptions are named", () => {
  it("passes a size at or above the floor and returns it", () => {
    expect(readableSize("body", 44, "statement row")).toBe(44);
    expect(readableSize("body", READABLE_FLOOR_PX, "statement row")).toBe(READABLE_FLOOR_PX);
  });

  it("refuses a size under the floor, with the numbers and the three ways out", () => {
    expect(() => readableSize("note", 26, "Swiss block condition label")).toThrow(TypeFloorViolation);
    try {
      readableSize("note", 26, "Swiss block condition label");
    } catch (error) {
      const message = (error as Error).message;
      expect(message).toContain("26 px");
      expect(message).toContain(`${phonePx(40)} px at 390`);
      expect(message).toContain("shorten the words");
    }
  });

  it("lets a named exemption through, because a mark is not a word", () => {
    expect(readableSize("display", 320, "chapter numeral", "chapter-numeral")).toBe(320);
    expect(readableSize("body", 2, "the red rule", "red-rule")).toBe(2);
  });

  it("reports an element under the floor without throwing, for a diagnostic list", () => {
    expect(underFloor("note", 26, "Swiss block condition label")).toContain("9.4 px at 390");
    expect(underFloor("body", 44, "statement row")).toBeNull();
  });

  it("does not treat an ink band as the contract", () => {
    // 41 px of ink on a short-glyph Arabic line is a body size of 44 passing on nominal size; the floor
    // is about the size chosen, so this is not a near-miss and not a failure.
    expect(readableSize("body", 44, "statement-0 line 2")).toBe(44);
  });
});

describe("numeric runs, queued with the label fix and not left to section 13", () => {
  // The isometric frame renders "وتنزل إلى 5-" at the end of one line and "10% لسنة." at the start of
  // the next, so a range reads as a five and then a separate ten. A numeric range and a number with its
  // unit must not break. This is text handling, not a language rule, so it lands with the label fix.
  it.todo("keeps a numeric range and a number with its unit on one line");
});
