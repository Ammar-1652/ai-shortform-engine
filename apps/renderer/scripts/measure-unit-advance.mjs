/**
 * Record each unit string's drawn advance, the width the line had for it, and the lines it took.
 *
 * usage: node measure-unit-advance.mjs OUT_TS [--triples OUT_JSON]
 *
 * The numbers are read off the element the app itself laid out, on the film that draws it, so the
 * face cannot be wrong: it is the face that drew the string. A probe span imitating the element
 * measured 114.02 px for a string the frames drew at 122.78, because it resolved the fallback face.
 *
 * The four outcomes per row are: fits and one line, fits and wraps, exceeds and wraps, exceeds and
 * one line. Only the last is a defect, and it is an overflow in the film rather than a case for the
 * prediction to absorb.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const out = args[0];
const triplesPath = args[1] === "--triples" ? args[2] : null;
if (!out) throw new Error("usage: measure-unit-advance.mjs OUT_TS [--triples OUT_JSON]");

const here = path.dirname(fileURLToPath(import.meta.url));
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

// Every string valueLineHeight can ask for: the numbers as the film draws them (with their bidi
// isolates), the units in both languages of the sheet, the sides, and the sides' words. A table built
// only from the settled frame missed "\u206636.7\u2069" on the swiss-motion film, and the hard error
// caught it on the first render.
const sceneStrings = new Set();
for (const scene of scenes) {
  const json = JSON.parse(readFileSync(path.resolve(here, `../src/languages/${scene}-scene.generated.json`), "utf8"));
  for (const node of json.scene.nodes ?? []) {
    const quantity = node.quantity;
    if (!quantity) continue;
    for (const key of ["unit", "unit_ar"]) if (quantity[key]) sceneStrings.add(quantity[key]);
    const rows = quantity.rows ?? [];
    for (const row of rows) {
      if (row.side) { sceneStrings.add(row.side); row.side.split(/\s+/).filter(Boolean).forEach((word) => sceneStrings.add(word)); }
    }
  }
}
const triples = [];
const table = {};
for (const language of languages) {
  for (const scene of scenes) {
    const inputProps = JSON.parse(readFileSync(`/tmp/probe/t18-${language}-${scene}.json`, "utf8"));
    const composition = await selectComposition({ serveUrl, id: "VisualLanguage", inputProps, browserExecutable });
    const page = await openSeekPage({ serveUrl, composition, inputProps, browserExecutable, browserInstance: browser });
    // The numbers are harvested from the frames themselves, once per beat: they are the strings the
    // film draws, including the ones that only appear mid-film, and the table is meant to cover every
    // string the renderer can ask about rather than the ones that happen to be on the last frame.
    const numberTexts = new Set();
    const noteTexts = new Set();
    for (let frame = 0; frame < composition.durationInFrames; frame += 19) {
      await page.seek(frame);
      const found = await page.evaluate(() => {
        const numbers = [...document.querySelectorAll("[data-obstacle^='value-number']")].map((el) => el.textContent).filter(Boolean);
        const notes = [...document.querySelectorAll("[data-obstacle^='value-unit'],[data-obstacle^='value-side']")].map((el) => el.textContent).filter(Boolean);
        return { numbers, notes };
      });
      found.numbers.forEach((text) => numberTexts.add(text));
      found.notes.forEach((text) => {
        noteTexts.add(text);
        text.split(/\s+/).filter(Boolean).forEach((word) => noteTexts.add(word));
      });
    }
    let rows = [];
    let frameAt = null;
    for (let frame = composition.durationInFrames - 1; frame >= 0 && !rows.length; frame -= 7) {
      await page.seek(frame);
      frameAt = frame;
      rows = await page.evaluate(() => {
        const out = [];
        document.querySelectorAll("[data-value-line]").forEach((line) => {
          const unit = line.querySelector("[data-obstacle^='value-unit']");
          const number = line.querySelector("[data-obstacle^='value-number']");
          const side = line.querySelector("[data-obstacle^='value-side']");
          if (!unit || !number) return;
          const cs = getComputedStyle(unit);
          const lineHeight = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.08;
          const box = (el) => {
            if (!el) return null;
            const style = getComputedStyle(el);
            const lh = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.08;
            const rect = el.getBoundingClientRect();
            // The advance is the text's own laid-out width, which is what the wrap is decided on; a
            // wrapped element's rect is the column, not the string.
            // The natural advance is the width the string takes on one line, which is what the wrap is
            // decided on: a wrapped element's own rect is the column it was given, not the string. It
            // is read by cloning the app's element and unsetting only its wrapping, so the face,
            // weight and direction are the drawn ones.
            const natural = (text) => {
              const probe = el.cloneNode(true);
              probe.textContent = text;
              probe.style.position = "absolute";
              probe.style.left = "-9999px";
              probe.style.top = "0";
              probe.style.whiteSpace = "nowrap";
              el.parentElement.appendChild(probe);
              const w = probe.getBoundingClientRect().width;
              probe.remove();
              return Math.round(w * 100) / 100;
            };
            const words = (el.textContent || "").split(/\s+/).filter(Boolean);
            return { text: el.textContent, size: Math.round(parseFloat(style.fontSize) * 100) / 100, advance: natural(el.textContent || ""), width: Math.round(rect.width * 100) / 100, lines: Math.round(rect.height / lh), words, wordAdvances: words.map((word) => natural(word)) };
          };
          const sideBox = box(side);
          const unitBox = box(unit);
          const numberBox = box(number);
          out.push({
            metric: line.getAttribute("data-value-line"),
            unit: unit.textContent,
            unitSize: unitBox.size,
            drawnAdvance: unitBox.advance,
            unitLines: unitBox.lines,
            rowWidth: Math.round(line.getBoundingClientRect().width * 100) / 100,
            unitBox: unitBox.width,
            numberBox: numberBox.width,
            sideBox: sideBox ? sideBox.width : null,
            unitFontSize: unitBox.size,
            sideFontSize: sideBox ? sideBox.size : null,
            numberWidth: numberBox.advance,
            numberText: numberBox.text,
            side: sideBox ? sideBox.text : null,
            sideSize: sideBox ? sideBox.size : null,
            sideAdvance: sideBox ? sideBox.advance : null,
            sideLines: sideBox ? sideBox.lines : null,
            sideWords: sideBox ? sideBox.words : null,
            sideWordAdvances: sideBox ? sideBox.wordAdvances : null,
          });
        });
        return out;
      });
    }
    // Measure every string the model can ask for, on this language's own elements.
    const extra = await page.evaluate((strings) => {
      const numberEl = document.querySelector("[data-obstacle^='value-number']");
      const unitEl = document.querySelector("[data-obstacle^='value-unit']");
      if (!numberEl || !unitEl) return null;
      const measureWith = (source, text) => {
        const probe = source.cloneNode(true);
        probe.textContent = text;
        probe.style.position = "absolute";
        probe.style.left = "-9999px";
        probe.style.top = "0";
        probe.style.whiteSpace = "nowrap";
        source.parentElement.appendChild(probe);
        const width = probe.getBoundingClientRect().width;
        probe.remove();
        return Math.round(width * 100) / 100;
      };
      const out = {};
      for (const text of strings.words) out[text] = measureWith(unitEl, text);
      for (const text of strings.notes) out[text] = measureWith(unitEl, text);
      // Numbers are drawn at the body size, so they are measured on a number element, with the text
      // exactly as the film draws it.
      for (const text of strings.numbers) out[text] = measureWith(numberEl, text);
      return out;
    }, { words: [...sceneStrings], notes: [...noteTexts], numbers: [...numberTexts] });
    if (extra) {
      for (const [text, width] of Object.entries(extra)) {
        if (typeof width !== "number" || !Number.isFinite(width)) continue;
        table[language] ??= { size: 0, widths: {} };
        table[language].widths[text] ??= width;
      }
    }
    for (const row of rows) {
      row.frame = frameAt;
      triples.push({ language, scene, ...row, fits: row.rowWidth - row.numberWidth >= row.drawnAdvance, outcome: `${row.rowWidth - row.numberWidth >= row.drawnAdvance ? "fits" : "exceeds"}_${row.unitLines === 1 ? "one_line" : "wraps"}` });
    }
    await page.close?.();
  }
}
await browser.close({ silent: true });

for (const row of triples) {
  table[row.language] ??= { size: row.unitSize, widths: {} };
  const add = (text, width) => {
    if (!text || typeof width !== "number" || !Number.isFinite(width)) return;
    const seen = table[row.language].widths[text];
    if (seen !== undefined && Math.abs(seen - width) > 0.01) {
      throw new Error(`the same string draws ${seen} px and ${width} px in ${row.language}: ${JSON.stringify(text)}`);
    }
    table[row.language].widths[text] = width;
  };
  add(row.unit, row.drawnAdvance);
  add(row.numberText, row.numberWidth);
  add(row.side, row.sideAdvance);
  (row.sideWords ?? []).forEach((word, index) => add(word, (row.sideWordAdvances ?? [])[index]));
}
const lines = [
  "/** Each unit string's drawn advance width, in px, on the face the film draws it with.",
  " *",
  " *  Generated by apps/renderer/scripts/measure-unit-advance.mjs from the films themselves; do not",
  " *  hand-edit. Every number here is the laid-out width of the app's own unit element, and the pass",
  " *  checks the table back against those elements. A string missing from it is a hard error in",
  " *  valueLineHeight rather than a fallback estimate. */",
  "export type UnitAdvance = { size: number; widths: Record<string, number> };",
  "export const UNIT_ADVANCE: Record<string, UnitAdvance> = {",
];
for (const [language, entry] of Object.entries(table)) {
  lines.push(`  ${JSON.stringify(language)}: {`);
  lines.push(`    size: ${entry.size},`);
  lines.push("    widths: {");
  for (const [text, width] of Object.entries(entry.widths)) lines.push(`      ${JSON.stringify(text)}: ${width},`);
  lines.push("    },");
  lines.push("  },");
}
lines.push("};");
writeFileSync(out, lines.join("\n") + "\n");
if (triplesPath) writeFileSync(triplesPath, JSON.stringify(triples, null, 1));
process.exit(0);
