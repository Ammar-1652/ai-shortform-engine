/**
 * Measure the pre-fix caption frame, so the bidi check has a frame it is known to fail on.
 *
 * usage: node build_caption_bidi_fixture.mjs OUT_JSON [--commit <sha>]
 *
 * WHY A FIXTURE AND NOT A RECONSTRUCTION. The check's own self-test drew the raw statement into a
 * box off-screen and asked the detector whether it split. It did not split, and it could not: the
 * break depended on the caption's real column, its real line breaker and the runs around it, not on
 * the text in a box of about the right width. A reconstruction that does not reproduce the defect
 * proves nothing about the detector, which is why that self-test was reported and never gated.
 *
 * So this script measures the frame itself, on the code as it was before the fix: it is run from a
 * checkout of the commit BEFORE `captions: a number and its percent sign are one run`, renders every
 * caption frame of every language, and writes the characters of each frame that the detector flags,
 * with the boxes the renderer drew. The fixture is that measurement, not a drawing of one.
 *
 * The written file is data only. `verify_caption_bidi.mjs` runs its own detector over it and fails if
 * the detector finds nothing, so the fixture proves the detector can fail - on a frame that really
 * did.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = process.argv[2];
if (!out) throw new Error("usage: build_caption_bidi_fixture.mjs OUT_JSON [--commit SHA]");
const commitIndex = process.argv.indexOf("--commit");
const commit = commitIndex >= 0 ? process.argv[commitIndex + 1] : "unknown";

const { selectComposition, openBrowser } = await import("@remotion/renderer");
const { measureBundle } = await import("./measure-bundle.mjs");
const { openSeekPage } = await import(here + "/creative-seek-harness.mjs");
const { splits } = await import(here + "/caption-bidi-detector.mjs");

const languages = ["iso-infographic", "swiss-motion", "whiteboard", "blueprint", "dark-keynote", "pictogram-motion"];
const scene = JSON.parse(readFileSync(path.resolve(here, "../src/languages/spacing-scene.generated.json"), "utf8")).scene;

/** The measurement, run inside the page: characters in DOM order with their own boxes. */
const measure = `(selector) => {
  const host = document.querySelector(selector);
  if (!host) return null;
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  const characters = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const value = node.textContent ?? "";
    for (let index = 0; index < value.length; index += 1) {
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + 1);
      const rect = range.getBoundingClientRect();
      characters.push({ char: value[index], y: Math.round(rect.top), h: Math.round(rect.height) });
    }
  }
  return characters;
}`;

const serveUrl = await measureBundle("src/hero/index.tsx");
const browserExecutable = "/opt/google/chrome/google-chrome";
const browser = await openBrowser("chrome", { browserExecutable });

const frames = [];
for (const language of languages) {
  const inputProps = { language, scene, beatFrames: 24, showGrid: false, captionSchedule: "reading" };
  let composition;
  try {
    composition = await selectComposition({ serveUrl, id: "VisualLanguage", inputProps, browserExecutable });
  } catch (error) {
    console.log(JSON.stringify({ language, skipped: String(error?.message ?? error).split("\n")[0].slice(0, 120) }));
    continue;
  }
  const page = await openSeekPage({ serveUrl, composition, inputProps, browserExecutable, browserInstance: browser });
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const step = Math.max(1, Math.floor(composition.durationInFrames / 48));
  let flagged = 0;
  for (let frame = 0; frame < composition.durationInFrames; frame += step) {
    await page.seek(frame);
    const selector = language === "swiss-motion" ? "[data-caption-text^='statement-']" : "[data-caption-text='statement']";
    const characters = await page.evaluate(`(${measure})(${JSON.stringify(selector)})`);
    if (!characters || !characters.length) continue;
    const found = splits(characters);
    if (!found.length) continue;
    flagged += 1;
    frames.push({
      language,
      frame,
      caption_selector: selector,
      text: characters.map((entry) => entry.char).join(""),
      characters,
      findings: found,
    });
  }
  console.log(JSON.stringify({ language, caption_frames_flagged: flagged, duration: composition.durationInFrames }));
  await page.close?.();
}
await browser.close({ silent: true });

if (!frames.length) {
  throw new Error(
    "no pre-fix caption frame reproduces a split: this checkout is not the pre-fix code, or the detector is blind. " +
      "A fixture written here would be a fixture of nothing.",
  );
}
// The worst frame first: the one whose token spread is largest is the clearest evidence.
frames.sort((a, b) => Math.max(...b.findings.map((f) => f.spread_px)) - Math.max(...a.findings.map((f) => f.spread_px)));
writeFileSync(
  out,
  JSON.stringify(
    {
      note:
        "Characters and drawn boxes measured from the pre-fix caption frames, one entry per frame the detector flags. " +
        "Written by apps/renderer/scripts/build_caption_bidi_fixture.mjs from a checkout of the commit before the caption fix; " +
        "do not hand-edit. verify_caption_bidi.mjs runs its own detector over this file and fails if it finds nothing, " +
        "so the file is the proof that the detector can fail on a frame that really broke.",
      commit,
      scene: "spacing-scene.generated.json",
      frames,
    },
    null,
    1,
  ),
  "utf8",
);
console.log(JSON.stringify({ wrote: out, frames: frames.length, languages: [...new Set(frames.map((entry) => entry.language))] }));
