import { describe, expect, it } from "vitest";

import { quantityText, type SceneQuantity } from "./scene.js";
import { QUANTITY_INK_ON_DARK, QUANTITY_INK_ON_LIGHT, TOKENS, quantityInk, type LanguageId } from "./tokens.js";

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => channel(Number.parseInt(h.slice(i, i + 2), 16))) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const LANGUAGES = Object.keys(TOKENS) as LanguageId[];

function quantity(update: Partial<SceneQuantity> = {}): SceneQuantity {
  return {
    metric: "energy efficiency against a natural gas boiler",
    unit: "times a gas boiler",
    unit_ar: "أضعاف كفاءة غلاية الغاز",
    value: 3,
    scope: "IEA 2022",
    comparison: "range 3-5 times",
    ...update,
  };
}

describe("the quantity ink accessor", () => {
  // The value's colour follows the ground, so a component never chooses it. A component that picked
  // the light ink on a dark language would clear nothing, and a component that picked its own accent
  // would draw the value in the one colour the two-ink decision rules out.
  it("gives every light language the light ink and every dark language the dark ink", () => {
    for (const language of LANGUAGES) {
      expect(quantityInk(language)).toBe(TOKENS[language].dark ? QUANTITY_INK_ON_DARK : QUANTITY_INK_ON_LIGHT);
    }
  });

  it("clears 4.5:1 on each language's own ground", () => {
    for (const language of LANGUAGES) {
      expect(contrast(quantityInk(language), TOKENS[language].surfaces[0] ?? "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("is never the language's own accent", () => {
    for (const language of LANGUAGES) {
      expect(quantityInk(language)).not.toBe(TOKENS[language].signal);
    }
  });

  it("refuses a language it does not know instead of falling back to a default ink", () => {
    expect(() => quantityInk("swiss-motio" as LanguageId)).toThrow(/unknown visual language/);
  });
});

describe("the value line", () => {
  it("prints the number with the unit the film states, not the English one", () => {
    expect(quantityText(quantity())).toBe("3 أضعاف كفاءة غلاية الغاز");
    expect(quantityText(quantity())).not.toContain("gas boiler");
  });

  // The source states 47.3% and 0.5 of the original. Rounding either to a whole number, or turning
  // the share into 50%, would print a fact the source did not write.
  it("keeps the value the source states, including a decimal", () => {
    expect(quantityText(quantity({ value: 47.3, unit_ar: "بالمئة تذكر" }))).toBe("47.3 بالمئة تذكر");
    expect(quantityText(quantity({ value: 0.5, unit_ar: "من الأصل" }))).toBe("0.5 من الأصل");
  });

  it("prints a range when the source states one", () => {
    expect(quantityText(quantity({ value: 3, value_max: 5 }))).toBe("3-5 أضعاف كفاءة غلاية الغاز");
  });

  it("does not print a range when both bounds are the same number", () => {
    expect(quantityText(quantity({ value: 4, value_max: 4, unit_ar: "أقمار" }))).toBe("4 أقمار");
  });

  it("falls back to the English unit only when the film states no Arabic one", () => {
    expect(quantityText(quantity({ unit_ar: undefined }))).toBe("3 times a gas boiler");
  });

  it("never returns a bare number when a unit exists", () => {
    for (const unit_ar of ["أقمار", "ساعة ذرية", "من الأصل", "بالمئة من المباني"]) {
      expect(quantityText(quantity({ unit_ar }))).toMatch(/ \S/);
    }
  });
});
