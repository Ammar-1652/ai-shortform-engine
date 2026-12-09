/**
 * The value line: the scene's headline quantity, drawn as a value rather than encoded in a shape.
 *
 * It is one element in every language, in the quantity ink, so the same fact is stated the same way
 * six times. The size and the box come from the caller, because where the line sits is the language's
 * own composition: inside a label hull for iso, blueprint, pictogram and whiteboard, inside the card
 * for dark-keynote, and in swiss's third statement row. The line never picks its own colour.
 */

import { quantityInk, type LanguageId } from "./tokens.js";
import { valueLine, type SceneQuantity } from "./scene.js";

export type ValueLineProps = {
  language: LanguageId;
  quantity: SceneQuantity;
  /** The value's type size in px. Never chosen to make the line fit: the caller reserves the space. */
  size: number;
  /** The unit's size, usually the language's note size. */
  unitSize: number;
  align?: "left" | "right" | "center";
  /** Row direction: Arabic side names read right to left. */
  rtl?: boolean;
};

export function ValueLine({ language, quantity, size, unitSize, align = "left", rtl = false }: ValueLineProps) {
  const line = valueLine(quantity);
  const ink = quantityInk(language);
  return (
    <div
      data-value-line={quantity.metric}
      data-value-rows={line.rows.length}
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: align === "right" ? "flex-end" : align === "center" ? "center" : "flex-start",
        color: ink,
        direction: rtl ? "rtl" : "ltr",
        textAlign: align,
      }}
    >
      {line.rows.map((row, index) => (
        <div
          key={`value-${index}`}
          data-value-row={`${row.number}${row.side ? ` ${row.side}` : ""}`}
          style={{ display: "flex", alignItems: "baseline", gap: size * 0.18 }}
        >
          <span style={{ fontSize: size, lineHeight: 1.08, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
            {row.number}
          </span>
          {row.side ? <span style={{ fontSize: unitSize, lineHeight: 1.2 }}>{row.side}</span> : null}
        </div>
      ))}
      {line.unit ? (
        <div data-value-unit={line.unit} style={{ fontSize: unitSize, lineHeight: 1.2 }}>
          {line.unit}
        </div>
      ) : null}
    </div>
  );
}
