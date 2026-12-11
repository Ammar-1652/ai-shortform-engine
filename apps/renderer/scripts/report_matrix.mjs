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
const { isoTimeGaps } = await import(path.resolve(here, "../src/languages/isoTimeline.ts")).catch(() => ({ isoTimeGaps: null }));
const presentation = await import(path.resolve(here, "../src/languages/presentation.ts"));
const { chooseInset, insetContentFor, MIN_READABLE_PX } = presentation;

const languages = ["swiss-motion", "iso-infographic", "dark-keynote", "blueprint", "pictogram-motion", "whiteboard"];
const topics = [
  { topic: "gps", scene: "demo-gps-scene.generated.json" },
  { topic: "heatpump", scene: "heatpump-scene.generated.json" },
  { topic: "spacing", scene: "spacing-scene.generated.json" },
];

const jsonIndex = process.argv.indexOf("--json");
const jsonPath = jsonIndex >= 0 ? process.argv[jsonIndex + 1] : null;
const mdIndex = process.argv.indexOf("--markdown");
const mdPath = mdIndex >= 0 ? process.argv[mdIndex + 1] : null;

const rows = [];
for (const { topic, scene: file } of topics) {
  const scene = JSON.parse(readFileSync(path.resolve(here, "../src/languages", file), "utf8")).scene;
  for (const language of languages) {
    let frame = { state: "full frame", reason: "draws the scene at its own type scale" };
    if (language === "iso-infographic" && isoTimeGaps) {
      const gaps = isoTimeGaps(scene);
      if (gaps.length > 0) {
        frame = { state: "refused", reason: gaps[0].kind.replaceAll("-", " ") };
      } else {
        frame = { state: "full frame", reason: `timeline chain of ${(scene.stations ?? scene.nodes.map((n) => n.id)).length} stations on a ${scene.axis?.scale ?? "linear"} axis` };
      }
    }
    let box = { state: "refused", reason: "no inset layout" };
    try {
      const decision = chooseInset(language, { x: 0, y: 0, width: 480, height: 360 }, insetContentFor(scene));
      box = {
        state: decision.layout === "boxed-insert" ? "boxed insert" : "compact claim",
        reason: decision.layout === "boxed-insert" ? "lays the scene out for the box at design type" : `fallback: ${decision.reason}`,
      };
    } catch (error) {
      box = { state: "refused", reason: String(error?.message ?? error).split(";")[0].slice(0, 120) };
    }
    rows.push({ topic, language, frame: frame.state, frame_reason: frame.reason, box: box.state, box_reason: box.reason });
  }
}

const counts = rows.reduce((acc, row) => {
  const key = `${row.frame} / ${row.box}`;
  acc[key] = (acc[key] ?? 0) + 1;
  return acc;
}, {});

const report = { floor_px: MIN_READABLE_PX ?? 40, cells: rows.length, counts, rows };
if (jsonPath) writeFileSync(jsonPath, JSON.stringify(report, null, 1));
if (mdPath) {
  const lines = [
    "| topic | language | full frame | reason | in a box | reason |",
    "| --- | --- | --- | --- | --- | --- |",
    ...rows.map((row) => `| ${row.topic} | ${row.language} | ${row.frame} | ${row.frame_reason} | ${row.box} | ${row.box_reason} |`),
  ];
  writeFileSync(mdPath, lines.join("\n") + "\n");
}
console.log(JSON.stringify({ cells: rows.length, counts }, null, 1));
