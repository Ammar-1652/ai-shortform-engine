import { describe, expect, it } from "vitest";

import { firstText } from "./text.js";

describe("choosing between text sources", () => {
  it("takes the first source that says something", () => {
    expect(firstText("a", "b")).toBe("a");
  });

  // The defect `??` could not see: a direction that leaves a field blank hands over "", which is a
  // present value, so the real words beside it were never reached.
  it("passes over an empty string for the next source", () => {
    expect(firstText("", "b")).toBe("b");
    expect(firstText("   ", "b")).toBe("b");
  });

  it("passes over missing sources", () => {
    expect(firstText(undefined, null, "b")).toBe("b");
  });

  it("returns an empty string when no source says anything", () => {
    expect(firstText(undefined, "", null)).toBe("");
  });

  // The quantity line is built as `${value} ${unit}` and the value is split off by matching it at
  // the start, so a leading space is part of what the caller handed over.
  it("returns the source's own characters, untrimmed", () => {
    expect(firstText(" 38", undefined)).toBe(" 38");
  });
});
