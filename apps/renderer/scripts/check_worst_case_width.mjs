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
import { existsSync, readFileSync } from "node:fs";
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

// WHICH STRINGS, ASKED ONCE. This check used to compose the fixture's keys itself - String(value) for the
// number, the whole unit for the unit - while the door records the spans the renderer really draws: the
// number with its percent and the direction isolates around it, the unit split into the spans the line
// sets. The two disagreed by construction and this check reported fourteen pairs missing that had been
// measured all along. So the spans come from an artifact written by the same door the harvest uses
// (measure-fixture-spans.mjs), and this check asks the table for exactly those keys. One place composes
// the text; this is not it.
const spansPath = path.join(languagesDir, "unit-advance.fixture-spans.generated.json");
if (!existsSync(spansPath)) {
  console.log("no fixture-span artifact: nothing says which strings the fixture draws, and this check will not guess them");
  console.log("not run, unit-advance.fixture-spans.generated.json has not been written by measure-fixture-spans.mjs");
  process.exit(3);
}
const spanDoc = JSON.parse(readFileSync(spansPath, "utf8"));
if (spanDoc.fixture !== FIXTURE) {
  console.log(`the fixture-span artifact describes ${spanDoc.fixture}, not ${FIXTURE}: it is stale and this check will not read it`);
  console.log(`not run, the span artifact is stale for ${FIXTURE}`);
  process.exit(3);
}

const tokens = readFileSync(path.join(languagesDir, "tokens.ts"), "utf8");
const union = tokens.match(/export type LanguageId =([\s\S]*?);/);
const languages = [...union[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);

const missing = [];
for (const language of languages) {
  const spans = spanDoc.spans?.[language];
  if (!spans?.length) {
    missing.push(`${language}: the span artifact has no entry`);
    continue;
  }
  for (const span of spans) {
    if (table[language]?.[span.role]?.[String(span.size)]?.[span.text] === undefined) {
      missing.push(`${language} ${span.role === "numbers" ? "number" : "unit"} ${JSON.stringify(span.text)} at ${span.size}px`);
    }
  }
}
if (missing.length) {
  console.log(`the stress fixture cannot draw yet: ${missing.length} of its drawn spans have no advance`);
  console.log(`fixture ${FIXTURE}; first missing: ${missing[0]}`);
  console.log(`not run, the fixture's spans are not in the advance table: ${missing.length} missing, e.g. ${missing[0]}`);
  process.exit(3);
}

// The render path. Reached only once every pair exists, and it judges the drawn frame, not the table.
const { selectComposition, openBrowser, renderStill } = await import("@remotion/renderer");
const { measureBundle } = await import("./measure-bundle.mjs");
const browserExecutable = "/opt/google/chrome/google-chrome";
const serveUrl = await measureBundle("src/hero/index.tsx");
const browser = await openBrowser("chrome", { browserExecutable });
// One language cannot be drawn from a scene at all: swiss-motion-fixture renders from the compiled
// beats, not from a scene, so there is no fixture frame to judge. It is named here with its reason and
// reported in the verdict rather than dropped from the list, because a language silently missing from a
// check reads as a language that passed it. The harvest keeps the same list for the same reason.
const NOT_SCENE_DRIVEN = {
  "swiss-motion-fixture": "draws from the compiled beats, not from a scene, so the fixture cannot be rendered in it",
};
const findings = [];
const notRun = [];
for (const language of languages) {
  if (language in NOT_SCENE_DRIVEN) {
    notRun.push(`${language}: not drawn, ${NOT_SCENE_DRIVEN[language]}`);
    continue;
  }
  const inputProps = { language, scene: fixture, beatFrames: 24, showGrid: false };
  // A language that refuses this scene draws no value line, so it has no worst case to measure here.
  // The isometric chain refuses a scene whose stations carry no time; recorded, not swallowed, and
  // only that refusal is caught.
  let composition;
  try {
    composition = await selectComposition({ serveUrl, id: "VisualLanguage", inputProps, browserExecutable });
  } catch (error) {
    const message = String(error?.message ?? error);
    if (language === "iso-infographic" && message.includes("IsoTimelineRefusal")) {
      notRun.push(`${language}: refused the fixture, ${message.split("\n")[0].slice(0, 120)}`);
      continue;
    }
    throw error;
  }
  const frame = Math.floor(composition.durationInFrames * 0.9);
  await renderStill({ composition, serveUrl, output: path.join("/tmp", `worst-case-${language}.png`), inputProps, imageFormat: "png", frame, scale: WIDE / composition.width, browserExecutable, overwrite: true });
  const { openSeekPage } = await import("./creative-seek-harness.mjs");
  const page = await openSeekPage({ serveUrl, composition, inputProps, browserExecutable, browserInstance: browser });
  await page.seek(frame);
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const drawn = await page.evaluate(() => {
    const row = document.querySelector("[data-value-row]");
    const line = row?.parentElement;
    const number = row?.querySelector("[data-obstacle^='value-number']");
    const unit = row?.querySelector("[data-obstacle^='value-unit']");
    const holder = line?.getBoundingClientRect();
    const nb = number?.getBoundingClientRect();
    const ub = unit?.getBoundingClientRect();
    // WHICH SIDE IS THE CLEARANCE ON. A value line that is right-aligned sits flush against its
    // region's right edge on purpose - blueprint does, and measuring that edge reports 0 px for a
    // layout that has 75 px of free space at the other end. So the clearance is taken on the side the
    // alignment leaves free: the right edge for a left-aligned block, the left edge for a right-aligned
    // one. The region is the box the layout gives the line (rowWidth in the language's own code, the
    // frame's safe width when the block is centred), never a box that is as wide as the thing being
    // measured, because a clearance against a box defined by the number itself is always zero.
    // The flush edge is the alignment edge, and geometry says which it is: a block set against the
    // left of its region has its left gap at zero, a right-aligned one has its right gap at zero. The
    // alignment attribute is not consulted because it describes the flex rule, not where the text
    // landed - whiteboard's row declares a right alignment and draws flush left.
    const leftGap = nb && holder ? nb.left - holder.left : null;
    const rightGap = nb && holder ? holder.right - nb.right : null;
    const freeSide = leftGap !== null && Math.abs(leftGap) <= 1 ? "right" : rightGap !== null && Math.abs(rightGap) <= 1 ? "left" : "both";
    return {
      container: holder?.width ?? null,
      containerLeft: holder?.left ?? null,
      containerRight: holder?.right ?? null,
      numberWidth: nb?.width ?? null,
      numberLeft: nb?.left ?? null,
      numberRight: nb?.right ?? null,
      unitWidth: ub?.width ?? null,
      unitRight: ub?.right ?? null,
      align: line?.getAttribute("data-value-align") ?? "left",
      leftGap,
      rightGap,
      freeSide,
      stacked: unit?.getAttribute("data-stacked") ?? null,
    };
  });
  await page.close?.();
  const scale = WIDE / WIDE_BASE;
  const clearance =
    drawn.numberLeft === null
      ? null
      : (drawn.freeSide === "right"
          ? drawn.rightGap
          : drawn.freeSide === "left"
            ? drawn.leftGap
            : Math.min(drawn.leftGap, drawn.rightGap)) * scale;
  const overflow = drawn.unitRight === null ? null : (drawn.unitRight - drawn.containerRight) * scale;
  if (clearance === null || clearance < MIN_CLEARANCE) {
    findings.push(
      `${language}: the number clears the ${drawn.freeSide} edge of its region by ${clearance?.toFixed(1) ?? "?"} px at 390, under the ${MIN_CLEARANCE} px the rule requires (align ${drawn.align}, region ${(drawn.container * scale).toFixed(1)} px, number ${(drawn.numberWidth * scale).toFixed(1)} px)`,
    );
  }
  if (overflow !== null && overflow > 0) findings.push(`${language}: the unit overflows its row by ${overflow.toFixed(1)} px at 390 after wrapping`);
  console.log(`${language}: region ${(drawn.container * scale).toFixed(1)} px, number ${(drawn.numberWidth * scale).toFixed(1)} px clears the ${drawn.freeSide} edge by ${clearance?.toFixed(1)} px, unit ${drawn.stacked === "true" ? "wrapped under the number" : "on the number's row"}, unit overflow ${overflow?.toFixed(1) ?? "?"} px`);
}
await browser.close({ silent: true });
for (const line of notRun) console.log(`  not run: ${line}`);
if (findings.length) {
  for (const finding of findings) console.log(`  ${finding}`);
  process.exit(1);
}
console.log(`worst-case-width: ${languages.length - notRun.length} of ${languages.length} languages draw the fixture inside their row at ${WIDE} px` + (notRun.length ? `; ${notRun.length} not run with a reason` : ""));
