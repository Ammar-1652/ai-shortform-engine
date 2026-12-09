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
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const tolerance = Number(process.argv[2] ?? 1);
const here = path.dirname(fileURLToPath(import.meta.url));
const { UNIT_ADVANCE } = await import(path.resolve(here, "../src/languages/unit-advance.generated.ts")).catch(async () => {
  // Node cannot import TypeScript directly; read the module's numbers out of the source instead.
  const source = readFileSync(path.resolve(here, "../src/languages/unit-advance.generated.ts"), "utf8");
  const table = {};
  let language = null;
  for (const line of source.split("\n")) {
    const lang = line.match(/^  "([a-z-]+)": \{$/);
    if (lang) { language = lang[1]; table[language] = { size: 0, widths: {} }; continue; }
    const entry = line.match(/^      "(.*)": ([\d.]+),$/);
    if (entry && language) table[language].widths[entry[1].replace(/\\"/g, '"')] = Number(entry[2]);
  }
  return { UNIT_ADVANCE: table };
});

const languages = ["swiss-motion", "iso-infographic", "dark-keynote", "blueprint", "pictogram-motion", "whiteboard"];
const scenes = ["spacing", "heatpump", "demo-gps"];
const [{ bundle }, { selectComposition, openBrowser }] = await Promise.all([import("@remotion/bundler"), import("@remotion/renderer")]);
const serveUrl = await bundle({
  entryPoint: path.resolve(here, "../src/hero/index.tsx"),
  onProgress: () => {},
  webpackOverride: (config) => {
    config.resolve = config.resolve ?? {};
    config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return config;
  },
  enableCaching: false,
});
const { openSeekPage } = await import(here + "/creative-seek-harness.mjs");
const browserExecutable = "/opt/google/chrome/google-chrome";
const browser = await openBrowser("chrome", { browserExecutable });

const findings = [];
let checked = 0;
for (const language of languages) {
  for (const scene of scenes) {
    const inputProps = JSON.parse(readFileSync(`/tmp/probe/t18-${language}-${scene}.json`, "utf8"));
    const composition = await selectComposition({ serveUrl, id: "VisualLanguage", inputProps, browserExecutable });
    const page = await openSeekPage({ serveUrl, composition, inputProps, browserExecutable, browserInstance: browser });
    let rows = [];
    for (let frame = composition.durationInFrames - 1; frame >= 0 && !rows.length; frame -= 7) {
      await page.seek(frame);
      rows = await page.evaluate(() => {
        const out = [];
        document.querySelectorAll("[data-value-line]").forEach((line) => {
          for (const [cls, selector] of [["unit", "[data-obstacle^='value-unit']"], ["number", "[data-obstacle^='value-number']"], ["side", "[data-obstacle^='value-side']"]]) {
            const el = line.querySelector(selector);
            if (!el) continue;
            const probe = el.cloneNode(true);
            probe.textContent = el.textContent;
            probe.style.position = "absolute";
            probe.style.left = "-9999px";
            probe.style.whiteSpace = "nowrap";
            el.parentElement.appendChild(probe);
            const width = Math.round(probe.getBoundingClientRect().width * 100) / 100;
            probe.remove();
            out.push({ cls, text: el.textContent, drawn: width });
          }
        });
        return out;
      });
    }
    for (const row of rows) {
      checked += 1;
      const recorded = UNIT_ADVANCE[language]?.widths?.[row.text];
      if (recorded === undefined) findings.push({ language, scene, ...row, recorded: null, delta: null, kind: "missing_from_table" });
      else if (Math.abs(recorded - row.drawn) > tolerance) findings.push({ language, scene, ...row, recorded, delta: Math.round((row.drawn - recorded) * 100) / 100, kind: "table_disagrees_with_film" });
    }
    await page.close?.();
  }
}
await browser.close({ silent: true });
console.log(JSON.stringify({ checked, tolerance, findings }, null, 1));
process.exit(findings.length ? 1 : 0);
