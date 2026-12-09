/** A receipt, not an anecdote: render the value block with the face the tree declares, render it again
 *  with the face the tree used to declare, diff the two, and print the count, the bounding box and the
 *  hash of each render.
 *
 *  Why it exists: the earlier version of this claim lived as two PNGs on disk, and by the time anyone
 *  asked, the pair was identical and the number could not be reproduced. A pixel claim that cannot be
 *  re-run is a story. So this script patches the Latin stack back to the pre-change face, renders,
 *  restores the tree, renders again, and prints what differs. It restores in a finally block, because a
 *  receipt script that can leave the tree edited is a worse defect than the one it is measuring.
 *
 *  Usage: node scripts/face-receipt.mjs [language] [frameFraction]
 */
import { readFileSync, writeFileSync, copyFileSync, mkdtempSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { selectComposition, openBrowser, renderStill } from "@remotion/renderer";
import { decodePng } from "./png-pixels.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const tokensPath = path.resolve(here, "../src/languages/tokens.ts");
const browserExecutable = "/opt/google/chrome/google-chrome";
const language = process.argv[2] ?? "whiteboard";
const fraction = Number(process.argv[3] ?? 0.9);

const { measureBundle } = await import("./measure-bundle.mjs");
const scene = JSON.parse(readFileSync(path.resolve(here, "../src/languages/spacing-scene.generated.json"), "utf8")).scene;
const inputProps = { language, scene, beatFrames: 24, showGrid: false };
const work = mkdtempSync(path.join(tmpdir(), "face-receipt-"));
const original = readFileSync(tokensPath, "utf8");

async function shoot(name) {
  const serveUrl = await measureBundle("src/hero/index.tsx");
  const composition = await selectComposition({ serveUrl, id: "VisualLanguage", inputProps, browserExecutable });
  const frame = Math.max(0, Math.floor(composition.durationInFrames * fraction));
  const output = path.join(work, `${name}.png`);
  await renderStill({ composition, serveUrl, output, inputProps, imageFormat: "png", frame, scale: 1, browserExecutable, overwrite: true });
  const bytes = readFileSync(output);
  return { output, frame, bytes, sha256: createHash("sha256").update(bytes).digest("hex") };
}

let after;
let before;
try {
  after = await shoot("after");
  // The face the tree drew before the change: the Latin stack resolved to Liberation Serif on this box.
  const patched = original.replace(/(fontLatin: )'[^']*'/g, `$1'"Liberation Serif", serif'`);
  if (patched === original) throw new Error("tokens.ts has no quoted fontLatin stack to patch");
  writeFileSync(tokensPath, patched, "utf8");
  before = await shoot("before");
} finally {
  writeFileSync(tokensPath, original, "utf8");
}

const a = decodePng(after.bytes);
const b = decodePng(before.bytes);
if (a.width !== b.width || a.height !== b.height) throw new Error("the two renders are different sizes");
const ch = a.pixels.length / (a.width * a.height);
let changed = 0;
let minX = a.width, minY = a.height, maxX = -1, maxY = -1;
for (let p = 0; p < a.width * a.height; p++) {
  let differs = false;
  for (let c = 0; c < ch; c++) if (Math.abs(a.pixels[p * ch + c] - b.pixels[p * ch + c]) > 2) { differs = true; break; }
  if (!differs) continue;
  changed += 1;
  const x = p % a.width, y = Math.floor(p / a.width);
  if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
}
console.log(JSON.stringify({
  language,
  frame: after.frame,
  declaredFace: after.sha256,
  previousFace: before.sha256,
  changedPixels: changed,
  boundingBox: changed ? [minX, minY, maxX - minX + 1, maxY - minY + 1] : null,
  files: { declared: after.output, previous: before.output },
}, null, 1));
