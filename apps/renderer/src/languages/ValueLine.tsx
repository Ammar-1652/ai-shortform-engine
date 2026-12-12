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

import { fontFor } from "./tokens.js";
import { UNIT_ADVANCE } from "./unit-advance.generated.js";
import { quantityInk, tokens, type LanguageId } from "./tokens.js";
import { valueLine, type SceneQuantity, type ValueLine as ValueLineData } from "./scene.js";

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
  /** The width the line was given. When the line cannot fit it, the unit goes under the number and
   *  the caller's height prediction reserves the extra row: a block that fits only because the
   *  string happens to be short is not laid out, it is lucky. */
  rowWidth?: number;
};

/** Where a language's value line hangs from, declared once per language.
 *
 *  The anchoring gate needs to know which edge the block is supposed to meet. Swiss and iso hang
 *  their line off the page's right margin. Keynote's sits inside its claim card and pictogram's
 *  inside its label column, so the block meets the edge of its own row and the page margin says
 *  nothing about it. Written as a contract rather than inferred per film: a gate that assumed the
 *  page margin for every language failed six correct compositions the first time it was pointed at
 *  them. */
export type ValueAnchor = {
  mode: "frame" | "row";
  /** The composition's margin, for a frame-anchored line. Unused when the mode is "row". */
  margin?: number;
};

/** Where a language's value line is allowed to sit, declared once per language.
 *
 *  A declaration is only worth having if it can be contradicted, so each mode is a claim the gate
 *  checks against the drawn ink with numbers attached:
 *
 *  - "band": the line's row sits inside the language's band.
 *  - "caption-slack": the line sits in the slack between the band's foot and the caption, at least
 *    separationFloor below the foot and at least separationFloor above the caption's ink top. A
 *    mode string that simply exempted a language from the band check would be a blanket permission
 *    with a comment on it.
 *  - "row": the line's ink sits inside its own row's ink bounds, with the floor on both sides.
 *
 *  iso and swiss place their line below the band on purpose - iso in the caption slack, swiss in a
 *  caption row - and a gate that assumed the band for every language read both as overflow. */
export type ValuePlacement = { mode: "band" | "caption-slack" | "row" };

export const VALUE_PLACEMENT: Record<LanguageId, ValuePlacement> = {
  "swiss-motion": { mode: "row" },
  "swiss-motion-fixture": { mode: "row" },
  "iso-infographic": { mode: "caption-slack" },
  "dark-keynote": { mode: "band" },
  blueprint: { mode: "band" },
  "pictogram-motion": { mode: "band" },
  whiteboard: { mode: "band" },
};

export const VALUE_ANCHOR: Record<LanguageId, ValueAnchor> = {
  "swiss-motion": { mode: "frame", margin: 72 },
  "swiss-motion-fixture": { mode: "frame", margin: 72 },
  "iso-infographic": { mode: "frame", margin: 84 },
  "dark-keynote": { mode: "row" },
  "pictogram-motion": { mode: "row" },
  blueprint: { mode: "row" },
  whiteboard: { mode: "row" },
};

/** The side a line hangs from, read from the alignment it is actually drawn with.
 *
 *  This was a hand-written `side: "right"` per language until the whiteboard film proved it wrong:
 *  its line is centred in its row, so it has equal void on both sides by design, and a declaration
 *  that called it right-anchored reported 28.1 px of void on the right of a correct block. The
 *  declaration that cannot go stale is the one the layout performs: the resolved cross-axis
 *  alignment, inverted for RTL exactly as the box itself is. */
export function anchoredSide(align: "left" | "right" | "center", rtl: boolean): "left" | "right" | "centre" {
  const alignItems = crossAxisAlign(align, rtl);
  if (alignItems === "center") return "centre";
  // flex-start is the reading edge: the physical right in an RTL row, the physical left in an LTR
  // one. Reading it back as "left" without inverting is how every Arabic film in the eighteen-film
  // pass reported a block drawn at the right as hanging from the left: nine films, one violation
  // each, all of them the derivation and none of them the composition. Planted in both directions
  // in valueLine.test.ts, because a derivation that answers "right" for everything would be the
  // same bug wearing the fix.
  if (alignItems === "flex-start") return rtl ? "right" : "left";
  return rtl ? "left" : "right";
}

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
  // Half the label's size, which is the rule the block is judged by: 20 px at a note of 40. The frame
  // then shows an ink gap of about 24, because the numeral's side bearing and the label's last letter
  // add to the box gap rather than filling it. Measured on the settled frame at 800: 24 px.
  return noteSize * 0.5;
}

/**
 * Extra space between a number and the label beside it, on top of the separation floor.
 *
 * Zero: the floor itself is the rule (half the label's size), and the frame is what says whether the
 * ink gap it produces reads as one object or two. A first attempt added 14 px on a remembered 11 px
 * ink gap and drew 48, well past the 24 the block is allowed, so the allowance is not a knob to keep.
 */
export const LABEL_INK_GAP_ALLOWANCE = 0;

/** How many lines a side phrase takes in a value row. The side is drawn at the note size beside the
 *  number and its unit, so it has the row's width less what those two take and the two separation
 *  gaps. Arabic sets about half a character per px of type size, the estimate `labelLines` already
 *  uses in blueprint. */
export function sideLines(sideAdvance: number, longestWordAdvance: number, available: number): number {
  if (!sideAdvance) return 1;
  // A flex row shrinks a text item to its longest word before it lets the row overflow, so the side
  // never gets less than one word however tight the row is.
  return Math.max(1, Math.ceil(sideAdvance / Math.max(longestWordAdvance, available, 1)));
}

/** The height a value line draws, which is what a band holding one has to reserve.
 *
 *  It cannot be derived from the type alone: a side phrase wraps inside its row, and how many lines it
 *  takes depends on the font and on what the number and its unit leave of the row. Measured on the
 *  settled frames, one row is body x 1.08 in all six languages, and a two-row comparison draws 207.34
 *  in swiss, 126.14 in whiteboard, 90.72 in iso, 144.31 in keynote, 133.63 in blueprint and 119.67 in
 *  pictogram. Four of the six are taller than two line boxes, which is why a band reserving
 *  `body * 1.08 * rows` holds one row for a comparison that draws two.
 *
 *  The measured figure is what a band reserves; the arithmetic below it is a floor, so a side longer
 *  than any measured here comes back as a taller line rather than as ink outside the band. */
const MEASURED_LINE_HEIGHT: Record<LanguageId, { one: number; two: number }> = {
  "swiss-motion": { one: 103.67, two: 207.34 },
  "swiss-motion-fixture": { one: 103.67, two: 207.34 },
  whiteboard: { one: 49.67, two: 126.14 },
  "iso-infographic": { one: 45.36, two: 90.72 },
  "dark-keynote": { one: 47.52, two: 144.31 },
  blueprint: { one: 43.19, two: 133.63 },
  "pictogram-motion": { one: 47.52, two: 119.67 },
};

/** The height a value line will need, predicted from the strings it is about to draw.
 *
 *  The line itself is passed in, not a quantity or a metric: the caller has already resolved what the
 *  film draws, so there is nothing here that can resolve a different string than the one on screen.
 *  An earlier probe of this function keyed the measured table by metric and matched blueprint's
 *  demo-gps unit against the English one, which is how a table keyed by anything but the string
 *  itself tells you 86.4 px for a line that draws 43. */
/** The width the value line's row needs, predicted from the strings it is about to draw.
 *
 *  A row narrower than its own content does not shrink the content: the block overflows it, which on
 *  dark-keynote spacing put the ink 4.9 px left of a row that starts at 561. The container is the
 *  donor, so the caller asks for this width and takes it out of its own padding. Same table and the
 *  same gap as the height, so the two cannot disagree about what a line costs. */
/** The keys a value line needs from the advance table, in the order it draws them. */
export function advancesNeeded(line: ValueLineData): string[] {
  const needed: string[] = [];
  for (const row of line.rows) {
    needed.push(row.number);
    if (line.unit) needed.push(line.unit);
    if (row.side) needed.push(row.side);
  }
  return needed;
}

/** A width is only a width at a size, and at a weight.
 *
 *  The table used to be keyed by the string alone, which made the same number mean one thing at 44
 *  and another at 96: swiss-motion draws its statement at 44 and its value block at 96 on the same
 *  frame, so two sizes in one language is the normal case and not an exception to declare. A single
 *  declared size per language would have broken the value block on the frame that was just approved.
 *  So the key is (role, size, string). The role is the weight: the number span draws at 700 and the
 *  unit and side spans at 400, and the two are different widths for the same string at the same size.
 */
export type AdvanceRole = "numbers" | "notes";

export function advanceOf(language: LanguageId, role: AdvanceRole, size: number, text: string): number | undefined {
  return UNIT_ADVANCE[language]?.[role]?.[String(size)]?.[text];
}

/**
 * Refuse a value line whose (size, string) pairs are not in the advance table, naming them.
 *
 * A missing key used to become an estimate - a height from the measured floor and a width of zero -
 * so a string nobody had measured drew as though it had been, and a number with no width is a number
 * missing from the frame while the frame reports success. The table is regenerated deterministically
 * by measure-unit-advance.mjs from the enumerated scenes, so a missing key means the table is stale
 * or a call site draws at a size the harvest never measured: the film refuses and says which.
 */
export function assertAdvances(language: LanguageId, line: ValueLineData, size: number, unitSize: number): void {
  const table = UNIT_ADVANCE[language];
  if (!table) {
    throw new Error(
      `no advance table for ${language}: its value line would be drawn from an estimate. ` +
        `Regenerate with apps/renderer/scripts/measure-unit-advance.mjs.`,
    );
  }
  const missing: string[] = [];
  for (const row of line.rows) {
    if (advanceOf(language, "numbers", size, row.number) === undefined) missing.push(`number ${JSON.stringify(row.number)} at ${size}px`);
    if (line.unit && advanceOf(language, "notes", unitSize, line.unit) === undefined) missing.push(`unit ${JSON.stringify(line.unit)} at ${unitSize}px`);
    if (row.side && advanceOf(language, "notes", unitSize, row.side) === undefined) missing.push(`side ${JSON.stringify(row.side)} at ${unitSize}px`);
  }
  if (missing.length) {
    throw new Error(
      `advance table for ${language} has no entry for ${missing.join(", ")}: ` +
        `the line would be drawn from an estimate rather than a measurement. ` +
        `Regenerate with apps/renderer/scripts/measure-unit-advance.mjs.`,
    );
  }
}

export function valueLineWidth(language: LanguageId, line: ValueLineData, size: number, unitSize: number): number {
  assertAdvances(language, line, size, unitSize);
  const gap = Math.max(size * 0.18, separationFloor(unitSize)) + LABEL_INK_GAP_ALLOWANCE;
  return Math.max(
    ...line.rows.map((row) => {
      const number = advanceOf(language, "numbers", size, row.number) ?? 0;
      const unit = line.unit ? (advanceOf(language, "notes", unitSize, line.unit) ?? 0) : 0;
      const side = row.side ? (advanceOf(language, "notes", unitSize, row.side) ?? 0) : 0;
      return number + (unit ? gap + unit : 0) + (side ? gap + side : 0);
    }),
    0,
  );
}

/** Whether the line has to put its unit under the number in the width it was given.
 *
 *  A block whose fit depends on the length of the string it happens to draw is not laid out, it is
 *  lucky: the meta card cleared its row by 1 px on the string that happened to be on the frame, and
 *  the worst case that language can produce misses by 99 px. So the decision is a property of the
 *  widest content and the row it was given, made once, used by both the height prediction and the
 *  drawn component - two places that must not disagree about whether the line is one row or two.
 */
export function valueLineStacks(language: LanguageId, line: ValueLineData, rowWidth: number, size: number, unitSize: number): boolean {
  if (!rowWidth) return false;
  const needed = valueLineWidth(language, line, size, unitSize);
  return needed > rowWidth;
}

export function valueLineHeight(language: LanguageId, line: ValueLineData, rowWidth: number, size: number, unitSize: number): number {
  const unit = line.unit ?? "";
  const bodyBox = size * 1.08;
  const measured = MEASURED_LINE_HEIGHT[language];
  const floor = line.rows.length === 1 ? measured.one : measured.two;
  // Total by construction: this runs inside layout, so it may never throw. A string the table does
  // not carry falls back to the measured floor, and the per-film check reports the missing string as
  // a violation, which is where a missing number belongs. Do not restore a throw here for tidiness:
  // a hard error in this function turned a wrong number into a missing film, and four films stopped
  // rendering behind a prediction that was only ever going to be a wrong height.
  // No assertion here: the comment above is the contract this function keeps. A missing key falls
  // back to the measured floor and the drawn component refuses, which is where a film must stop.
  const widthOf = (role: AdvanceRole, at: number, text: string): number | null => advanceOf(language, role, at, text) ?? null;
  // A stacked line is the number's row plus the unit's own wrapped rows underneath it.
  if (valueLineStacks(language, line, rowWidth, size, unitSize)) {
    const unitAdvance = unit ? widthOf("notes", unitSize, unit) : 0;
    const unitRows = unitAdvance ? Math.max(1, Math.ceil(unitAdvance / Math.max(1, rowWidth))) : 0;
    return bodyBox + (unitRows ? separationFloor(unitSize) + unitRows * unitSize * 1.08 : 0);
  }
  // A comparison row allocates the row between the unit and the side, and what the browser does there
  // is measured rather than derived: on dark-keynote's spacing film a 254 px row gives the unit 59.91
  // and the side 82.95, which is each one's longest word, not a fraction of what is left. So a line
  // with a side takes the measured height, and only the one-row line is arithmetic.
  if (line.rows.some((row) => Boolean(row.side))) return floor;
  const row = line.rows[0];
  if (!row) return floor;
  const numberAdvance = widthOf("numbers", size, row.number);
  const unitAdvance = unit ? widthOf("notes", unitSize, unit) : 0;
  if (numberAdvance === null || unitAdvance === null) return floor;
  const innerGap = Math.max(size * 0.18, separationFloor(unitSize)) + LABEL_INK_GAP_ALLOWANCE;
  const available = rowWidth - numberAdvance - (unitAdvance ? innerGap : 0);
  const unitLines = unitAdvance ? Math.max(1, Math.ceil(unitAdvance / Math.max(1, available))) : 1;
  // Measured against the drawn rows: dark-keynote's heat-pump row has 187.34 px for a 253.98 px unit
  // and draws two body lines at 95.04; whiteboard's has 286.51 for 273.52 and draws one at 49.68.
  return Math.max(floor, bodyBox * unitLines);
}

export function crossAxisAlign(align: "left" | "right" | "center", rtl: boolean): string {
  if (align === "center") return "center";
  const end = rtl ? "flex-start" : "flex-end";
  const start = rtl ? "flex-end" : "flex-start";
  return align === "right" ? end : start;
}

export type AnchoringInput = {
  /** The side the composition's ink hangs from. "centre" is a block the layout centres in its row. */
  side: "left" | "right" | "centre";
  /** What the block hangs from, declared once per language rather than inferred from the geometry.
   *
   *  swiss and iso hang their line from the frame's margin. keynote puts it inside the claim card and
   *  pictogram inside the label column, where the frame margin is not the anchor at all: measured on
   *  the twelve films, the frame check alone fails six correct ones. `row` therefore checks the block
   *  against its row and skips the frame margin. */
  anchor: "frame" | "row";
  /** The frame margin the composition uses, in px. Read only when the anchor is the frame. */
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
  // A centred block has void on both sides on purpose, so the two checks that compare one side to
  // the row's edge say nothing about it. What a centred block can still do wrong is sit off centre
  // or run out of its row, and those are the two questions asked here instead.
  if (side === "centre") {
    const leftVoid = input.blockLeft - input.rowLeft;
    const rightVoid = input.rowRight - input.blockRight;
    // Running past the row's ends is a containment question and the harness asks it there, over the
    // ink against every container the block sits in. Asking it here as well made a 4.9 px overhang
    // arrive as an anchoring disagreement, which is a different question and a different fix.
    if (Math.abs(leftVoid - rightVoid) > tolerance) {
      violations.push(
        `the block is not centred in its row: ${leftVoid.toFixed(1)} px of void on the left and ` +
          `${rightVoid.toFixed(1)} on the right`,
      );
    }
    return violations;
  }
  const nearEdge = side === "right" ? input.blockRight : input.blockLeft;
  const rowEdge = side === "right" ? input.rowRight : input.rowLeft;
  // The side itself is not judged here. The component declares the side it drew with; the pass
  // observes which edge the ink actually meets (observedSide in value-anchoring.mjs) and compares
  // the two. Judging the declaration against itself is what made an inverted derivation look right.
  // The far-side overhang is containment too, and measured in the harness over the ink rather than
  // inferred here from two edges.
  // The page margin is only a standard for a block that hangs off the page. A block inside a card or
  // a label column meets its row's edge, and comparing it to the frame margin would fail a correct
  // composition: keynote's line ends at 515 in a 1080 px frame and pictogram's at 930, both by design.
  if (input.anchor === "row") return violations;
  const frameMargin = side === "right" ? input.frameWidth - nearEdge : nearEdge;
  if (Math.abs(frameMargin - input.margin) > tolerance + 8) {
    violations.push(
      `the block's ${side} edge sits ${frameMargin.toFixed(1)} px from the frame, against the ` +
        `composition's ${input.margin} px margin`,
    );
  }
  return violations;
}

/** The line's spans, drawn with the app's own styles and no assertion.
 *
 *  Exported for one caller: the advance harvest, which has to draw a string before it can measure it
 *  and therefore cannot pass through the refusal that protects a film. It lives in this file so the
 *  harvest draws the same spans as the film rather than an imitation of them - a probe span resolved
 *  the fallback face once and measured 114.02 px for a string the frames drew at 122.78. The film
 *  path is ValueLine below, which refuses before it gets here. */
export function ValueLineBody({ language, quantity, size, unitSize, align = "left", rtl = false, rowWidth }: ValueLineProps) {
  const line = valueLine(quantity);
  const ink = quantityInk(language);
  const alignItems = crossAxisAlign(align, rtl);
  // The gap between the number, its unit and its label is the separation floor for the smallest of
  // the three, which is the note-size cap height, not a fraction of the value's size. At 96 px with a
  // 26 px note the old 0.18 em gap drew 17.3 px between the number and its unit and 17.2 px between
  // the unit and the label, under a 19 px floor twice inside one line, and the suite said nothing
  // because the line's children were not obstacles and so were never a pair. They are obstacles now.
  const innerGap = Math.max(size * 0.18, separationFloor(unitSize)) + LABEL_INK_GAP_ALLOWANCE;
  const stacked = valueLineStacks(language, line, rowWidth ?? 0, size, unitSize);
  // A CENTRED BLOCK CENTRES ITS ROWS. The line declared align="center" and drew flush to the reading
  // edge: the row's justify-content was "inherit", which resolves to flex-start, which in an RTL row
  // is the physical right, so pictogram's value sat hard against the right of a 300 px column with all
  // 52.5 px of its slack on the left and the anchoring judgement reported a declaration that disagreed
  // with the drawing on 471 frames. The declaration was the fact the layout wanted - the label above
  // the value is centred - so the drawing is what moves, and both readers now say the same thing
  // because they read the same prop. A stacked row keeps flex-start: its rows are separate lines and
  // centring each of them would move the number away from the unit it belongs to.
  const justifyContent = stacked ? "flex-start" : align === "center" ? "center" : "inherit";
  return (
    <div
      data-value-line={quantity.metric}
      data-value-rows={line.rows.length}
      data-value-align={align}
      data-value-align-item={alignItems}
      data-value-anchor={VALUE_ANCHOR[language].mode}
      data-value-placement={VALUE_PLACEMENT[language].mode}
      data-value-side={anchoredSide(align, rtl)}
      data-value-margin={VALUE_ANCHOR[language].margin ?? ""}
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
          style={{ display: "flex", alignItems: "baseline", gap: innerGap, flexWrap: "wrap", justifyContent }}
        >
          <span
            data-obstacle={`value-number-${index}`}
            // The face is declared, not inherited. The span used to inherit whatever was above it, and
            // on every film that was the initial value of the property - Times New Roman, resolved to
            // Liberation Serif here - so the value block drew in a serif nobody chose while the title
            // beside it drew in the language's stack. A text element that does not declare its face is
            // not choosing one, and its advance table can only be measured from the film itself.
            style={{ fontSize: size, lineHeight: 1.08, fontWeight: 700, fontVariantNumeric: "tabular-nums", fontFamily: fontFor(language, row.number) }}
          >
            {row.number}
          </span>
          {line.unit ? (
            <span data-stacked={stacked ? "true" : "false"} data-obstacle={`value-unit-${index}`} data-value-unit={line.unit} style={{ fontSize: unitSize, lineHeight: 1.08, fontFamily: fontFor(language, line.unit) }}>
              {line.unit}
            </span>
          ) : null}
          {row.side ? (
            <span data-stacked={stacked ? "true" : "false"} data-obstacle={`value-side-${index}`} style={{ fontSize: unitSize, lineHeight: 1.08, fontFamily: fontFor(language, row.side) }}>
              {row.side}
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function ValueLine(props: ValueLineProps) {
  assertDeclaredSize(props.language, props.size, props.unitSize);
  assertAdvances(props.language, valueLine(props.quantity), props.size, props.unitSize);
  return <ValueLineBody {...props} />;
}
