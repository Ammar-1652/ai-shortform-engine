/**
 * The value line: the scene's headline quantity, drawn as a value rather than encoded in a shape.
 *
 * It is one element in every language, in the quantity ink, so the same fact is stated the same way
 * six times. The size and the box come from the caller, because where the line sits is the language's
 * own composition. The line never picks its own colour, and it never draws a size its language does
 * not declare.
 *
 * The unit rides on the number's own line at note size. Stacked under it, it costs 31.2 px in every
 * language and reads as a stray fragment below the figure rather than as the figure's unit.
 */

import { quantityInk, tokens, type LanguageId } from "./tokens.js";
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

/** A value line may only be drawn at a size the language already declares.
 *
 *  The rule is that the line takes its space from slack and never from the type size. A caller that
 *  cannot find the space can always make the defect disappear by passing a smaller number, and
 *  nothing downstream would notice: the film still renders, the line still reads, and the type
 *  scale it was supposed to hold has quietly moved. This refuses that with the numbers instead, so
 *  a language that does not fit comes back as a decision rather than as a smaller font. */
export function assertDeclaredSize(language: LanguageId, size: number, unitSize: number): void {
  const scale = tokens(language).type;
  const declared = [scale.display, scale.headline, scale.body, scale.note];
  for (const [field, value] of [["size", size], ["unitSize", unitSize]] as const) {
    if (!declared.includes(value)) {
      throw new Error(
        `value line (${language}): ${field} ${value} px is not in the type scale ` +
          `[display ${scale.display}, headline ${scale.headline}, body ${scale.body}, note ${scale.note}] - ` +
          `the line takes its space from slack, not from the type size`,
      );
    }
  }
}

/** Where the block sits inside its own row, as a measurement can read it.
 *
 *  `flex-start` and `flex-end` are relative to the writing direction, so under `direction: rtl` the
 *  inline axis starts at the right edge and `flex-end` puts a block on the LEFT. That is not a
 *  theory: the swiss still at frame 76 asked for align="right" on an RTL row and drew the value
 *  block hard against the left paper edge, ending at x 418 of a row that runs to 1008, with 590 px
 *  of the row empty on the right and both Arabic labels reading as clipped against the paper edge.
 *  Every clearance and margin gate passed, because every box was inside its own limit. The mapping
 *  is inverted here, and the anchoring check below is what a gate can measure to catch it. */
/** The floor between two elements: the cap height of the smaller one, read from the note size.
 *
 *  One number, one home. The value line used 0.75 of the note size between its number, unit and
 *  label, and whiteboard used 12 px between its label and its line, which is 7.5 px under the same
 *  rule: a floor applied at one site and not another is the same defect as a gate nothing calls. */
export function separationFloor(noteSize: number): number {
  return noteSize * 0.75;
}

export function crossAxisAlign(align: "left" | "right" | "center", rtl: boolean): string {
  if (align === "center") return "center";
  const end = rtl ? "flex-start" : "flex-end";
  const start = rtl ? "flex-end" : "flex-start";
  return align === "right" ? end : start;
}

export type AnchoringInput = {
  /** The side the composition's ink hangs from. */
  side: "left" | "right";
  /** The frame margin the composition uses, in px. */
  margin: number;
  frameWidth: number;
  /** The value block's own ink box. */
  blockLeft: number;
  blockRight: number;
  /** The row the block sits in. */
  rowLeft: number;
  rowRight: number;
  /** How far the block's ink-side edge may sit from the row's, in px. */
  tolerance?: number;
};

/** The checks that catch a block packed against the wrong edge of its own row.
 *
 *  A box being inside its clearance is not the same as a block being in the right place. These read
 *  the block's rect against its row's rect and the frame's margin: the block's ink-side edge has to
 *  meet the row's ink-side edge, and the empty width has to fall on the far side. The swiss still
 *  fails the second check by 590 px, which is the figure that makes this measurable rather than a
 *  matter of taste. */
export function anchoringViolations(input: AnchoringInput): string[] {
  const tolerance = input.tolerance ?? 2;
  const violations: string[] = [];
  const side = input.side;
  const nearEdge = side === "right" ? input.blockRight : input.blockLeft;
  const rowEdge = side === "right" ? input.rowRight : input.rowLeft;
  const farEdge = side === "right" ? input.blockLeft : input.blockRight;
  const rowFar = side === "right" ? input.rowLeft : input.rowRight;
  const inkSideVoid = side === "right" ? rowEdge - nearEdge : nearEdge - rowEdge;
  if (Math.abs(inkSideVoid) > tolerance) {
    violations.push(
      `the block leaves ${inkSideVoid.toFixed(1)} px of void on the ${side} side of its own row ` +
        `(block ${side} edge ${nearEdge.toFixed(1)}, row ${side} edge ${rowEdge.toFixed(1)}); ` +
        `the composition hangs from the ${side}`,
    );
  }
  const farVoid = side === "right" ? farEdge - rowFar : rowFar - farEdge;
  if (farVoid < -tolerance) {
    violations.push(`the block runs ${Math.abs(farVoid).toFixed(1)} px past its row on the far side`);
  }
  const frameMargin = side === "right" ? input.frameWidth - nearEdge : nearEdge;
  if (Math.abs(frameMargin - input.margin) > tolerance + 8) {
    violations.push(
      `the block's ${side} edge sits ${frameMargin.toFixed(1)} px from the frame, against the ` +
        `composition's ${input.margin} px margin`,
    );
  }
  return violations;
}

export function ValueLine({ language, quantity, size, unitSize, align = "left", rtl = false }: ValueLineProps) {
  assertDeclaredSize(language, size, unitSize);
  const line = valueLine(quantity);
  const ink = quantityInk(language);
  const alignItems = crossAxisAlign(align, rtl);
  // The gap between the number, its unit and its label is the separation floor for the smallest of
  // the three, which is the note-size cap height, not a fraction of the value's size. At 96 px with a
  // 26 px note the old 0.18 em gap drew 17.3 px between the number and its unit and 17.2 px between
  // the unit and the label, under a 19 px floor twice inside one line, and the suite said nothing
  // because the line's children were not obstacles and so were never a pair. They are obstacles now.
  const innerGap = Math.max(size * 0.18, separationFloor(unitSize));
  return (
    <div
      data-value-line={quantity.metric}
      data-value-rows={line.rows.length}
      data-value-align={align}
      data-value-align-item={alignItems}
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems,
        color: ink,
        direction: rtl ? "rtl" : "ltr",
        textAlign: align,
      }}
    >
      {line.rows.map((row, index) => (
        <div
          key={`value-${index}`}
          data-value-row={`${row.number}${row.side ? ` ${row.side}` : ""}`}
          style={{ display: "flex", alignItems: "baseline", gap: innerGap }}
        >
          <span
            data-obstacle={`value-number-${index}`}
            style={{ fontSize: size, lineHeight: 1.08, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}
          >
            {row.number}
          </span>
          {line.unit ? (
            <span data-obstacle={`value-unit-${index}`} data-value-unit={line.unit} style={{ fontSize: unitSize, lineHeight: 1.08 }}>
              {line.unit}
            </span>
          ) : null}
          {row.side ? (
            <span data-obstacle={`value-side-${index}`} style={{ fontSize: unitSize, lineHeight: 1.08 }}>
              {row.side}
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
}
