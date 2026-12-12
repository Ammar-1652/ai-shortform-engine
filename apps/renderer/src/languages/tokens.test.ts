import { describe, expect, it } from "vitest";

import { MAX_EMPTY_STRIP, QUANTITY_INK_ON_DARK, QUANTITY_INK_ON_LIGHT, QUANTITY_INK_REJECTED, TOKENS } from "./tokens.js";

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

function lab(hex: string): [number, number, number] {
  const [r, g, b] = rgb(hex).map(channel) as [number, number, number];
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? t ** (1 / 3) : 7.787 * t + 16 / 116);
  const [fx, fy, fz] = [f(X), f(Y), f(Z)];
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function deltaE(a: string, b: string): number {
  const [la, lb] = [lab(a), lab(b)];
  return Math.hypot(la[0] - lb[0], la[1] - lb[1], la[2] - lb[2]);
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

  // Contrast is not the only limit on the dark ink: it has to stay a colour of its own beside the
  // ink and the signal it is drawn next to. Past this it reads as body text rather than as a value.
  it("stays 25 deltaE clear of every ink and signal it lives beside", () => {
    for (const tokens of Object.values(TOKENS)) {
      expect(deltaE(QUANTITY_INK_ON_DARK, tokens.ink)).toBeGreaterThanOrEqual(25);
      expect(deltaE(QUANTITY_INK_ON_DARK, tokens.signal)).toBeGreaterThanOrEqual(25);
      expect(deltaE(QUANTITY_INK_ON_LIGHT, tokens.ink)).toBeGreaterThanOrEqual(25);
      expect(deltaE(QUANTITY_INK_ON_LIGHT, tokens.signal)).toBeGreaterThanOrEqual(25);
    }
  });

  // The rejected single hex, kept so it cannot be re-proposed as a simplification.
  it("rejects the single hex, which topped out at 3.06:1", () => {
    const worst = Math.min(...Object.values(TOKENS).map((tokens) => contrast(QUANTITY_INK_REJECTED, ground(tokens))));
    expect(worst).toBeLessThan(4.5);
    expect(worst).toBeGreaterThan(3);
  });
});

describe("the air a language may leave between its own elements", () => {
  it("declares a limit for every language, as a positive whole number of px", () => {
    for (const language of Object.keys(TOKENS) as (keyof typeof TOKENS)[]) {
      const limit = MAX_EMPTY_STRIP[language];
      expect(Number.isInteger(limit), `${language} declares ${limit}`).toBe(true);
      expect(limit, `${language} declares ${limit}`).toBeGreaterThan(0);
    }
    // A limit that was a share of the band would be one number for every language; the measured strips
    // span 35 px to 529 px, so the declaration has to be able to say both.
    expect(MAX_EMPTY_STRIP["swiss-motion"]).toBeGreaterThan(MAX_EMPTY_STRIP["whiteboard"] * 10);
  });
});
