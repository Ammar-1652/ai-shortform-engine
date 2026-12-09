/**
 * Every face the tokens declare must be a face this box can draw.
 *
 * The stacks used to open with "Archivo", "Inter", "Caveat" and "IBM Plex Mono", and not one of them
 * was installed anywhere in this pipeline: every Latin label on every frame has been drawing in the
 * fallback while the declaration named a face that was never present. A declaration nobody verifies
 * is the same defect as a gate nothing calls, so this reads the tokens, reads the box, and refuses
 * the difference. Downloads are out of scope for this round; naming the face that already draws is
 * not.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const source = readFileSync(path.resolve(here, "../src/languages/tokens.ts"), "utf8");

const declared = new Set();
for (const match of source.matchAll(/font(?:Latin|Arabic):\s*'([^']+)'/g)) {
  for (const family of match[1].split(",")) {
    const name = family.trim().replace(/^["']|["']$/g, "");
    if (!name) continue;
    // Generic families are the browser's own mapping, not a declared face: they are allowed as the
    // last resort, never as the thing that draws.
    if (["sans-serif", "serif", "monospace", "cursive", "fantasy", "system-ui"].includes(name)) continue;
    declared.add(name);
  }
}

const installed = new Set(
  execFileSync("fc-list", [":", "family"], { encoding: "utf8" })
    .split("\n")
    .flatMap((line) => line.split(","))
    .map((name) => name.trim())
    .filter(Boolean),
);

const missing = [...declared].filter((family) => !installed.has(family)).sort();
const report = { declared: [...declared].sort(), missing, installedFamilies: installed.size };
console.log(JSON.stringify(report, null, 1));
if (missing.length) {
  console.error(`\n${missing.length} declared face(s) are not on this box: ${missing.join(", ")}`);
  process.exit(1);
}
