import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { deriveRows, labelBandFor, labelLines } from "./Blueprint.js";

const here = dirname(fileURLToPath(import.meta.url));
const BAND = 1248;
const VOID_FLOOR = Math.round(BAND * 0.1);
const SHEET_WIDTH = 912;

function bandsFor(labels: string[]): { rowBands: number[]; rows: number; plateWidth: number } {
  const columns = labels.length >= 4 ? 3 : 2;
  const rows = Math.ceil(labels.length / columns);
  const plateWidth = (SHEET_WIDTH - 100) / columns - 30;
  const charsPerLine = Math.max(8, Math.floor((plateWidth - 40) / 13));
  const rowBands: number[] = [];
  labels.forEach((label, index) => {
    const row = Math.floor(index / columns);
    rowBands[row] = Math.max(rowBands[row] ?? 0, labelBandFor(labelLines(label, charsPerLine)));
  });
  return { rowBands, rows, plateWidth };
}

describe("the row layout is derived, not fitted", () => {
  it("spends the whole band exactly, for every scene it is given", () => {
    const scene = JSON.parse(readFileSync(resolve(here, "spacing-scene.generated.json"), "utf8"));
    const labels: string[] = scene.scene.nodes.map((node: { label: string }) => node.label);
    const { rowBands } = bandsFor(labels);
    const layout = deriveRows({ band: BAND, rowBands, voidFloor: VOID_FLOOR });
    expect(layout.ok).toBe(true);
    if (!layout.ok) return;
    const spent =
      layout.plateHeight * rowBands.length +
      rowBands.reduce((total, band) => total + band, 0) +
      layout.rowGap * (rowBands.length - 1);
    expect(spent).toBeCloseTo(BAND, 6);
  });

  it("keeps the empty strip between rows inside the void floor", () => {
    const scene = JSON.parse(readFileSync(resolve(here, "spacing-scene.generated.json"), "utf8"));
    const labels: string[] = scene.scene.nodes.map((node: { label: string }) => node.label);
    const { rowBands } = bandsFor(labels);
    const layout = deriveRows({ band: BAND, rowBands, voidFloor: VOID_FLOOR });
    if (!layout.ok) throw new Error(layout.reason);
    expect(layout.rowGap).toBeLessThanOrEqual(VOID_FLOOR);
  });

  it("takes a five-line and a six-line label without shaving the plate", () => {
    for (const lines of [5, 6]) {
      const band = labelBandFor(lines);
      const layout = deriveRows({ band: BAND, rowBands: [band, band], voidFloor: VOID_FLOOR });
      expect(layout.ok).toBe(true);
      if (!layout.ok) continue;
      expect(layout.plateHeight).toBeGreaterThanOrEqual(160);
    }
  });

  it("refuses with the numbers when the plate cannot reach its minimum", () => {
    const band = labelBandFor(6);
    const layout = deriveRows({ band: BAND, rowBands: [band, band, band, band], voidFloor: VOID_FLOOR });
    expect(layout.ok).toBe(false);
    if (layout.ok) return;
    expect(layout.reason).toContain("minimum is 160");
    expect(layout.reason).toContain("4 rows");
  });
});
