// Harvest every drawn label's ink height into one table, keyed by the label's own string.
//
// A reserve standing in for a drawn label is the same mistake as a reserve standing in for a drawn
// advance: pictogram reserved 199 px below each row's centre for a label whose ink sat at 175.2,
// and nothing had ever compared the two. The table is keyed by the string rather than by a row or a
// scene, so a label that wraps differently gets its own number instead of inheriting an average.
//
// Usage: node apps/renderer/scripts/measure-label-ink.mjs <report.json>... > /tmp/label-ink.json
import { readFileSync } from "node:fs";

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error("usage: measure-label-ink.mjs <caption-report.json>...");
  process.exit(2);
}

/** @type {Map<string, Map<string, { height: number; width: number; scenes: Set<string> }>>} */
const table = new Map();
for (const file of files) {
  const report = JSON.parse(readFileSync(file, "utf8"));
  const language = report.language;
  if (!language) continue;
  if (!table.has(language)) table.set(language, new Map());
  const byText = table.get(language);
  const scene = file.replace(/^.*\/t18-[a-z-]+-/, "").replace(/\.json$/, "");
  for (const entry of report.measured ?? []) {
    for (const label of entry.label_boxes ?? []) {
      const box = label.box;
      if (!box || !label.text) continue;
      const height = Math.round((box.bottom - box.top) * 100) / 100;
      const width = Math.round((box.right - box.left) * 100) / 100;
      if (!(height > 0)) continue;
      const held = byText.get(label.text);
      if (!held || height > held.height) {
        byText.set(label.text, { height, width, scenes: new Set([...(held?.scenes ?? []), scene]) });
      } else {
        held.scenes.add(scene);
      }
    }
  }
}

const out = {};
for (const [language, byText] of [...table.entries()].sort()) {
  out[language] = {};
  for (const [text, held] of [...byText.entries()].sort()) {
    out[language][text] = { ink_height: held.height, ink_width: held.width, scenes: [...held.scenes].sort() };
  }
}
console.log(JSON.stringify(out, null, 2));
