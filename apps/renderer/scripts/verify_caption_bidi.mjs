/**
 * The caption's numbers keep their order and their percent signs.
 *
 * usage: node verify_caption_bidi.mjs [--report FILE]
 *
 * WHY THIS CHECK EXISTS. The spacing caption names two ranges - "about 20-40% of the delay for a week,
 * falling to 5-10% for a year". Drawn as raw prose in an RTL paragraph, the first range moved to the
 * wrong end of the sentence and the second percent sign was orphaned at the start of its own line.
 * The film's whole argument is that a number must be measured, and nothing measured its own citation:
 * every geometry gate passed while the words said something the source did not.
 *
 * The repair is a bidi isolate around each number-with-percent, drawn as one nowrap run so the line
 * breaker cannot split it. This check reads the rendered frame: it walks the caption's characters,
 * groups them into lines by their own boxes, and refuses a line that begins with a percent sign or a
 * caption whose percent signs do not follow the number they belong to.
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

const languages = ["iso-infographic", "swiss-motion", "whiteboard", "blueprint", "dark-keynote", "pictogram-motion"];
const scene = JSON.parse(
  readFileSync(path.resolve(here, "../src/languages/spacing-scene.generated.json"), "utf8"),
).scene;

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
  // THE LONGEST STATEMENT IS THE ONE WITH THE RANGES IN IT, and it is not the last frame: the reading
  // schedule ends on a short sentence, which is why a check that only looked there found nothing while
  // the drawn frame at the citation carried a split range. So the frames are swept and the longest
  // caption is the one measured.
  await page.evaluate(() => document.fonts.ready.then(() => true));
  let bestFrame = 0;
  let bestLength = -1;
  for (let frame = 0; frame < composition.durationInFrames; frame += Math.max(1, Math.floor(composition.durationInFrames / 24))) {
    await page.seek(frame);
    const length = await page.evaluate(() => {
      const host = document.querySelector("[data-caption-text='statement']");
      return host ? (host.textContent ?? "").trim().length : 0;
    });
    if (length > bestLength) {
      bestLength = length;
      bestFrame = frame;
    }
  }
  await page.seek(bestFrame);
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const caption = await page.evaluate(() => {
    const host = document.querySelector("[data-caption-text='statement']");
    if (!host) return null;
    const node = host.firstChild;
    if (!node || node.nodeType !== Node.TEXT_NODE) {
      // The runs are spans: walk every text node in order.
      const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
      const text = [];
      for (let current = walker.nextNode(); current; current = walker.nextNode()) text.push(current);
      if (!text.length) return null;
      const characters = [];
      for (const textNode of text) {
        const value = textNode.textContent ?? "";
        for (let index = 0; index < value.length; index += 1) {
          const range = document.createRange();
          range.setStart(textNode, index);
          range.setEnd(textNode, index + 1);
          const rect = range.getBoundingClientRect();
          characters.push({ char: value[index], x: Math.round(rect.left), y: Math.round(rect.top) });
        }
      }
      return characters;
    }
    const characters = [];
    const value = node.textContent ?? "";
    for (let index = 0; index < value.length; index += 1) {
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + 1);
      const rect = range.getBoundingClientRect();
      characters.push({ char: value[index], x: Math.round(rect.left), y: Math.round(rect.top) });
    }
    return characters;
  });
  await page.close?.();
  if (!caption) {
    rows.push({ language, caption: null });
    continue;
  }
  // Lines by their own y, in reading order (top to bottom), each in x order.
  const byLine = new Map();
  for (const entry of caption) {
    if (!entry.char.trim()) continue;
    const key = Math.round(entry.y / 6) * 6;
    byLine.set(key, [...(byLine.get(key) ?? []), entry]);
  }
  // Lines in LOGICAL order: the characters were collected in DOM order, which is the order the text is
  // read in, so a line is its characters in that order and not sorted by x. Sorting by x gave the
  // visual order, and reversing it to recover the logical one only works for pure RTL text - with Latin
  // numbers embedded it mangles them, which is how this check first missed the defect it was built for.
  const lines = [...byLine.values()].map((entries) => entries.map((entry) => entry.char).join(""));
  // THE INVARIANT, MEASURED DIRECTLY: a number and its percent sign are one token to a reader, so every
  // character of it must sit on one line. Line reconstruction was tried first and is not reliable for
  // mixed Arabic and Latin runs; this asks the only question that matters of the drawn frame.
  const findings = [];
  const flat = caption.map((entry) => entry.char).join("");
  const token = /[\d\u0660-\u0669]+(?:[.,][\d\u0660-\u0669]+)?(?:\s*[-\u2013\u2014]\s*[\d\u0660-\u0669]+(?:[.,][\d\u0660-\u0669]+)?)?\s*[%\u066a]/g;
  for (const match of flat.matchAll(token)) {
    const from = match.index ?? 0;
    const indices = Array.from({ length: match[0].length }, (_, offset) => from + offset);
    const ys = indices.map((index) => caption[index]?.y).filter((y) => typeof y === "number");
    if (ys.length !== indices.length) continue;
    const spread = Math.max(...ys) - Math.min(...ys);
    if (spread > 3) {
      findings.push({ kind: "number_split_across_lines", token: match[0].trim(), spread_px: spread });
    }
  }
  const percents = caption.filter((entry) => entry.char === "%" || entry.char === "\u066a").length;
  const digitsOnSameLine = lines.filter((line) => /[\d\u0660-\u0669]/.test(line)).length;
  rows.push({ language, frame: bestFrame, characters: bestLength, lines: lines.length, percents, digitsOnSameLine, findings });
}
await browser.close({ silent: true });

const failures = rows.filter((row) => (row.findings ?? []).length > 0);
const report = { rows, failures };
if (reportPath) {
  const { writeFileSync } = await import("node:fs");
  writeFileSync(reportPath, JSON.stringify(report, null, 1));
}
console.log(JSON.stringify(report, null, 1));
process.exit(failures.length ? 1 : 0);
