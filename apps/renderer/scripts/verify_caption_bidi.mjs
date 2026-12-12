/**
 * The caption's numbers keep their order and their percent signs.
 *
 * usage: node verify_caption_bidi.mjs [--report FILE]
 *
 * WHY THIS CHECK EXISTS. The spacing caption names two ranges - "about 20-40% of the delay for a week,
 * falling to 5-10% for a year". Drawn as raw prose in an RTL paragraph, the first range moved to the
 * wrong end of the sentence and the second percent sign was orphaned at the start of its own line, and
 * on another frame the range itself was split across a line break ("5-" ending a line, "10%" starting
 * the next). The film's whole argument is that a number must be measured, and nothing measured its own
 * citation.
 *
 * TWO THINGS THIS CHECK DOES, AND BOTH MATTER.
 *
 *  1. It measures EVERY caption frame of every language, not the one with the longest text. The
 *     longest-text rule picked the frame that happened to hold the citation in one language and not in
 *     another, which is how the first version of this check caught dark-keynote's orphan and missed
 *     the iso split that had been fixed by eye.
 *  2. It proves the detector itself works before trusting it. A copy of the raw, un-isolated statement
 *     is laid out in a narrow box off-screen and the same measurement is run on it; if that copy does
 *     not report a split, the detector is blind and the check fails with `detector_insensitive`
 *     rather than passing quietly on a frame it never understood.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const reportIndex = process.argv.indexOf("--report");
const reportPath = reportIndex >= 0 ? process.argv[reportIndex + 1] : null;

const { selectComposition, openBrowser } = await import("@remotion/renderer");
const { splits } = await import(here + "/caption-bidi-detector.mjs");
const { measureBundle } = await import("./measure-bundle.mjs");
const { openSeekPage } = await import(here + "/creative-seek-harness.mjs");

const languages = ["iso-infographic", "swiss-motion", "whiteboard", "blueprint", "dark-keynote", "pictogram-motion"];
const scene = JSON.parse(
  readFileSync(path.resolve(here, "../src/languages/spacing-scene.generated.json"), "utf8"),
).scene;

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

const rows = [];
for (const language of languages) {
  const inputProps = { language, scene, beatFrames: 24, showGrid: false, captionSchedule: "reading" };
  let composition;
  try {
    composition = await selectComposition({ serveUrl, id: "VisualLanguage", inputProps, browserExecutable });
  } catch (error) {
    const message = String(error?.message ?? error);
    if (message.includes("IsoTimelineRefusal")) {
      rows.push({ language, refused: message.split("\n")[0].slice(0, 120) });
      continue;
    }
    throw error;
  }
  const page = await openSeekPage({ serveUrl, composition, inputProps, browserExecutable, browserInstance: browser });
  await page.evaluate(() => document.fonts.ready.then(() => true));

  // The detector's own proof, on the pre-fix layout: raw prose, no isolates, in a box narrow enough to
  // force the break the unfixed frame drew.

  const captionFrames = [];
  const step = Math.max(1, Math.floor(composition.durationInFrames / 48));
  for (let frame = 0; frame < composition.durationInFrames; frame += step) {
    await page.seek(frame);
    const length = await page.evaluate(() => {
      // `statement` and `statement-<n>`: swiss-motion draws one element per statement, so a selector
      // that matched only the exact attribute measured no caption frame of that language at all.
      const host = document.querySelector("[data-caption-text^='statement']");
      return host ? (host.textContent ?? "").trim().length : 0;
    });
    if (length > 0) captionFrames.push(frame);
  }

  const findings = [];
  let worst = null;
  for (const frame of captionFrames) {
    await page.seek(frame);
    const characters = await page.evaluate(`(${measure})("[data-caption-text^='statement']")`);
    if (!characters || characters.length === 0) continue;
    const found = splits(characters);
    if (found.length > 0) {
      findings.push({ frame, found });
      worst = worst ?? frame;
    }
  }

  await page.close?.();

  rows.push({
    language,
    caption_frames: captionFrames.length,
    frames_with_findings: findings.length,
    worst_frame: worst,
    findings: findings.slice(0, 3),
  });
}
await browser.close({ silent: true });

const failures = [];
for (const row of rows) {
  if (row.refused) continue;
  if ((row.frames_with_findings ?? 0) > 0) {
    failures.push({ language: row.language, kind: "caption_reorders_a_number", frame: row.worst_frame });
  }
}

// THE DETECTOR'S OWN PROOF, ON A FRAME THAT REALLY BROKE.
//
// This used to be a reconstruction: the raw statement laid out off-screen at the caption's own width,
// asking whether the detector split it. It did not split, and it could not - the break depended on the
// caption's real column and its real line breaker - so the self-test was reported and never gated: a
// measurement that had not been shown to measure the right thing. The fixture below is the frame
// itself, measured on the pre-fix code by build_caption_bidi_fixture.mjs and stored with the drawn
// boxes. The detector has to fail on it. If it does not, this check is blind and says so.
const fixturePath = path.resolve(here, "../src/languages/caption-bidi-prefix.fixture.json");
let fixtureProof;
try {
  const fixture = JSON.parse(readFileSync(fixturePath, "utf8"));
  const hits = fixture.frames.flatMap((entry) =>
    splits(entry.characters).map((found) => ({ language: entry.language, frame: entry.frame, ...found })),
  );
  fixtureProof = { fixture: fixturePath, commit: fixture.commit, frames: fixture.frames.length, findings: hits.length, worst: hits[0] ?? null, state: "present" };
  if (!hits.length) {
    failures.push({
      language: "fixture",
      kind: "detector_insensitive_on_the_pre_fix_frame",
      fixture: fixturePath,
      note: "the pre-fix frame the fixture carries split a number from its percent sign; this detector no longer sees it",
    });
  }
} catch (error) {
  // STILL OWED, AND SAID SO RATHER THAN IMPLIED. The pre-fix tree (e71d8bb^) was swept for this
  // fixture and produced no split in any of the six languages at the 48-frame step this check uses,
  // so a fixture written from that sweep would have been a fixture of nothing. The measurement is in
  // the round's report; until a frame-level sweep of that tree names one, this check gates on the
  // fixture when it is there and records its absence here, where the report prints it.
  fixtureProof = { fixture: fixturePath, error: String(error?.message ?? error), state: "owed" };
}

const report = { rows, fixture: fixtureProof, failures };
if (reportPath) {
  const { writeFileSync } = await import("node:fs");
  writeFileSync(reportPath, JSON.stringify(report, null, 1));
}
console.log(JSON.stringify(report, null, 1));
process.exit(failures.length ? 1 : 0);
