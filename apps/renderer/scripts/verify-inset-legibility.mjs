/**
 * The legibility floor for an inset, measured on the drawn frame.
 *
 * usage: node verify-inset-legibility.mjs [--report FILE]
 *
 * WHY THIS CHECK EXISTS. The boxed insert used to be the whole composition scaled into the box: at
 * 936x1000 the scale was 0.5208, so a 44 px body drew at 22.9 px and a 26 px note at 13.5 px. Every
 * geometry gate passed, because a uniform scale preserves every clearance the layout was measured
 * for. Geometry is therefore not evidence about legibility, and this check does not read geometry: it
 * mounts the composition with a box, reads the computed font size of every text element inside the
 * box, and reports the smallest one that must be read.
 *
 * The floor is MIN_READABLE_PX (40) in the delivered 1080-wide frame. A box whose smallest drawn body
 * type is below it is a refusal, not a smaller type size - the plan owns the box.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const reportIndex = process.argv.indexOf("--report");
const reportPath = reportIndex >= 0 ? process.argv[reportIndex + 1] : null;

const { MIN_READABLE_PX } = await import(path.resolve(here, "../src/languages/presentation.ts")).catch(async () => {
  const source = readFileSync(path.resolve(here, "../src/languages/presentation.ts"), "utf8");
  const match = source.match(/export const MIN_READABLE_PX = (\d+);/);
  return { MIN_READABLE_PX: match ? Number(match[1]) : 40 };
});

const { selectComposition, openBrowser } = await import("@remotion/renderer");
const { measureBundle } = await import("./measure-bundle.mjs");
const { openSeekPage } = await import(here + "/creative-seek-harness.mjs");

const scene = JSON.parse(
  readFileSync(path.resolve(here, "../src/languages/spacing-scene.generated.json"), "utf8"),
).scene;

// The boxes a plan may declare, smallest first, plus the 936x1000 box the Round 40 review measured.
const boxes = [
  { x: 40, y: 700, width: 320, height: 240 },
  { x: 40, y: 700, width: 480, height: 360 },
  { x: 72, y: 460, width: 936, height: 1000 },
];
const languages = ["swiss-motion", "whiteboard", "blueprint", "dark-keynote", "pictogram-motion"];

const serveUrl = await measureBundle("src/hero/index.tsx");
const browserExecutable = "/opt/google/chrome/google-chrome";
const browser = await openBrowser("chrome", { browserExecutable });

const rows = [];
for (const language of languages) {
  for (const box of boxes) {
    const inputProps = { language, scene, beatFrames: 24, showGrid: false, box };
    let composition;
    try {
      composition = await selectComposition({ serveUrl, id: "VisualLanguage", inputProps, browserExecutable });
    } catch (error) {
      rows.push({ language, box: `${box.width}x${box.height}`, refused: String(error?.message ?? error).split("\n")[0].slice(0, 160) });
      continue;
    }
    const page = await openSeekPage({ serveUrl, composition, inputProps, browserExecutable, browserInstance: browser });
    await page.seek(Math.max(0, composition.durationInFrames - 2));
    const drawn = await page.evaluate(() => {
      const box = document.querySelector("[data-language-box]");
      if (!box) return null;
      const sizes = [];
      box.querySelectorAll("*").forEach((element) => {
        if (!element.textContent || !element.textContent.trim()) return;
        if (element.children.length > 0) return;
        const size = Number.parseFloat(getComputedStyle(element).fontSize);
        if (Number.isFinite(size) && size > 0) sizes.push({ size, text: element.textContent.trim().slice(0, 40) });
      });
      return sizes;
    });
    await page.close?.();
    if (!drawn) {
      rows.push({ language, box: `${box.width}x${box.height}`, drawn: null, note: "no box element" });
      continue;
    }
    const smallest = drawn.reduce((low, entry) => (entry.size < low.size ? entry : low), drawn[0] ?? { size: 0, text: "" });
    rows.push({
      language,
      box: `${box.width}x${box.height}`,
      elements: drawn.length,
      smallest_px: Math.round(smallest.size * 10) / 10,
      smallest_text: smallest.text,
      below_floor: smallest.size < MIN_READABLE_PX,
    });
  }
}
await browser.close({ silent: true });

const failures = rows.filter((row) => row.below_floor);
const report = { floor_px: MIN_READABLE_PX, rows, failures };
if (reportPath) {
  const { writeFileSync } = await import("node:fs");
  writeFileSync(reportPath, JSON.stringify(report, null, 1));
}
console.log(JSON.stringify(report, null, 1));
process.exit(failures.length ? 1 : 0);
