import { describe, expect, it } from "vitest";

import { frameMarginViolations } from "./frame-margin.mjs";

// The plant the film pipeline cannot currently run: a text box 40 px from the right edge must
// produce a frame_margin violation on the frame it occurred on. These cases were a plain node
// script until now, which meant vitest reported "no test suite found" for this file and the gate
// pinned one other file to stay green: the judgement had a file but was not a registered subject.
describe("the frame-margin judgement", () => {
  it("names the frame where a text box enters the margin", () => {
    const planted = frameMarginViolations([
      { frame: 0, text_edge_margins: { left: 96, top: 200, right: 96, bottom: 150 } },
      { frame: 312, text_edge_margins: { left: 96, top: 200, right: 40, bottom: 150 } },
    ]);
    expect(planted).toHaveLength(1);
    expect(planted[0].kind).toBe("frame_margin");
    expect(planted[0].frame).toBe(312);
    expect(planted[0].detail).toMatch(/40 px from the right frame edge/);
  });

  it("reports no violation for a compliant film", () => {
    const clean = frameMarginViolations([
      { frame: 0, text_edge_margins: { left: 86.3, top: 227.4, right: 84, bottom: 140.8 } },
      { frame: 71, text_edge_margins: { left: 120, top: 300, right: 72, bottom: 200 } },
    ]);
    expect(clean).toHaveLength(0);
  });

  // Exactly on the margin is compliant: a layout that ends on its margin has not entered it.
  it("passes a layout that ends exactly on the 72 px margin", () => {
    const onMargin = frameMarginViolations([
      { frame: 5, text_edge_margins: { left: 72, top: 72, right: 72, bottom: 72 } },
    ]);
    expect(onMargin).toHaveLength(0);
  });
});
