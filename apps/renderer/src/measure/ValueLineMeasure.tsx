/**
 * The advance harvest's own page: the app's value-line spans, drawn to be measured.
 *
 * This file exists because the drawing path refuses. `ValueLine` refuses to draw a string the
 * advance table does not carry, and the table can only be filled by drawing the string - a refusal
 * that blocks the instrument which satisfies it is a gate nobody can pass. So the instrument gets its
 * own entry (`src/measure/index.tsx`) which the drawing bundle never imports; `door.test.ts` asserts
 * that separation, and the refusal stays where a film must keep it.
 *
 * It draws `ValueLineBody`, the same spans `ValueLine` draws, rather than a probe imitating them: a
 * probe span resolved the fallback face once and measured 114.02 px for a string the frames drew at
 * 122.78.
 */
import { AbsoluteFill } from "remotion";

import { ValueLineBody } from "../languages/ValueLine.js";
import { tokens, type LanguageId } from "../languages/tokens.js";
import type { SceneQuantity } from "../languages/scene.js";

export type MeasureItem = { quantity: SceneQuantity; rowWidth: number };

/** A single string to measure, for the strings a component derives rather than a scene carrying them.
 *
 *  The meta card draws "تذكر" at its call site; no scene file contains that string, so a harvest that
 *  enumerates scenes covers every string a scene carries and still misses every string a component
 *  makes up. The film names those in its own refusal, and this is how they get measured: same face,
 *  same size, same weight as the span that will draw them. */
export type MeasureProbe = { text: string; role: "number" | "unit" | "side"; size: number };

export type MeasureProps = { language: LanguageId; items: MeasureItem[]; probes?: MeasureProbe[] };

const ARABIC = /[\u0600-\u06FF]/;

export function ValueLineMeasure({ language, items, probes = [] }: MeasureProps) {
  const t = tokens(language);
  // Every size the app can draw a value line at, read from the language's own scale. A width is only
  // a width at a size, so the page draws the string at each one rather than at a token of our
  // choosing: a page measuring at body while the table claims 96 is measuring something other than
  // what it reports.
  const sizes = [...new Set([t.type.display, t.type.headline, t.type.body, t.type.note])].sort((a, b) => b - a);
  return (
    <AbsoluteFill style={{ backgroundColor: "#ffffff" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 40, padding: 20 }}>
        {items.flatMap((item, itemIndex) => {
          const rtl = ARABIC.test(item.quantity.unit_ar ?? "");
          return sizes.map((size) => (
            <div
              key={`measure-${itemIndex}-${size}`}
              data-measure-item={itemIndex}
              data-measure-size={size}
              style={{ width: item.rowWidth, fontFamily: rtl ? t.fontArabic : t.fontLatin }}
            >
              <ValueLineBody
                language={language}
                quantity={item.quantity}
                size={size}
                unitSize={size}
                align="left"
                rtl={rtl}
              />
            </div>
          ));
        })}
        {probes.map((probe, index) => (
          <div
            key={`probe-${index}`}
            data-probe-size={probe.size}
            data-probe-role={probe.role}
            style={{
              fontFamily: ARABIC.test(probe.text) ? t.fontArabic : t.fontLatin,
              fontSize: probe.size,
              lineHeight: 1.08,
              fontWeight: probe.role === "number" ? 700 : 400,
              fontVariantNumeric: probe.role === "number" ? "tabular-nums" : "normal",
              whiteSpace: "nowrap",
              display: "inline-block",
              width: "fit-content",
            }}
          >
            {probe.text}
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
}
