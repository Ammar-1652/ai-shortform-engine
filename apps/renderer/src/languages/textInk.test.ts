import { describe, expect, it } from "vitest";

import { inkOverflowViolations } from "./textInk.js";

describe("text ink inside its own declared box", () => {
  it("passes ink that sits inside the box", () => {
    expect(inkOverflowViolations({ name: "card-label", boxTop: 178.2, boxBottom: 323.4, inkTop: 195.3, inkBottom: 306.3 })).toEqual([]);
  });

  // The plant, with the numbers the whiteboard frame actually showed: a 145.2 px box whose three
  // lines needed 156.2, spilling 5.8 above and 5.2 below. Every gate passed on that frame.
  it("fails the whiteboard label that spilled its own box", () => {
    const violations = inkOverflowViolations({
      name: "card-label",
      boxTop: 178.2,
      boxBottom: 323.4,
      inkTop: 172.4,
      inkBottom: 328.6,
    });
    expect(violations).toHaveLength(2);
    expect(violations[0]).toMatch(/5\.8 px above its declared box/);
    expect(violations[1]).toMatch(/5\.2 px below its declared box/);
  });

  it("fails ink that overflows one side only", () => {
    const violations = inkOverflowViolations({ name: "plate-label", boxTop: 0, boxBottom: 88, inkTop: 0, inkBottom: 96.5 });
    expect(violations).toHaveLength(1);
    expect(violations[0]).toMatch(/8\.5 px below/);
  });
});
