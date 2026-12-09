/** Every advance in the table says where it came from, and every number it carries agrees with what the door drew.
 *
 *  WHY THIS EXISTS. The table held 972 pairs that verified and 170 that were stale, and nothing in the
 *  file said which was which: a number that agrees with a page and has never been contradicted by a
 *  film was indistinguishable from one a film has drawn. Provenance per row is the fix, and this is the
 *  check that keeps it.
 *
 *  WHAT IT REPORTS AND WHAT IT FAILS ON. These are two different things and collapsing them made the
 *  check decoration. It ALWAYS prints, first, how many pairs a film has actually drawn, and then how
 *  many door-measured pairs are still waiting for one; those are states of the work, not faults, and a
 *  check that cannot be green while they are true is a check nobody can act on. It FAILS on exactly two
 *  things:
 *    1. a pair in the table with no provenance entry at all - the file cannot say where that number
 *       came from, and filling the gap with a zero to make the file whole is the same defect as
 *       recording a pass that did not draw the pair;
 *    2. a pair whose recorded width disagrees with the table by more than 1 px - the number on the
 *       sheet is no longer the number the door drew, which is what a hand-edit to make a layout fit
 *       looks like from here.
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const languagesDir = path.resolve(here, "../src/languages");
const tablePath = path.join(languagesDir, "unit-advance.generated.ts");
const provenancePath = path.join(languagesDir, "unit-advance.provenance.generated.json");
const TOLERANCE_PX = 1;

if (!existsSync(provenancePath)) {
  console.log("no per-pair provenance file: the advance table cannot say where any of its numbers came from");
  console.log("not run, unit-advance.provenance.generated.json has not been written by the harvest");
  process.exit(3);
}

const source = readFileSync(tablePath, "utf8");
const from = source.indexOf("= {", source.indexOf("export const UNIT_ADVANCE"));
const to = source.lastIndexOf("};");
const table = JSON.parse(
  source
    .slice(from + 2, to + 1)
    .replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":')
    .replace(/,(\s*[}\]])/g, "$1"),
);
const provenance = JSON.parse(readFileSync(provenancePath, "utf8")).pairs ?? {};

let pairs = 0;
let verified = 0;
let awaiting = 0;
const unrecorded = [];
const disagreements = [];
for (const [language, roles] of Object.entries(table)) {
  for (const role of ["numbers", "notes"]) {
    for (const [size, widths] of Object.entries(roles[role] ?? {})) {
      for (const [text, width] of Object.entries(widths)) {
        pairs += 1;
        const key = `${language}|${role}|${size}|${text}`;
        const entry = provenance[key];
        if (!entry) {
          unrecorded.push(`${language} ${role} ${size} ${JSON.stringify(text)}`);
          continue;
        }
        const drew = Array.isArray(entry.verified_by) && entry.verified_by.length > 0;
        if (drew) verified += 1;
        else awaiting += 1;
        if (typeof entry.width === "number" && Math.abs(entry.width - width) > TOLERANCE_PX) {
          disagreements.push(
            `${language} ${role} ${size} ${JSON.stringify(text)}: table ${width} px, door recorded ${entry.width} px` +
              (drew ? ` (drawn by ${entry.verified_by.join(", ")})` : " (never drawn by a film)"),
          );
        }
      }
    }
  }
}

console.log(`advance-provenance: ${verified} of ${pairs} pairs verified by a film`);
console.log(`advance-provenance: ${awaiting} of ${pairs} pairs are door-measured and await a film`);
console.log(`advance-provenance: ${pairs - unrecorded.length} of ${pairs} pairs name where their number came from`);

if (unrecorded.length || disagreements.length) {
  if (unrecorded.length) {
    console.log(`FAIL ${unrecorded.length} pair(s) have no provenance entry:`);
    for (const line of unrecorded.slice(0, 10)) console.log(`  unrecorded: ${line}`);
  }
  if (disagreements.length) {
    console.log(`FAIL ${disagreements.length} pair(s) disagree with what the door drew by more than ${TOLERANCE_PX} px:`);
    for (const line of disagreements.slice(0, 10)) console.log(`  disagree: ${line}`);
  }
  process.exit(1);
}

console.log(
  `advance-provenance: green - every pair names its source and no number on the sheet is more than ${TOLERANCE_PX} px from what the door drew` +
    (awaiting ? `; ${awaiting} pair(s) still wait for a film` : ""),
);
