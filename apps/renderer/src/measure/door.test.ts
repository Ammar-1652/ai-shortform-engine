/**
 * The measurement door is reachable only from the harvest.
 *
 * `ValueLineBody` draws a value line without the refusal `ValueLine` keeps, so that the advance
 * harvest can measure a string the table does not carry yet. That is a bypass unless something
 * proves the drawing path cannot reach it: a flag on the drawing path would be opened to unblock a
 * film within a month. This test is the something. It reads the source rather than trusting a
 * convention, and it fails if any file in the drawing bundle imports the measure entry or the body.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(here, "..");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === "measure" ? [] : walk(full);
    return /\.tsx?$/.test(name) ? [full] : [];
  });
}

describe("the measure door", () => {
  it("is not imported by anything in the drawing bundle", () => {
    const offenders = walk(src)
      .filter((file) => /from\s+["'][^"']*\/measure(\/|["'])/.test(readFileSync(file, "utf8")))
      .map((file) => path.relative(src, file));
    expect(offenders).toEqual([]);
  });

  it("is not imported by the drawing bundle's entry, which registers its own root", () => {
    const entry = readFileSync(path.join(src, "hero", "index.tsx"), "utf8");
    expect(entry).not.toMatch(/measure/);
    expect(entry).toMatch(/registerRoot/);
  });

  it("keeps the refusal on the component a film draws with", () => {
    const valueLine = readFileSync(path.join(src, "languages", "ValueLine.tsx"), "utf8");
    const drawPath = valueLine.slice(valueLine.indexOf("export function ValueLine("));
    expect(drawPath).toMatch(/assertAdvances\(/);
    const body = valueLine.slice(valueLine.indexOf("export function ValueLineBody("), valueLine.indexOf("export function ValueLine("));
    expect(body).not.toMatch(/assertAdvances\(/);
  });
});
