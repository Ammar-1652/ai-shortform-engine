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

const geometry = await page.evaluate(() => {
  const lines = [...document.querySelectorAll("svg line")].map((line) => ({
    x1: Number(line.getAttribute("x1")),
    y1: Number(line.getAttribute("y1")),
    x2: Number(line.getAttribute("x2")),
    y2: Number(line.getAttribute("y2")),
    start: line.hasAttribute("data-axis-start"),
    tick: line.hasAttribute("data-axis-tick"),
    rule: line.hasAttribute("data-axis-rule"),
  }));
  return lines;
});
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
    if (offset > 2) findings.push({ kind: "tick_off_the_rule", mark: line.start ? "axis-start" : "station-tick", offset_px: Math.round(offset * 10) / 10 });
    // INSIDE THE SAFE AREA, not merely inside the canvas. The axis-start tick was centred on the rule's
    // first point at x=2, so most of it was drawn outside the picture and what survived was a two-pixel
    // speck in the corner. The measurement that missed it checked the drawing and not the frame.
    const SAFE = 72;
    for (const [x, y] of [[line.x1, line.y1], [line.x2, line.y2]]) {
      if (x < SAFE || x > 1080 - SAFE || y < SAFE || y > 1920 - SAFE) {
        findings.push({ kind: "axis_stroke_outside_safe_area", mark: line.start ? "axis-start" : "station-tick", x: Math.round(x), y: Math.round(y) });
      }
    }
    if (angleOffPerpendicular > 6) findings.push({ kind: "tick_not_perpendicular", mark: line.start ? "axis-start" : "station-tick", degrees: Math.round(angleOffPerpendicular * 10) / 10 });
  }
}

const report = { rule: rule ? { length_px: Math.round(Math.hypot(rule.x2 - rule.x1, rule.y2 - rule.y1)) } : null, rows, findings };
if (reportPath) {
  const { writeFileSync } = await import("node:fs");
  writeFileSync(reportPath, JSON.stringify(report, null, 1));
}
console.log(JSON.stringify(report, null, 1));
process.exit(findings.length ? 1 : 0);
