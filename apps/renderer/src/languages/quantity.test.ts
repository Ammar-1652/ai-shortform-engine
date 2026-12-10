import { describe, expect, it } from "vitest";

import { quantityText, unitLabel, valueLine, type SceneQuantity } from "./scene.js";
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
    expect(quantityText(quantity())).toBe("\u20663\u2069 أضعاف كفاءة غلاية الغاز");
    expect(quantityText(quantity())).not.toContain("gas boiler");
  });

  // The source states 47.3% and 0.5 of the original. Rounding either to a whole number, or turning
  // the share into 50%, would print a fact the source did not write.
  it("keeps the value the source states, including a decimal", () => {
    expect(quantityText(quantity({ value: 47.3, unit_ar: "بالمئة تذكر" }))).toBe("\u206647.3\u2069 بالمئة تذكر");
    expect(quantityText(quantity({ value: 0.5, unit_ar: "من الأصل" }))).toBe("\u20660.5\u2069 من الأصل");
  });

  it("prints a range when the source states one", () => {
    expect(quantityText(quantity({ value: 3, value_max: 5 }))).toBe("\u20663-5\u2069 أضعاف كفاءة غلاية الغاز");
  });

  it("does not print a range when both bounds are the same number", () => {
    expect(quantityText(quantity({ value: 4, value_max: 4, unit_ar: "أقمار" }))).toBe("\u20664\u2069 أقمار");
  });

  it("falls back to the English unit only when the film states no Arabic one", () => {
    expect(quantityText(quantity({ unit_ar: undefined }))).toBe("\u20663\u2069 times a gas boiler");
  });

  // An empty Arabic unit is a present value, and `??` accepted it: the line printed a bare number
  // with the English unit sitting unused beside it. The fallback has to look at the text, not at
  // whether the field exists.
  it("falls back to the English unit when the Arabic one is present but empty", () => {
    expect(quantityText(quantity({ unit_ar: "" }))).toBe("\u20663\u2069 times a gas boiler");
  });

  it("prints the English unit under a value line when the Arabic one is empty", () => {
    expect(unitLabel(quantity({ unit_ar: "" }))).toBe("times a gas boiler");
  });

  it("never returns a bare number when a unit exists", () => {
    for (const unit_ar of ["أقمار", "ساعة ذرية", "من الأصل", "بالمئة من المباني"]) {
      expect(quantityText(quantity({ unit_ar }))).toMatch(/ \S/);
    }
  });
});


describe("the value line's rows", () => {
  it("is one row and one unit for a single value", () => {
    const line = valueLine(quantity());
    expect(line.rows).toEqual([{ number: "\u20663\u2069" }]);
    expect(line.unit).toBe("أضاف كفاءة غلاية الغاز".replace("أضاف", "أضعاف"));
  });

  it("keeps a range in one row", () => {
    expect(valueLine(quantity({ value: 3, value_max: 5 })).rows).toEqual([{ number: "\u20663-5\u2069" }]);
  });

  // The comparison is the quantity, so it is two rows, each number beside the side it belongs to,
  // and the unit once. A line printing 47.3 and 36.7 with no sides would be unreadable.
  it("is two rows with their sides for a comparison", () => {
    const line = valueLine(
      quantity({ value: 47.3, value_second: 36.7, unit_ar: "بالمئة تذكر",
                 comparison_ar: { first: "التكرار المتباعد", second: "الحشو" } }),
    );
    expect(line.rows).toEqual([
      { number: "\u206647.3%\u2069", side: "التكرار المتباعد" },
      { number: "\u206636.7%\u2069", side: "الحشو" },
    ]);
    // The numeral carries its own percent sign, so the unit no longer says "percent" again.
    expect(line.unit).toBe("تذكر");
  });

  it("keeps the sides in the order their numbers are stated", () => {
    const line = valueLine(
      quantity({ value: 47.3, value_second: 36.7, comparison_ar: { first: "أ", second: "ب" } }),
    );
    expect(line.rows.map((row) => `${row.number} ${row.side}`)).toEqual(["\u206647.3\u2069 أ", "\u206636.7\u2069 ب"]);
  });
});


describe("the isolation around a number", () => {
  // The prose wraps every number in U+2066 ... U+2069 with the percent sign outside. The value line
  // prints the same number as the statement, so it prints the same characters: these are the exact
  // code points of "47.3" isolated, not a string that happens to look right.
  it("is the prose's own treatment, code point for code point", () => {
    const text = quantityText(quantity({ value: 47.3, unit_ar: "بالمئة تذكر" }));
    expect([...text.slice(0, 6)].map((character) => character.codePointAt(0))).toEqual([
      0x2066, 0x34, 0x37, 0x2e, 0x33, 0x2069,
    ]);
    expect(text.slice(6, 7)).toBe(" ");
  });

  it("isolates each number of a comparison separately", () => {
    const line = valueLine(
      quantity({ value: 47.3, value_second: 36.7, comparison_ar: { first: "أ", second: "ب" } }),
    );
    for (const row of line.rows) {
      const characters = [...row.number];
      expect(characters[0]?.codePointAt(0)).toBe(0x2066);
      expect(characters[characters.length - 1]?.codePointAt(0)).toBe(0x2069);
    }
  });
});
