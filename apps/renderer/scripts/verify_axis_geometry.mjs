/**
 * The station ticks sit on the rule, and cross it.
 *
 * usage: node verify_axis_geometry.mjs [--report FILE]
 *
 * WHY THIS CHECK EXISTS. The ticks were drawn as vertical strokes at a fixed offset, so they landed
 * wherever the diagonal happened to be: at 390 one station's mark crossed the rule and the other
 * floated ten pixels beside it in the margin, reading as a stray dash. Both were "drawn" and neither
 * was on the axis. The fix is geometry - each tick is centred on the rule's own point for that station
 * and drawn perpendicular to the rule's direction - and this check measures that: every tick's centre
 * must lie on the rule's segment, and every tick must be perpendicular to it within a few degrees.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const reportIndex = process.argv.indexOf("--report");
const reportPath = reportIndex >= 0 ? process.argv[reportIndex + 1] : null;

const { selectComposition, openBrowser } = await import("@remotion/renderer");
const { decodePng } = await import("./png-pixels.mjs");
const { measureBundle } = await import("./measure-bundle.mjs");
const { openSeekPage } = await import(here + "/creative-seek-harness.mjs");

const scene = JSON.parse(readFileSync(path.resolve(here, "../src/languages/spacing-scene.generated.json"), "utf8")).scene;
const inputProps = { language: "iso-infographic", scene, beatFrames: 24, showGrid: false, captionSchedule: "reading" };

const serveUrl = await measureBundle("src/hero/index.tsx");
const browserExecutable = "/opt/google/chrome/google-chrome";
const browser = await openBrowser("chrome", { browserExecutable });
const composition = await selectComposition({ serveUrl, id: "VisualLanguage", inputProps, browserExecutable });
const page = await openSeekPage({ serveUrl, composition, inputProps, browserExecutable, browserInstance: browser });
await page.seek(Math.max(0, composition.durationInFrames - 2));

const stations = await page.evaluate(() => {
  // The drawn silhouette of each station, measured off its own polygons - not a layout value.
  return [...document.querySelectorAll("[data-station]")].map((group) => {
    const boxes = [...group.querySelectorAll("polygon, rect")].map((shape) => shape.getBoundingClientRect());
    const top = Math.min(...boxes.map((box) => box.top));
    const bottom = Math.max(...boxes.map((box) => box.bottom));
    return { station: Number(group.getAttribute("data-station")), centreY: (top + bottom) / 2 };
  });
});

const geometry = await page.evaluate(() => {
  const lines = [...document.querySelectorAll("svg line")].map((line) => ({
    x1: Number(line.getAttribute("x1")),
    y1: Number(line.getAttribute("y1")),
    x2: Number(line.getAttribute("x2")),
    y2: Number(line.getAttribute("y2")),
    start: line.hasAttribute("data-axis-start"),
    tick: line.hasAttribute("data-axis-tick"),
    rule: line.hasAttribute("data-axis-rule"),
    leader: line.hasAttribute("data-axis-leader"),
    stationY: line.getAttribute("data-station-y"),
  }));
  return lines;
});
// THE PIXELS, NOT ONLY THE ATTRIBUTES. Every number above is an attribute the component wrote, and
// this round's whole failure was a measurement that read the drawing instead of the frame: the leader
// check measured the end that was always on the rule while the drawn arrowhead stopped 99 px short in
// the gap under a station box. So the frame is decoded here, and the leader is measured in it: its
// stroke has to be unbroken from the label to its far end, and the far end has to lie on a stroke
// that continues along the rule.
const shot = decodePng(await page.capture());
await page.close?.();
await browser.close({ silent: true });

// The rule is the longest non-tick line in the axis group: it is the one the ticks must sit on.
// The rule names itself. Picking "the longest line that is not a tick" chose a block edge, and every
// measurement after that was about the wrong line.
const rule = geometry.find((line) => line.rule) ?? null;

const findings = [];
const rows = [];
const SAFE_MARGIN = 72;
if (!rule) {
  findings.push({ kind: "no_rule_drawn" });
} else {
  const dx = rule.x2 - rule.x1;
  const dy = rule.y2 - rule.y1;
  const length = Math.hypot(dx, dy);
  const ux = dx / length;
  const uy = dy / length;
  const distanceToRule = (x, y) => Math.abs((x - rule.x1) * -uy + (y - rule.y1) * ux);
  for (const line of geometry.filter((entry) => entry.tick || entry.start)) {
    const cx = (line.x1 + line.x2) / 2;
    const cy = (line.y1 + line.y2) / 2;
    const offset = distanceToRule(cx, cy);
    const tdx = line.x2 - line.x1;
    const tdy = line.y2 - line.y1;
    const tlen = Math.hypot(tdx, tdy);
    const cos = Math.abs((tdx * ux + tdy * uy) / Math.max(1e-6, tlen));
    // The angle BETWEEN a tick and the rule; perpendicular is 90, so what matters is the distance
    // from 90 and not the angle itself.
    const angleOffPerpendicular = Math.abs(90 - (Math.acos(Math.min(1, cos)) * 180) / Math.PI);
    rows.push({
      mark: line.start ? "axis-start" : "station-tick",
      centre_offset_px: Math.round(offset * 10) / 10,
      degrees_off_perpendicular: Math.round(angleOffPerpendicular * 10) / 10,
      length_px: Math.round(tlen),
    });
    // 1. The tick's centre sits at its station's own height, measured against the station's DRAWN
    //    silhouette rather than against the number the layout computed for it.
    if (line.tick) {
      const order = geometry.filter((entry) => entry.tick).indexOf(line);
      const station = stations.find((entry) => entry.station === order);
      if (station) {
        const drift = Math.abs(cy - station.centreY);
        rows.push({ mark: "station-tick-vs-drawn-block", station: order, tick_y: Math.round(cy * 10) / 10, block_centre_y: Math.round(station.centreY * 10) / 10, drift_px: Math.round(drift * 10) / 10 });
        if (drift > 6) findings.push({ kind: "tick_not_at_station_height", station: order, drift_px: Math.round(drift * 10) / 10 });
      }
    }
    if (offset > 2) findings.push({ kind: "tick_off_the_rule", mark: line.start ? "axis-start" : "station-tick", offset_px: Math.round(offset * 10) / 10 });
    // INSIDE THE SAFE AREA, not merely inside the canvas. The axis-start tick was centred on the rule's
    // first point at x=2, so most of it was drawn outside the picture and what survived was a two-pixel
    // speck in the corner. The measurement that missed it checked the drawing and not the frame.
    const SAFE = 86;
    for (const [x, y] of [[line.x1, line.y1], [line.x2, line.y2]]) {
      if (x < SAFE || x > 1080 - SAFE || y < SAFE || y > 1920 - SAFE) {
        findings.push({ kind: "axis_stroke_outside_safe_area", mark: line.start ? "axis-start" : "station-tick", x: Math.round(x), y: Math.round(y) });
      }
    }
    if (angleOffPerpendicular > 6) findings.push({ kind: "tick_not_perpendicular", mark: line.start ? "axis-start" : "station-tick", degrees: Math.round(angleOffPerpendicular * 10) / 10 });
  }
}

// 2. The rule has exactly two ends and both are station marks.
const ticks = geometry.filter((line) => line.tick);
const centres = ticks.map((line) => ({ x: (line.x1 + line.x2) / 2, y: (line.y1 + line.y2) / 2 }));
const ends = rule ? [{ x: rule.x1, y: rule.y1 }, { x: rule.x2, y: rule.y2 }] : [];
for (const end of ends) {
  const nearest = centres.reduce((best, centre) => {
    const distance = Math.hypot(centre.x - end.x, centre.y - end.y);
    return distance < best.distance ? { distance, centre } : best;
  }, { distance: Infinity, centre: null });
  if (nearest.distance > 1.5) findings.push({ kind: "rule_end_not_at_a_tick", distance_px: Math.round(nearest.distance * 10) / 10 });
}
// 4. The label's leader ends on the axis, not on a station box.
for (const leader of geometry.filter((line) => line.leader)) {
  if (!rule) break;
  const dxr = rule.x2 - rule.x1;
  const dyr = rule.y2 - rule.y1;
  const len = Math.max(1, Math.hypot(dxr, dyr));
  // ONE END IS ON THE RULE AND THE OTHER IS AT THE LABEL. The first version measured the leader's
  // start, which is the end that was always on the rule; the drawn frame had the OTHER end stopping
  // 99 px short of it, in the gap under a station box, with an arrowhead pointing at nothing.
  const near = (point) => Math.abs((point.x - rule.x1) * (-dyr / len) + (point.y - rule.y1) * (dxr / len));
  const startOn = near({ x: leader.x1, y: leader.y1 });
  const endOn = near({ x: leader.x2, y: leader.y2 });
  const touching = Math.min(startOn, endOn);
  if (touching > 3) {
    findings.push({ kind: "leader_does_not_touch_the_axis", distance_px: Math.round(touching * 10) / 10 });
  }
}

// 5. THE LEADER IN THE FRAME. A stroke that stops short, or one drawn at an opacity the ground eats,
// is invisible to an attribute read and plain in the pixels.
const paper = (() => {
  const counts = new Map();
  for (let y = 0; y < shot.height; y += 8) {
    for (let x = 0; x < shot.width; x += 8) {
      const at = (y * shot.width + x) * 4;
      const key = `${shot.pixels[at] >> 4},${shot.pixels[at + 1] >> 4},${shot.pixels[at + 2] >> 4}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  let best = null;
  let most = 0;
  for (const [key, count] of counts) if (count > most) { most = count; best = key; }
  return best.split(",").map((part) => Number(part) * 16 + 8);
})();
const inkNear = (x, y, radius = 2) => {
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const px = Math.round(x + dx);
      const py = Math.round(y + dy);
      if (px < 0 || py < 0 || px >= shot.width || py >= shot.height) continue;
      const at = (py * shot.width + px) * 4;
      if (
        Math.abs(shot.pixels[at] - paper[0]) > 24 ||
        Math.abs(shot.pixels[at + 1] - paper[1]) > 24 ||
        Math.abs(shot.pixels[at + 2] - paper[2]) > 24
      ) return true;
    }
  }
  return false;
};
for (const leader of geometry.filter((line) => line.leader)) {
  if (!rule) break;
  const length = Math.hypot(leader.x2 - leader.x1, leader.y2 - leader.y1);
  const steps = Math.max(8, Math.round(length / 2));
  let gaps = 0;
  for (let step = 1; step <= steps; step += 1) {
    const t = step / steps;
    const x = leader.x1 + (leader.x2 - leader.x1) * t;
    const y = leader.y1 + (leader.y2 - leader.y1) * t;
    if (!inkNear(x, y)) gaps += 1;
  }
  const gapShare = Math.round((gaps / steps) * 1000) / 1000;
  rows.push({ mark: "leader-stroke-in-frame", length_px: Math.round(length), sampled: steps, gaps, gap_share: gapShare });
  if (gapShare > 0.15) findings.push({ kind: "leader_stroke_broken_in_the_frame", gap_share: gapShare, gaps });
  // The far end sits on the rule: the rule's own stroke continues through that point, so ink is
  // present on the rule's line either side of it. A leader ending in open space has nothing there.
  const rdx = (rule.x2 - rule.x1) / Math.max(1, Math.hypot(rule.x2 - rule.x1, rule.y2 - rule.y1));
  const rdy = (rule.y2 - rule.y1) / Math.max(1, Math.hypot(rule.x2 - rule.x1, rule.y2 - rule.y1));
  const onRule = [10, 16, 22].every((distance) =>
    inkNear(leader.x2 + rdx * distance, leader.y2 + rdy * distance) ||
    inkNear(leader.x2 - rdx * distance, leader.y2 - rdy * distance),
  );
  rows.push({ mark: "leader-far-end-on-the-rule-in-frame", far_end: [Math.round(leader.x2), Math.round(leader.y2)], rule_continues: onRule });
  if (!onRule) findings.push({ kind: "leader_far_end_is_not_on_the_rule_in_the_frame", far_end: [Math.round(leader.x2), Math.round(leader.y2)] });
}

const report = { rule: rule ? { length_px: Math.round(Math.hypot(rule.x2 - rule.x1, rule.y2 - rule.y1)) } : null, paper, rows, findings };
if (reportPath) {
  const { writeFileSync } = await import("node:fs");
  writeFileSync(reportPath, JSON.stringify(report, null, 1));
}
console.log(JSON.stringify(report, null, 1));
process.exit(findings.length ? 1 : 0);
