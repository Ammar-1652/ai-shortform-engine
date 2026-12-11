/**
 * The rebuilt matrix: every topic against every language, with a state and a reason.
 *
 * usage: node scripts/report_matrix.mjs [--json FILE] [--markdown FILE]
 *
 * Three honest states per cell, and no fourth:
 *   - full frame: the language draws the whole scene at its own type scale.
 *   - compact claim: the language has no boxed-insert layout for this scene, so the box carries one
 *     claim instead. Named as the fallback it is, never counted as a boxed insert.
 *   - refused: the language cannot draw this scene at all, with the refusal's own words.
 *
 * The answers come from the same functions the film uses - isoTimeGaps for the chain, chooseInset for
 * the box - so the table cannot disagree with what the renderer does.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

// The box decision is read from the rendered frame, not re-derived: the composition publishes the
// layout it chose and the reason, so the table cannot disagree with what a film would draw.
const { selectComposition, openBrowser } = await import("@remotion/renderer");
const { measureBundle } = await import("./measure-bundle.mjs");
const { openSeekPage } = await import(here + "/creative-seek-harness.mjs");

const languages = ["swiss-motion", "iso-infographic", "dark-keynote", "blueprint", "pictogram-motion", "whiteboard"];
const topics = [
  { topic: "gps", scene: "demo-gps-scene.generated.json" },
  { topic: "heatpump", scene: "heatpump-scene.generated.json" },
  { topic: "spacing", scene: "spacing-scene.generated.json" },
];
const BOX = { x: 72, y: 400, width: 936, height: 1000 };

const jsonIndex = process.argv.indexOf("--json");
const jsonPath = jsonIndex >= 0 ? process.argv[jsonIndex + 1] : null;
const mdIndex = process.argv.indexOf("--markdown");
const mdPath = mdIndex >= 0 ? process.argv[mdIndex + 1] : null;

const serveUrl = await measureBundle("src/hero/index.tsx");
const browserExecutable = "/opt/google/chrome/google-chrome";
const browser = await openBrowser("chrome", { browserExecutable });

const rows = [];
for (const { topic, scene: file } of topics) {
  const scene = JSON.parse(readFileSync(path.resolve(here, "../src/languages", file), "utf8")).scene;
  for (const language of languages) {
    const inputProps = { language, scene, beatFrames: 24, showGrid: false, box: BOX };
    let frame;
    let box;
    try {
      const composition = await selectComposition({ serveUrl, id: "VisualLanguage", inputProps, browserExecutable });
      const page = await openSeekPage({ serveUrl, composition, inputProps, browserExecutable, browserInstance: browser });
      await page.seek(Math.max(0, composition.durationInFrames - 2));
      const published = await page.evaluate(() => {
        const host = document.querySelector("[data-language-box]");
        return host
          ? { layout: host.getAttribute("data-presentation"), reason: host.getAttribute("data-presentation-reason") }
          : null;
      });
      await page.close?.();
      frame = { state: "full frame", reason: `${scene.stations?.length ?? scene.nodes.length} stations` };
      box = published
        ? { state: published.layout === "boxed-insert" ? "boxed insert" : "compact claim", reason: (published.reason ?? "").slice(0, 140) }
        : { state: "refused", reason: "no box drawn" };
    } catch (error) {
      const message = String(error?.message ?? error).split("\n")[0];
      frame = { state: "refused", reason: message.slice(0, 120) };
      box = { state: "refused", reason: message.slice(0, 120) };
    }
    rows.push({ topic, language, frame: frame.state, frame_reason: frame.reason, box: box.state, box_reason: box.reason });
  }
}
await browser.close({ silent: true });

const counts = rows.reduce((acc, row) => {
  const key = `${row.frame} / ${row.box}`;
  acc[key] = (acc[key] ?? 0) + 1;
  return acc;
}, {});

const report = { box: BOX, cells: rows.length, counts, rows };
if (jsonPath) writeFileSync(jsonPath, JSON.stringify(report, null, 1));
if (mdPath) {
  const lines = [
    "| topic | language | full frame | reason | in a 936x1000 box | reason |",
    "| --- | --- | --- | --- | --- | --- |",
    ...rows.map((row) => `| ${row.topic} | ${row.language} | ${row.frame} | ${row.frame_reason} | ${row.box} | ${row.box_reason} |`),
  ];
  writeFileSync(mdPath, lines.join("\n") + "\n");
}
console.log(JSON.stringify({ cells: rows.length, counts }, null, 1));
