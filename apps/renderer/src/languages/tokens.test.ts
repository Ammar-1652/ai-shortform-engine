import { describe, expect, it } from "vitest";

import { QUANTITY_INK_ON_DARK, QUANTITY_INK_ON_LIGHT, QUANTITY_INK_REJECTED, TOKENS } from "./tokens.js";

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function rgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map(channel) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

function hue(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  if (delta === 0) return 0;
  const h = max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return (h * 60 + 360) % 360;
}

const ground = (tokens: { surfaces: string[] }): string => tokens.surfaces[0] ?? "#FFFFFF";
const lightGrounds = Object.values(TOKENS).filter((tokens) => !tokens.dark);
const darkGrounds = Object.values(TOKENS).filter((tokens) => tokens.dark);

describe("the quantity ink", () => {
  // One identity, two lightnesses: a measured value is drawn in the quantity ink in every language,
  // never in the language's own accent. The lightness follows the ground.
  it("clears 4.5:1 on every light ground", () => {
    for (const tokens of lightGrounds) {
      expect(contrast(QUANTITY_INK_ON_LIGHT, ground(tokens))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("clears 4.5:1 on every dark ground", () => {
    for (const tokens of darkGrounds) {
      expect(contrast(QUANTITY_INK_ON_DARK, ground(tokens))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("is one hue, so the two lightnesses are the same colour", () => {
    expect(Math.abs(hue(QUANTITY_INK_ON_LIGHT) - hue(QUANTITY_INK_ON_DARK))).toBeLessThan(1);
  });

  it("is never the language's own accent", () => {
    for (const tokens of Object.values(TOKENS)) {
      expect(QUANTITY_INK_ON_LIGHT).not.toBe(tokens.signal);
      expect(QUANTITY_INK_ON_DARK).not.toBe(tokens.signal);
    }
  });

  // The rejected single hex, kept so it cannot be re-proposed as a simplification.
  it("rejects the single hex, which topped out at 3.06:1", () => {
    const worst = Math.min(...Object.values(TOKENS).map((tokens) => contrast(QUANTITY_INK_REJECTED, ground(tokens))));
    expect(worst).toBeLessThan(4.5);
    expect(worst).toBeGreaterThan(3);
  });
});
