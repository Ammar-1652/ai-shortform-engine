import assert from "node:assert/strict";
import { frameMarginViolations } from "./frame-margin.mjs";

// The plant the film pipeline cannot currently run: a text box 40 px from the right edge must
// produce a frame_margin violation on the frame it occurred on.
const planted = frameMarginViolations([
  { frame: 0, text_edge_margins: { left: 96, top: 200, right: 96, bottom: 150 } },
  { frame: 312, text_edge_margins: { left: 96, top: 200, right: 40, bottom: 150 } },
]);
assert.equal(planted.length, 1, "a 40 px right margin must produce exactly one violation");
assert.equal(planted[0].kind, "frame_margin");
assert.equal(planted[0].frame, 312, "the violation must name the frame it occurred on");
assert.match(planted[0].detail, /40 px from the right frame edge/);

// A compliant film produces none, and the worst edge is what is reported, not the first.
const clean = frameMarginViolations([
  { frame: 0, text_edge_margins: { left: 86.3, top: 227.4, right: 84, bottom: 140.8 } },
  { frame: 71, text_edge_margins: { left: 120, top: 300, right: 72, bottom: 200 } },
]);
assert.equal(clean.length, 0, "every edge at or above 72 px must pass");

// Exactly on the margin is compliant: a layout that ends on its margin has not entered it.
const onMargin = frameMarginViolations([{ frame: 5, text_edge_margins: { left: 72, top: 72, right: 72, bottom: 72 } }]);
assert.equal(onMargin.length, 0, "72 px exactly is the declared margin, not a violation");

console.log(JSON.stringify({ ok: true, planted: planted[0], clean: clean.length, onMargin: onMargin.length }));
