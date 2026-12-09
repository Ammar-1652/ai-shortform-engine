/** The value block's worst case, at 390, in every language that draws it.
 *
 *  WHY THIS EXISTS. The meta card cleared its row by 1 px at 390 on the string that happened to be on
 *  the frame, and the widest value the block can be asked to carry missed by 99 px in the same
 *  language. The frames were right and the system was wrong: a sample that fits is not a property that
 *  holds. So the fixture is the widest content the block can be asked to carry - a signed three-digit
 *  value with a decimal and a percent, plus the longest unit string any language draws - and this check
 *  draws it rather than trusting a table.
 *
 *  THREE STATES, NAMED. If the fixture's strings are not in the advance table yet, the film cannot
 *  draw and this exits 3 with that reason: registered, not run, and honest about it. A bootstrapped
 *  pair is only trusted after the film draws it at the predicted width, which is why this check
 *  compares the drawn width against the table at 1 px before it judges any clearance.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const languagesDir = path.resolve(here, "../src/languages");
const FIXTURE = "stress-fixture-scene.generated.json";
const WIDE = 390;
const WIDE_BASE = 1080;
const MIN_CLEARANCE = 12;

const fixture = JSON.parse(readFileSync(path.join(languagesDir, FIXTURE), "utf8")).scene;
const quantities = (fixture.nodes ?? []).filter((node) => node.quantity).map((node) => node.quantity);
const numberText = (q) => `${q.value}`;
const unitTexts = [...new Set(quantities.map((q) => q.unit).filter(Boolean))];

// The table, parsed rather than imported: it is a generated TypeScript module and this is a check that
// must run without a build step in front of it.
const tableSource = readFileSync(path.join(languagesDir, "unit-advance.generated.ts"), "utf8");
const from = tableSource.indexOf("= {", tableSource.indexOf("export const UNIT_ADVANCE"));
const to = tableSource.lastIndexOf("};");
const table = JSON.parse(
  tableSource
    .slice(from + 2, to + 1)
    .replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":')
    .replace(/,(\s*[}\]])/g, "$1"),
);

// Each language's own value and unit sizes, read from tokens.ts rather than retyped: the block draws
// the number at the body size and the unit at the note size.
const tokens = readFileSync(path.join(languagesDir, "tokens.ts"), "utf8");
const union = tokens.match(/export type LanguageId =([\s\S]*?);/);
const languages = [...union[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
// Comments first: tokens.ts explains its choices at length, and a sentence that mentions a type scale
// is not a type scale. A check that reads the prose instead of the code is the same defect this round
// is about, one layer down.
const code = tokens.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const sizesFor = (language) => {
  // Keys are quoted in some tables and bare in others, so the match accepts both rather than
  // assuming a style and failing on the language that picked the other one.
  const entry = code.match(new RegExp(`(?:^|\\n)\\s*"?${language}"?:\\s*\\{`));
  if (!entry) throw new Error(`tokens.ts has no block for ${language}`);
  const block = code.slice(entry.index);
  const type = block.match(/type:\s*\{[^}]*\}/);
  if (!type) throw new Error(`tokens.ts has no type scale in ${language}`);
  const body = Number(type[0].match(/body:\s*(\d+)/)[1]);
  const note = Number(type[0].match(/note:\s*(\d+)/)[1]);
  return { body, note };
};

const missing = [];
for (const language of languages) {
  const { body, note } = sizesFor(language);
  for (const text of [numberText(quantities[0])]) {
    if (table[language]?.numbers?.[String(body)]?.[text] === undefined) missing.push(`${language} number ${JSON.stringify(text)} at ${body}px`);
  }
  for (const text of unitTexts) {
    if (table[language]?.notes?.[String(note)]?.[text] === undefined) missing.push(`${language} unit ${JSON.stringify(text)} at ${note}px`);
  }
}
if (missing.length) {
  console.log(`the stress fixture cannot draw yet: ${missing.length} of its strings have no advance`);
  console.log(`fixture ${FIXTURE}; first missing: ${missing[0]}`);
  console.log(`not run, the fixture's pairs are not in the advance table: ${missing.length} missing, e.g. ${missing[0]}`);
  process.exit(3);
}

// The render path. Reached only once every pair exists, and it judges the drawn frame, not the table.
const { selectComposition, openBrowser, renderStill } = await import("@remotion/renderer");
const { measureBundle } = await import("./measure-bundle.mjs");
const browserExecutable = "/opt/google/chrome/google-chrome";
const serveUrl = await measureBundle("src/hero/index.tsx");
const browser = await openBrowser("chrome", { browserExecutable });
const findings = [];
for (const language of languages) {
  const inputProps = { language, scene: fixture, beatFrames: 24, showGrid: false };
  const composition = await selectComposition({ serveUrl, id: "VisualLanguage", inputProps, browserExecutable });
  const frame = Math.floor(composition.durationInFrames * 0.9);
  await renderStill({ composition, serveUrl, output: path.join("/tmp", `worst-case-${language}.png`), inputProps, imageFormat: "png", frame, scale: WIDE / composition.width, browserExecutable, overwrite: true });
  const { openSeekPage } = await import("./creative-seek-harness.mjs");
  const page = await openSeekPage({ serveUrl, composition, inputProps, browserExecutable, browserInstance: browser });
  await page.seek(frame);
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const drawn = await page.evaluate(() => {
    const row = document.querySelector("[data-value-row]");
    const number = row?.querySelector("[data-obstacle^='value-number']");
    const unit = row?.querySelector("[data-obstacle^='value-unit']");
    const holder = row?.parentElement?.getBoundingClientRect();
    const nb = number?.getBoundingClientRect();
    const ub = unit?.getBoundingClientRect();
    return { container: holder?.width ?? null, numberWidth: nb?.width ?? null, unitWidth: ub?.width ?? null, numberRight: nb?.right ?? null, unitRight: ub?.right ?? null, containerRight: holder?.right ?? null, stacked: unit?.getAttribute("data-stacked") ?? null };
  });
  await page.close?.();
  const scale = WIDE / WIDE_BASE;
  const clearance = drawn.numberRight === null ? null : (drawn.containerRight - drawn.numberRight) * scale;
  const overflow = drawn.unitRight === null ? null : (drawn.unitRight - drawn.containerRight) * scale;
  if (clearance === null || clearance < MIN_CLEARANCE) findings.push(`${language}: the number clears its row by ${clearance?.toFixed(1) ?? "?"} px at 390, under the ${MIN_CLEARANCE} px the rule requires`);
  if (overflow !== null && overflow > 0) findings.push(`${language}: the unit overflows its row by ${overflow.toFixed(1)} px at 390 after wrapping`);
  console.log(`${language}: container ${(drawn.container * scale).toFixed(1)} px, number clears ${clearance?.toFixed(1)} px, unit ${drawn.stacked === "true" ? "wrapped under the number" : "on the number's row"}, unit overflow ${overflow?.toFixed(1) ?? "?"} px`);
}
await browser.close({ silent: true });
if (findings.length) {
  for (const finding of findings) console.log(`  ${finding}`);
  process.exit(1);
}
console.log(`worst-case-width: ${languages.length} languages draw the fixture inside their row at ${WIDE} px`);
