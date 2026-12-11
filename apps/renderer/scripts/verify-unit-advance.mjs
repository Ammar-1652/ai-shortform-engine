/**
 * Check the unit-advance table back against the films.
 *
 * usage: node verify-unit-advance.mjs [TOLERANCE_PX]
 *
 * Every number in src/languages/unit-advance.generated.ts was measured off a drawn element. This walks
 * the eighteen films and compares the table to what each film lays out now, so the table cannot drift
 * from the frames it describes, and a string the table is missing is reported against the film that
 * draws it rather than falling quietly back to the floor.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const tolerance = Number(process.argv[2] ?? 1);
const here = path.dirname(fileURLToPath(import.meta.url));
const { UNIT_ADVANCE } = await import(path.resolve(here, "../src/languages/unit-advance.generated.ts")).catch(async () => {
  // Node cannot import TypeScript directly; read the module's numbers out of the source instead.
  const source = readFileSync(path.resolve(here, "../src/languages/unit-advance.generated.ts"), "utf8");
  // Keyed by (role, size, string): a width is only a width at a size and at a weight.
  const table = {};
  let language = null;
  let role = null;
  let size = null;
  for (const line of source.split("\n")) {
    const lang = line.match(/^  "([a-z-]+)": \{$/);
    if (lang) { language = lang[1]; table[language] = { numbers: {}, notes: {} }; role = null; size = null; continue; }
    const roleMatch = line.match(/^    (numbers|notes): \{$/);
    if (roleMatch && language) { role = roleMatch[1]; size = null; continue; }
    const sizeMatch = line.match(/^      "(\d+)": \{$/);
    if (sizeMatch && language && role) { size = sizeMatch[1]; table[language][role][size] = {}; continue; }
    const entry = line.match(/^        "(.*)": ([\d.]+),$/);
    if (entry && language && role && size) table[language][role][size][entry[1].replace(/\\"/g, '"')] = Number(entry[2]);
  }
  return { UNIT_ADVANCE: table };
});

const languages = ["swiss-motion", "iso-infographic", "dark-keynote", "blueprint", "pictogram-motion", "whiteboard"];
// Enumerated, not chosen: the hand-picked list of three left demo-scene unread for as long as this
// check has existed, and a scene this check does not read is a table entry nothing verifies.
// Fixtures are measured by the harvest so their strings have advances; they are not combinations.
// The list of them lives in scene-set.mjs with its reasons, not in this filter.
const { splitScenes } = await import("./scene-set.mjs");
const scenes = splitScenes(readdirSync(path.resolve(here, "../src/languages")).filter((name) => /-scene\.generated\.json$/.test(name)))
  .published.map((name) => name.replace(/-scene\.generated\.json$/, ""))
  .sort();
const { selectComposition, openBrowser } = await import("@remotion/renderer");
const { measureBundle } = await import("./measure-bundle.mjs");
const serveUrl = await measureBundle("src/hero/index.tsx");
const { openSeekPage } = await import(here + "/creative-seek-harness.mjs");
const browserExecutable = "/opt/google/chrome/google-chrome";
const browser = await openBrowser("chrome", { browserExecutable });

const findings = [];
// Combinations a language refused by rule: recorded, not measured.
const refused = [];
let checked = 0;
for (const language of languages) {
  for (const scene of scenes) {
    // Props built from the committed scene, not from a file in /tmp: a table generated or verified
    // from files git does not have cannot be reproduced by the next person.
    const sceneJson = JSON.parse(readFileSync(path.resolve(here, `../src/languages/${scene}-scene.generated.json`), "utf8"));
    const inputProps = { language, scene: sceneJson.scene, beatFrames: 24, showGrid: false };
    // A COMBINATION THE LANGUAGE REFUSES HAS NOTHING TO MEASURE. The isometric chain refuses a scene
    // whose stations carry no time (isoTimeline.ts), and the refusal fires in calculateMetadata, so
    // selectComposition throws before a frame exists. That is the language working: the combination
    // draws no numeral, so it contributes no row to the table. It is recorded as refused and named,
    // never swallowed - and only the timeline refusal may be caught here, so a real failure in any
    // other language still fails this check.
    let composition;
    try {
      composition = await selectComposition({ serveUrl, id: "VisualLanguage", inputProps, browserExecutable });
    } catch (error) {
      const message = String(error?.message ?? error);
      if (language === "iso-infographic" && message.includes("IsoTimelineRefusal")) {
        refused.push({ language, scene, reason: message.split("\n")[0].slice(0, 240) });
        continue;
      }
      throw error;
    }
    const page = await openSeekPage({ serveUrl, composition, inputProps, browserExecutable, browserInstance: browser });
    let rows = [];
    for (let frame = composition.durationInFrames - 1; frame >= 0 && !rows.length; frame -= 7) {
      await page.seek(frame);
      rows = await page.evaluate(() => {
        const out = [];
        document.querySelectorAll("[data-value-line]").forEach((line) => {
          // Every span on the line, not the first of each: a comparison row draws two numbers and two
          // sides, and taking one of each left half the drawn strings unverified.
          for (const [role, selector] of [
            ["notes", "[data-obstacle^='value-unit'],[data-obstacle^='value-side']"],
            ["numbers", "[data-obstacle^='value-number']"],
          ]) {
            for (const el of line.querySelectorAll(selector)) {
              const probe = el.cloneNode(true);
              probe.textContent = el.textContent;
              probe.style.position = "absolute";
              probe.style.left = "-9999px";
              probe.style.whiteSpace = "nowrap";
              el.parentElement.appendChild(probe);
              const width = Math.round(probe.getBoundingClientRect().width * 100) / 100;
              probe.remove();
              out.push({ role, text: el.textContent, size: Math.round(parseFloat(getComputedStyle(el).fontSize)), drawn: width });
            }
          }
        });
        return out;
      });
    }
    for (const row of rows) {
      checked += 1;
      const recorded = UNIT_ADVANCE[language]?.[row.role]?.[String(row.size)]?.[row.text];
      if (recorded === undefined) findings.push({ language, scene, ...row, recorded: null, delta: null, kind: "missing_from_table" });
      else if (Math.abs(recorded - row.drawn) > tolerance) findings.push({ language, scene, ...row, recorded, delta: Math.round((row.drawn - recorded) * 100) / 100, kind: "table_disagrees_with_film" });
    }
    await page.close?.();
  }
}
await browser.close({ silent: true });
console.log(JSON.stringify({ checked, tolerance, findings, refused }, null, 1));
process.exit(findings.length ? 1 : 0);
