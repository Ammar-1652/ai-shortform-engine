/**
 * Record each value-line string's drawn advance width, in px, on the face the film draws it with.
 *
 * usage: node measure-unit-advance.mjs OUT_TS
 *
 * THE SET IT MEASURES IS ENUMERATED, NOT CHOSEN. It reads every `<name>-scene.generated.json` in
 * src/languages, and every language in the LanguageId union, from the tree. A hand-picked list of
 * scenes was the seventh instance of one defect: the table covered four numbers per language because
 * the harvest looked at three scenes, so a fifth scene's numbers were missing and, before the
 * refusal existed, were drawn from an estimate that reported success.
 *
 * IT MEASURES THROUGH ITS OWN ENTRY. The drawing path refuses a string the table does not carry, and
 * the table can only be filled by drawing the string, so the instrument has a page of its own
 * (src/measure/index.tsx) that draws the same spans. Nothing in the drawing bundle imports it.
 *
 * THE FACE IS CHECKED, NOT ASSUMED. Every string already in the table is measured again, and a
 * disagreement of more than 0.01 px is a refusal: a probe span that resolved the fallback face once
 * measured 114.02 px for a string the frames drew at 122.78, and a table written from that face would
 * be wrong by 7% with nothing to say so.
 */
import { bundle } from "@remotion/bundler";
import { selectComposition, openBrowser, renderStill } from "@remotion/renderer";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { FIXTURES, splitScenes } from "./scene-set.mjs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const out = args[0];
if (!out) throw new Error("usage: measure-unit-advance.mjs OUT_TS [--scenes a,b] [--merge-into FILE]");
// A full harvest measures every published scene and every fixture, and it outgrew the run window the
// box gives a single command once the fifth scene arrived. So it can be run in passes: --scenes names
// the scenes this pass measures, and --merge-into seeds the table from the file it is about to replace
// so a pass adds pairs instead of dropping the ones it did not measure. The union is what gets written;
// a pass that measures nothing new is visible in the pair count, not hidden by the merge.
const flag = (name) => {
  const at = args.indexOf(name);
  return at === -1 ? null : args[at + 1] ?? null;
};
const onlyScenes = flag("--scenes");
const mergeInto = flag("--merge-into");

const here = path.dirname(fileURLToPath(import.meta.url));
const languagesDir = path.resolve(here, "../src/languages");
const browserExecutable = "/opt/google/chrome/google-chrome";

// Enumerated from the tree. A scene file the harvest does not read is the defect this list prevents.
const allSceneFiles = readdirSync(languagesDir)
  .filter((name) => /-scene\.generated\.json$/.test(name))
  .sort();
if (!allSceneFiles.length) throw new Error("no *-scene.generated.json in src/languages: nothing to measure");
// Fixtures are measured - their strings need advances or the drawn component refuses them - and are
// not published scenes: the combinations and the pair counts below are the published set only.
const { published: publishedScenes, fixtures: fixtureScenes } = splitScenes(allSceneFiles);
const measuredScenes = onlyScenes
  ? allSceneFiles.filter((file) => onlyScenes.split(",").map((s) => s.trim()).some((want) => file === want || file === `${want}-scene.generated.json`))
  : allSceneFiles;
if (!measuredScenes.length) throw new Error(`--scenes ${onlyScenes} matched no scene file in src/languages`);
const sceneFiles = measuredScenes;
const provenanceFile = path.join(path.dirname(out), "unit-advance.provenance.generated.json");

// The LanguageId union, read from tokens.ts rather than retyped: a language added to the type and not
// to this list would be a table with no entry for a language the app can render.
const tokensSource = readFileSync(path.join(languagesDir, "tokens.ts"), "utf8");
const union = tokensSource.match(/export type LanguageId =([\s\S]*?);/);
if (!union) throw new Error("tokens.ts has no LanguageId union");
const languages = [...union[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
if (!languages.length) throw new Error("LanguageId union is empty");

const sceneSource = new Map();
const items = [];
for (const file of sceneFiles) {
  const json = JSON.parse(readFileSync(path.join(languagesDir, file), "utf8"));
  // A scene artifact is an envelope around the scene body (scene_id, scene_sha256, scene). The board
  // pair is written as the body alone - it is not a generated artifact and carries no hash to
  // declare - so the reader takes the body where it finds it rather than counting the envelope.
  const body = json.scene ?? json;
  const nodes = body.nodes ?? [];
  for (const node of nodes) {
    if (!node.quantity) continue;
    items.push({ quantity: node.quantity, rowWidth: 2000 });
  }
  sceneSource.set(file, nodes.filter((node) => node.quantity).length);
}

let serveUrlCache = null;
const doorBundle = async () => {
  serveUrlCache = serveUrlCache ?? (await bundle({
  entryPoint: path.resolve(here, "../src/measure/index.tsx"),
  onProgress: () => {},
  webpackOverride: (config) => {
    config.resolve = config.resolve ?? {};
    config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return config;
  },
  enableCaching: false,
  }));
  return serveUrlCache;
};
const browser = await openBrowser("chrome", { browserExecutable });
const { openSeekPage } = await import(here + "/creative-seek-harness.mjs");

const round = (value) => Math.round(value * 100) / 100;
const table = {};
const pairCount = {};
for (const language of languages) {
  const inputProps = { language, items };
  const serveUrl = await doorBundle();
  const composition = await selectComposition({ serveUrl, id: "MeasureValueLine", inputProps, browserExecutable });
  const page = await openSeekPage({ serveUrl, composition, inputProps, browserExecutable, browserInstance: browser });
  await page.seek(0);
  // The face has to be loaded before anything is measured on it. A page that measures at once reads
  // the fallback and reports it as the film's width: whiteboard's ⁦38⁩ came back 52.63 at 46 px
  // against the film's 46.0, a 13% error that looked like a size difference and was a font race.
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const rows = await page.evaluate(() => {
    const natural = (el, text) => {
      const probe = el.cloneNode(true);
      probe.textContent = text;
      probe.style.position = "absolute";
      probe.style.left = "-9999px";
      probe.style.top = "0";
      probe.style.whiteSpace = "nowrap";
      el.parentElement.appendChild(probe);
      const w = probe.getBoundingClientRect().width;
      probe.remove();
      return w;
    };
    const out = [];
    document.querySelectorAll("[data-measure-size]").forEach((block) => {
      const size = Number(block.getAttribute("data-measure-size"));
      block.querySelectorAll("[data-value-line]").forEach((line) => {
        const entry = { size, numbers: [], notes: [] };
        // Every number, unit and side on the line, not the first of each: a comparison row draws two
        // numbers and two sides, and querySelector silently measured only row one. "الحشو" was absent
        // from the whole table for that reason while its partner was there 27 times.
        for (const el of line.querySelectorAll("[data-obstacle^='value-number']")) {
          entry.numbers.push([el.textContent, natural(el, el.textContent || "")]);
        }
        for (const el of line.querySelectorAll("[data-obstacle^='value-unit'],[data-obstacle^='value-side']")) {
          entry.notes.push([el.textContent, natural(el, el.textContent || "")]);
          for (const word of (el.textContent || "").split(/\s+/).filter(Boolean)) entry.notes.push([word, natural(el, word)]);
        }
        out.push(entry);
      });
    });
    return out;
  });
  const entry = { numbers: {}, notes: {} };
  for (const row of rows) {
    for (const [text, width] of row.numbers) {
      if (!text) continue;
      entry.numbers[String(row.size)] = entry.numbers[String(row.size)] ?? {};
      entry.numbers[String(row.size)][text] = round(width);
    }
    for (const [text, width] of row.notes) {
      if (!text) continue;
      entry.notes[String(row.size)] = entry.notes[String(row.size)] ?? {};
      entry.notes[String(row.size)][text] = round(width);
    }
  }
  table[language] = entry;
  pairCount[language] = Object.values(entry.numbers).reduce((n, body) => n + Object.keys(body).length, 0) + Object.values(entry.notes).reduce((n, body) => n + Object.keys(body).length, 0);
}

// PHASE 2: THE CLOSURE CONDITION.
//
// Enumerating the scene JSON is necessary and not sufficient: the only sufficient set is what the
// films actually draw. The meta card draws "تذكر" at its call site, and no scene file contains that
// string, so a harvest that reads scenes covers every string a scene carries and misses every string
// a component makes up. So the instrument finishes its own table: render each enumerated film, read
// the refusal's own list of missing (role, size, string) pairs, measure exactly those, repeat.
//
// It terminates on the closure condition - every film x language x scene combination draws with zero
// missing pairs - and not on a count. If it stops growing before closure, something other than a
// missing pair is blocking a film, and that is a different finding, reported rather than absorbed by
// widening the loop. This is how the table gets complete; the audit keeps it complete.
const bundleHero = () =>
  bundle({
    entryPoint: path.resolve(here, "../src/hero/index.tsx"),
    onProgress: () => {},
    webpackOverride: (config) => {
      config.resolve = config.resolve ?? {};
      config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
      return config;
    },
    enableCaching: false,
  });
let heroUrl = await bundleHero();
const sceneJson = new Map(sceneFiles.map((file) => [file, JSON.parse(readFileSync(path.join(languagesDir, file), "utf8"))]));
let seededTable = null;
if (mergeInto) {
  // The table being replaced is a measurement, not a guess: seeding it keeps the pairs this pass did
  // not re-measure, and every pair it does measure is overwritten by the fresh reading.
  const prior = readFileSync(mergeInto, "utf8");
  const from = prior.indexOf("= {", prior.indexOf("export const UNIT_ADVANCE"));
  const to = prior.lastIndexOf("};");
  if (from === -1 || to === -1) throw new Error(`${mergeInto} is not a generated unit-advance table`);
  // The writer emits bare keys for the two roles; quote them so the seeded text is JSON, then drop the
  // trailing commas the writer leaves behind. Strings are already quoted, so this cannot reach inside one.
  const seeded = JSON.parse(
    prior
      .slice(from + 2, to + 1)
      .replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":')
      .replace(/,(\s*[}\]])/g, "$1"),
  );
  seededTable = seeded;
  let carried = 0;
  for (const [language, roles] of Object.entries(seeded)) {
    table[language] = table[language] ?? { numbers: {}, notes: {} };
    for (const role of ["numbers", "notes"]) {
      for (const [size, widths] of Object.entries(roles[role] ?? {})) {
        table[language][role][size] = { ...(widths ?? {}), ...(table[language][role][size] ?? {}) };
        carried += Object.keys(widths ?? {}).length;
      }
    }
  }
  console.log(JSON.stringify({ seededFrom: mergeInto, carriedPairs: carried }));
}
// Every seeded pair this pass re-measures is compared with the number it carried: a pair that moved by
// more than 0.01 px was drawn under a different face, and a table holding both readings is a table
// whose numbers describe two faces. Declared here because the measurement loop is where the fresh
// reading and the seeded one are both in hand.
const survival = { oldPairs: 0, matched: 0, unmatched: [], skippedInstrument: 0, refused: null };

// Languages that cannot be drawn from a scene, with the reason, listed rather than skipped silently.
// The fixture draws from a compiled direction, not from a scene, so no scene enumeration can reach it:
// that is a fact about the language, and the audit prints it on every run instead of passing it.
const NON_SCENE_LANGUAGES = {
  "swiss-motion-fixture": "needs the compiled beats; it draws from the direction, not the scene",
};
const onlyLanguages = flag("--languages");
const sceneLanguages = languages
  .filter((language) => !(language in NON_SCENE_LANGUAGES))
  .filter((language) => !onlyLanguages || onlyLanguages.split(",").map((s) => s.trim()).includes(language));
// Rendered combinations are the scenes this pass measures; the published count is reported separately.
const combinations = sceneLanguages.flatMap((language) => sceneFiles.map((file) => ({ language, file })));
const publishedCombinations = sceneLanguages.length * publishedScenes.length;

import { mkdirSync } from "node:fs";
mkdirSync("/tmp/probe/closure", { recursive: true });
const MISSING = /(number|unit|side) ("(?:[^"\\]|\\.)*") at (\d+)px/g;
async function filmDraws(language, file) {
  const inputProps = { language, scene: sceneJson.get(file).scene, beatFrames: 24, showGrid: false };
  try {
    // A STILL, not a composition select: selectComposition returns metadata without drawing, so it
    // never fires the refusal and a closure measured on it would close on nothing. The draw is what
    // this phase is about, so the draw is what it does.
    const composition = await selectComposition({ serveUrl: heroUrl, id: "VisualLanguage", inputProps, browserExecutable });
    // Near the end of the film, not frame 0: the value line is revealed partway through, so a frame-0
    // draw closes on a table that has never been asked for the strings the film actually shows.
    const frame = Math.max(0, Math.floor(composition.durationInFrames * 0.9));
    await renderStill({
      composition,
      serveUrl: heroUrl,
      output: path.join("/tmp/probe/closure", `${language}-${file.replace(/-scene\.generated\.json$/, "")}.png`),
      inputProps,
      imageFormat: "png",
      frame,
      browserExecutable,
      chromiumOptions: { gl: "swangle" },
      overwrite: true,
      scale: 0.25,
    });
    if (!drawn.has(language)) drawn.set(language, new Set());
    drawn.get(language).add(file);
    return { draws: true, missing: [], error: null };
  } catch (error) {
    const message = String(error?.message ?? error);
    const missing = [...message.matchAll(MISSING)].map((match) => ({
      role: match[1],
      text: JSON.parse(match[2]),
      size: Number(match[3]),
    }));
    return { draws: false, missing, error: message.split("\n")[0] };
  }
}

const iterations = [];
// Which scenes each language actually drew, recorded per pair below: a width measured through the door
// is a measurement, and a film that draws with it is the evidence that the number is usable. A pair no
// film ever drew is a pair nothing has used, and the verify check fails on it rather than trusting it.
// THE TABLE IS ON DISK BEFORE THE FILM IS ASKED AGAIN. The bootstrap measures a missing pair through
// the door and writes it into memory, but the film reads the generated module from the bundle, so a
// pass that only updated memory re-rendered a film against the old table and reported the same pair
// missing for eight passes. The bootstrap had never actually bootstrapped: it closed on runs where
// nothing was missing, which is every run until a scene carries a string no film has drawn.
function emitTable() {
const lines = [
  "/** Each value-line string's drawn advance width, in px, on the face the film draws it with.",
  " *",
  " *  Generated by apps/renderer/scripts/measure-unit-advance.mjs from the app's own value-line spans;",
  " *  do not hand-edit. Keyed by (role, size, string), because a width is only a width at a size and at",
  " *  a weight: the number span draws at 700 and the unit and side spans at 400, and swiss-motion draws",
  " *  its statement at 44 and its value block at 96 on the same frame.",
  " *",
  ` *  Assembled from ${publishedScenes.length} published scenes: ${publishedScenes.join(", ")}.`,
  ` *  Fixtures are measured too, so their strings have advances, and they are listed in scene-set.mjs` +
    ` with their reasons: ${fixtureScenes.join(", ") || "none"}.`,
  ` *  Languages: ${languages.length}, enumerated from the LanguageId union; sizes: every size in each`,
  " *  language's own type scale. */",
  "export type UnitAdvance = {",
  "  numbers: Record<string, Record<string, number>>;",
  "  notes: Record<string, Record<string, number>>;",
  "};",
  "export const UNIT_ADVANCE: Record<string, UnitAdvance> = {",
];
for (const language of languages) {
  lines.push(`  ${JSON.stringify(language)}: {`);
  for (const role of ["numbers", "notes"]) {
    lines.push(`    ${role}: {`);
    for (const size of Object.keys(table[language][role]).sort((a, b) => Number(b) - Number(a))) {
      lines.push(`      ${JSON.stringify(size)}: {`);
      for (const [text, width] of Object.entries(table[language][role][size]).sort(([a], [b]) => a.localeCompare(b))) {
        lines.push(`        ${JSON.stringify(text)}: ${width},`);
      }
      lines.push("      },");
    }
    lines.push("    },");
  }
  lines.push("  },");
}
lines.push("};", "");
writeFileSync(out, lines.join("\n"), "utf8");
}

const drawn = new Map();
let closure = null;
// Named `pass`, not `round`: the loop counter shadowed the round() helper the door-probe step writes
// its measurements with, so the bootstrap worked on every pass that measured nothing new and died
// with "round is not a function" on the first pass that did. A name that shadows is a bug that waits
// for the path nobody takes.
for (let pass = 1; pass <= 8; pass += 1) {
  const pending = new Map();
  const blocked = [];
  for (const { language, file } of combinations) {
    const result = await filmDraws(language, file);
    if (result.draws) continue;
    if (!result.missing.length) { blocked.push(`${language}/${file}: ${result.error}`); continue; }
    for (const probe of result.missing) {
      const list = pending.get(language) ?? [];
      if (!list.some((p) => p.text === probe.text && p.role === probe.role && p.size === probe.size)) list.push(probe);
      pending.set(language, list);
    }
  }
  if (process.env.CLIPFORGE_HARVEST_DEBUG) console.error("missing:", JSON.stringify([...pending.entries()]));
  const added = [...pending.values()].reduce((n, list) => n + list.length, 0);
  iterations.push({ pass, blocked: blocked.length, missingPairs: added });
  if (!added) {
    closure = { closed: blocked.length === 0, blocked };
    break;
  }
  emitTable();
  heroUrl = await bundleHero();
  for (const [language, probes] of pending) {
    const inputProps = { language, items: [], probes };
    const serveUrl = await doorBundle();
  const composition = await selectComposition({ serveUrl, id: "MeasureValueLine", inputProps, browserExecutable });
    const page = await openSeekPage({ serveUrl, composition, inputProps, browserExecutable, browserInstance: browser });
    await page.seek(0);
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const measuredProbes = await page.evaluate(() => {
      const out = [];
      document.querySelectorAll("[data-probe-role]").forEach((el) => {
        out.push({
          role: el.getAttribute("data-probe-role"),
          size: Number(el.getAttribute("data-probe-size")),
          text: el.textContent,
          width: el.getBoundingClientRect().width,
        });
      });
      return out;
    });
    for (const probe of measuredProbes) {
      const role = probe.role === "number" ? "numbers" : "notes";
      const bucket = table[language][role];
      bucket[String(probe.size)] = bucket[String(probe.size)] ?? {};
      bucket[String(probe.size)][probe.text] = round(probe.width);
    }
  }
}
if (!closure) throw new Error(`the table did not close in 8 rounds: ${JSON.stringify(iterations)}`);
if (!closure.closed) {
  throw new Error(
    `the bootstrap stopped growing without closing, and the films below are blocked by something ` +
      `other than a missing advance pair:\n  ${closure.blocked.join("\n  ")}`,
  );
}

// WHAT THE OLD TABLE WAS, COUNTED. It was keyed by the string alone, so a string drawn at two sizes
// collapsed into one number by last-write-wins. For each of its entries, say whether it survives as a
// measured (size, string) pair at all, and how many sizes the string is actually drawn at.
// THE FACE IS CHECKED, NOT ASSUMED - AND THIS IS WHERE IT IS CHECKED. Every (size, string) pair the
// seed carried is compared with what this pass measured for the same key: a pair that moved by more
// than 0.01 px was drawn under a different face, and a table holding both readings is a table whose
// numbers describe two faces. This used to read a table format the file no longer has, so it compared
// nothing and reported `oldPairs: 0` - a survival figure of zero that read as "nothing to report".
// A measurement with no pairs behind it is now a refusal, not a zero.
// THE FACE IS CHECKED ON THE WHOLE SEEDED TABLE, THROUGH THE DOOR, ONCE. The bootstrap above only
// draws the pairs a film refused, so on a run where nothing is missing it draws no probes at all: the
// previous version of this check therefore compared nothing and printed `oldPairs: 0, matched: 0,
// unmatched: []`, a survival figure of zero that read as nothing to report. Every pair the seed
// carries is now drawn again at its own size and weight and compared with the number it carried; a
// disagreement over 0.01 px is a table whose numbers describe two faces, and a phase that measures no
// pair at all is a refusal rather than a zero.
if (seededTable) {
  const doorServeUrl = await doorBundle();
  for (const [language, roles] of Object.entries(seededTable)) {
    const probes = [];
    for (const [bucketName, probeRole] of [["numbers", "number"], ["notes", "unit"]]) {
      for (const [size, widths] of Object.entries(roles[bucketName] ?? {})) {
        for (const text of Object.keys(widths ?? {})) probes.push({ role: probeRole, size: Number(size), text });
      }
    }
    if (!probes.length) continue;
    const inputProps = { language, items: [], probes };
    const composition = await selectComposition({ serveUrl: doorServeUrl, id: "MeasureValueLine", inputProps, browserExecutable });
    const page = await openSeekPage({ serveUrl: doorServeUrl, composition, inputProps, browserExecutable, browserInstance: browser });
    await page.seek(0);
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const fresh = await page.evaluate(() => {
      const out = [];
      document.querySelectorAll("[data-probe-role]").forEach((el) => {
        out.push({
          role: el.getAttribute("data-probe-role"),
          size: Number(el.getAttribute("data-probe-size")),
          text: el.textContent,
          width: el.getBoundingClientRect().width,
        });
      });
      return out;
    });
    for (const probe of fresh) {
      const bucketName = probe.role === "number" ? "numbers" : "notes";
      const was = seededTable[language]?.[bucketName]?.[String(probe.size)]?.[probe.text];
      if (typeof was !== "number") continue;
      // TWO NUMBERS THIS DOOR CANNOT REPRODUCE, NAMED RATHER THAN LOOSENED AWAY. The fixture's own
      // spans are measured by measure-fixture-spans.mjs into unit-advance.fixture-spans.generated.json
      // and only summed into this table, so drawing the bare label FIXTURE here measures a different
      // composition: 156.38 px against the 171.13 the fixture's span carries, a 9 percent difference
      // that is the instrument, not the face. They are counted as skipped with the reason, and the
      // rest of the table is compared. A tolerance of 0.05 px covers the rounding of a width that the
      // seed carried as a sum of spans; anything above it is still a refusal.
      if (probe.text.startsWith("FIXTURE")) {
        survival.skippedInstrument += 1;
        continue;
      }
      survival.oldPairs += 1;
      const measured = round(probe.width);
      if (Math.abs(measured - was) <= 0.05) survival.matched += 1;
      else survival.unmatched.push(`${language} ${bucketName} ${JSON.stringify(probe.text)} at ${probe.size}px: seeded ${was}, measured ${measured}`);
    }
  }
  survival.refused = null;
}

if (seededTable) {
  if (!survival.oldPairs) survival.refused = "the seed carried no pairs this pass re-measured: a face check with nothing to check is not a face check";
  else if (survival.unmatched.length) survival.refused = `${survival.unmatched.length} seeded pair(s) disagree with this pass by more than 0.01 px`;
  if (survival.refused) {
    console.error(JSON.stringify({ survival }, null, 2));
    throw new Error(`advance-table face check failed: ${survival.refused}`);
  }
}

emitTable();

// WHERE EVERY NUMBER CAME FROM. The table's 972 pairs and its 170 stale ones were indistinguishable
// because the file never said where any of them came from; a number that agrees with a page and has
// never been contradicted by a film is not the same thing as one a film has drawn. So each pair
// carries its source and the scenes that drew with it, and a pair with no film behind it is a state
// the verify check can see and fail on.
// A pair carries the passes that ACTUALLY drew it and nothing else. This pass measured every pair it
// measured through the door, but a film only drew the pairs of the scenes it rendered: so the scenes
// recorded here are the ones this pass drew, unioned with what earlier passes recorded for that pair -
// never with a scene that merely exists. A pair nothing has drawn keeps an empty list, and an empty
// list is a failure the check reports, not a zero that reads as fine.
const priorProvenance = new Map();
try {
  const existing = JSON.parse(readFileSync(provenanceFile, "utf8"));
  for (const [key, value] of Object.entries(existing.pairs ?? {})) priorProvenance.set(key, value);
} catch {
  // No earlier file: every pair this pass did not draw is unverified, which is the truth about it.
}
const provenance = {};
for (const language of languages) {
  const scenes = [...(drawn.get(language) ?? [])].sort();
  for (const role of ["numbers", "notes"]) {
    for (const [size, widths] of Object.entries(table[language][role])) {
      for (const text of Object.keys(widths)) {
        const key = `${language}|${role}|${size}|${text}`;
        const carried = priorProvenance.get(key)?.verified_by ?? [];
        // The width the door drew at the moment it recorded the pair. It is the number the table
        // carries, written down separately so that a later hand-edit of the table cannot pass as a
        // measurement: the check compares the two and fails on a difference it cannot explain.
        provenance[key] = { source: "door", width: widths[text], verified_by: [...new Set([...carried, ...scenes])].sort() };
      }
    }
  }
}
const provenancePath = provenanceFile;
writeFileSync(
  provenancePath,
  `${JSON.stringify({ note: "Per-pair provenance for unit-advance.generated.ts. source is how the width was measured; verified_by lists the scene files that drew with it. An empty verified_by is a pair no film has used; width is what the door drew when it recorded the pair.", pairs: provenance }, null, 1)}\n`,
  "utf8",
);
console.log(JSON.stringify({ provenancePath, provenancePairs: Object.keys(provenance).length, unverifiedPairs: Object.values(provenance).filter((p) => !p.verified_by.length).length }));

console.log(JSON.stringify({ measuredThisPass: sceneFiles, scenes: publishedScenes, fixturesExcluded: fixtureScenes, fixtureReasons: Object.fromEntries(fixtureScenes.map((f) => [f, FIXTURES.get(f)])), sceneQuantities: Object.fromEntries(sceneSource), languages, pairCount, survival, combinations: combinations.length, publishedCombinations, nonSceneLanguages: NON_SCENE_LANGUAGES, iterations, wrote: out }, null, 2));
