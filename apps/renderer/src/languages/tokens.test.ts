import { describe, expect, it } from "vitest";

import { QUANTITY_INK, TOKENS } from "./tokens.js";

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => channel(Number.parseInt(h.slice(i, i + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("the one quantity colour", () => {
  // One colour for a measured value in every language. The floor is 3:1, the large-text threshold,
  // and the worst ground is the one that binds: swiss's paper and blueprint's blue.
  it.each(Object.entries(TOKENS))("clears 3:1 on %s's ground", (_language, tokens) => {
    expect(contrast(QUANTITY_INK, tokens.surfaces[0])).toBeGreaterThanOrEqual(3);
  });

  // The finding that makes the choice narrow rather than arbitrary: no single colour reaches the
  // body-text threshold of 4.5:1 on all six grounds, because blueprint's mid-blue and swiss's paper
  // bracket the achievable luminance.
  it("cannot reach 4.5:1 on every ground, which is why the floor is 3:1", () => {
    const worst = Math.min(...Object.values(TOKENS).map((tokens) => contrast(QUANTITY_INK, tokens.surfaces[0])));
    expect(worst).toBeLessThan(4.5);
    expect(worst).toBeGreaterThanOrEqual(3);
  });
});
