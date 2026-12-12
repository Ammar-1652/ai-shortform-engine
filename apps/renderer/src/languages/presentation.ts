/**
 * How a visual language occupies the picture: the frame, or a declared box inside it.
 *
 * This module exists because the composition used to answer that question with one multiplication.
 * Given a box, every language laid itself out at 1080x1920 and the whole picture was scaled into the
 * box by `min(box.width / 1080, box.height / 1920)`. At a 936x1000 box that is 0.5208, so a 26 px note
 * drew at 13.5 px and a 44 px body at 22.9 px, and no check noticed because a uniform scale preserves
 * every clearance the full-frame layout was measured for. The type was never the thing that was wrong;
 * the missing thing was a decision about what the region can hold.
 *
 * So the decision is arithmetic, declared, and shared:
 *
 *  - `full_frame` is the language owning the picture. A box alongside it is a contradiction, and the
 *    caller refuses it rather than ignoring the box.
 *  - `inset` is the language inside a declared box, laid out FOR that box at the language's own type
 *    sizes. Nothing is scaled. What changes is how much of the content the box can carry and, below
 *    that, whether it can carry the one claim a compact graphic states.
 *  - When neither layout fits, the placement is refused with the numbers. A box too small for its
 *    content is a refusal, not a smaller type size: the plan owns the box, and a renderer that
 *    quietly shrinks is a renderer that hides a plan defect.
 *
 * The two inset layouts differ in what they carry, not in how big they are:
 *
 *  - `boxed-insert` keeps the language's composition: a title, as many statement rows as fit at the
 *    design body size, and the headline value if the scene has one.
 *  - `compact-graphic` is exactly one claim: one value and its label. Not a value and a comparison,
 *    not two values, not a value with context. It is designed at the smallest box the plan may
 *    declare (220x180, which is 79x65 px on a 390-wide phone) so that anything which does not fit
 *    announces itself at design time instead of being discovered at delivery size.
 *
 * The floor is one number and it is measured on the delivered 1080-wide frame: no text that must be
 * read renders below `MIN_READABLE_PX`, which is 14.4 px at 390. A layout that cannot meet it is not
 * a presentation, it is a refusal.
 */

import { tokens, type LanguageId } from "./tokens.js";
import { valueLine, type Scene, type SceneQuantity, type ValueLine as ValueLineData } from "./scene.js";
// The lookup, not a second copy of the key shape: the drawing path and the decision have to agree
// about which pair a string asks for, and two implementations of that key is how they stop agreeing.
import { advanceOf } from "./ValueLine.js";

export type Box = { x: number; y: number; width: number; height: number };

/** What a graphic declares about the picture it occupies. */
export type GraphicPresentation = "full_frame" | "inset";

/** What an inset actually renders. */
export type InsetLayout = "boxed-insert" | "compact-graphic";

/** No text that must be read renders below this many px in the delivered 1080-wide frame. */
export const MIN_READABLE_PX = 40;

/**
 * The smallest box a plan may declare for an inset, in frame px: 320x240.
 *
 * The floor is a share of the frame, not only a type size. At 220x180 the compact claim met the 40 px
 * type floor and still read as a postage stamp in the corner of a dark field, because what failed was
 * the element's share of the picture rather than its letters. 320x240 is 116x87 px at 390 display,
 * the smallest size at which the graphic reads as an element instead of a speck; the compact
 * presentation is designed at this size first and grows from it. A plan that declares less is refused
 * with its numbers, the same way content that does not fit is refused.
 */
export const MIN_INSET_BOX = { width: 320, height: 240 } as const;

/**
 * The value reads as the hero and its condition as the caption.
 *
 * The property, not a round number: the value's digit height is at least 1.5 times the label's letter
 * body height. Comparing an ink band to an ink band does not measure this - a digit's band is its cap
 * height, while an Arabic label's band runs from the top of its ascenders to the bottom of its
 * descenders - which is why the first version of this rule failed a correct frame. The two metrics
 * below are per px of nominal size: tabular numerals draw about 0.68 of their size as cap height, and
 * a letter body runs about half its size.
 */
export const VALUE_TO_LABEL_BODY_MIN_RATIO = 1.5;
export const NUMERAL_CAP_PER_PX = 0.68;
export const LETTER_BODY_PER_PX = 0.5;

export type Hierarchy = { ratio: number; ok: boolean; digitHeight: number; letterBody: number };

export function valueLabelHierarchy(valueSize: number, labelSize: number): Hierarchy {
  const digitHeight = valueSize * NUMERAL_CAP_PER_PX;
  const letterBody = labelSize * LETTER_BODY_PER_PX;
  const ratio = digitHeight / letterBody;
  return { ratio, ok: ratio >= VALUE_TO_LABEL_BODY_MIN_RATIO, digitHeight, letterBody };
}

/** The width every frame is judged at as well as its own, in px. 40 px at 1080 is 14.4 here. */
export const PHONE_WIDTH = 390;

export function phonePx(px: number): number {
  return (px * PHONE_WIDTH) / 1080;
}

/**
 * The advance estimate the layout arithmetic uses, in em per character.
 *
 * It is the same estimate the value line's side-phrase wrapping already uses ("Arabic sets about
 * half a character per px of type size"). It is deliberately generous: an over-estimate refuses a
 * box that might have fit, which is a visible plan defect, while an under-estimate draws text that
 * overflows, which is a defect nobody sees until it is delivered.
 */
const ADVANCE_EM = 0.55;

export function advance(text: string, size: number): number {
  return text.length * size * ADVANCE_EM;
}

/** How many lines `text` takes at `size` in `width`. At least one: an empty line still has a box. */
export function wrapLines(text: string, size: number, width: number): number {
  const perLine = Math.max(1, Math.floor(width / (size * ADVANCE_EM)));
  return Math.max(1, Math.ceil(text.length / perLine));
}

/** The widest word that cannot be broken, which is the width no wrap can rescue. */
export function widestWord(text: string, size: number): number {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .reduce((widest, word) => Math.max(widest, advance(word, size)), 0);
}

/**
 * The one value a compact graphic states, out of a quantity that may carry more.
 *
 * A comparison quantity holds two values and their side labels. The compact presentation carries one
 * claim, so it states the primary value and drops the second value and its side label: a second value
 * is a second ROW, and the box was measured for one row and one label.
 *
 * IT KEEPS THE RANGE, AND THAT IS A CORRECTION. The first version dropped `value_max` too, and that
 * was wrong twice over. A range is not a second row - `valueLine` prints "3-5" as one run inside the
 * one row - so dropping it saved no space; and the scene's claim is "three to five times", so the
 * card printed "3", a number the source does not support on its own. It was also the string the
 * drawing path then had no measured advance for, which is how five heatpump cells drew nothing: the
 * decision sized the card against "3" and `ValueLine` drew "\u20663\u2069".
 */
export function compactQuantity(quantity: SceneQuantity): SceneQuantity {
  return { ...quantity, value_second: undefined, comparison_ar: undefined };
}

/**
 * The string the compact graphic's value line draws, for sizing and for reporting.
 *
 * It is read from `valueLine`, the same function the drawing path uses, rather than formatted here.
 * A second formatter is a second string, and the whole defect this closes was two functions agreeing
 * about a number and disagreeing about how it is drawn: the box was measured against "3" and the
 * frame drew "\u20663\u2069", a three-character run whose advance nobody had measured.
 */
export function compactNumber(quantity: SceneQuantity): string {
  return valueLine(compactQuantity(quantity)).rows[0]?.number ?? "";
}

/**
 * The label a compact graphic prints, or null when the value line already says it.
 *
 * The unit a quantity draws is sometimes the whole phrase - "بالمئة تذكر" is "percent recall" - and
 * printing "التذكر" underneath it states the same thing twice in a box that holds one claim. The
 * check is on the words, not on the identity: if every word of the label already appears in the unit,
 * the unit is the label and the box is not spent on a repeat.
 */
export function compactLabel(label: string, quantity: SceneQuantity): string | null {
  const unit = `${quantity.unit_ar ?? ""} ${quantity.unit ?? ""}`;
  // The definite article is a prefix, not a different word: "التذكر" and "تذكر" are the same noun to
  // a reader, and a comparison that treated them as different words would print the repeat it exists
  // to remove.
  const bare = (word: string) => word.replace(/^ال/, "");
  const unitWords = new Set(unit.split(/\s+/).filter(Boolean).map(bare));
  const words = label.split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  return words.every((word) => unitWords.has(bare(word))) ? null : label;
}

export type InsetContent = {
  title: string;
  statements: string[];
  /** The scene's headline claim, when it has one. Compact carries only this. */
  value?: { quantity: SceneQuantity; label: string };
};

export type InsetRequirement = {
  width: number;
  height: number;
  /** Why the requirement is what it is, in the numbers a report can quote. */
  detail: string;
};


/**
 * The strings a value line will draw that the advance table has not measured.
 *
 * WHY THE DECISION ASKS THIS AND NOT ONLY THE DRAWING PATH. `ValueLine` refuses a string it has no
 * measured width for, and that refusal is right - a number drawn from an estimate is a number whose
 * width nobody knows. But it fires inside the React tree, and a throw there unmounts the frame and
 * leaves a transparent picture the renderer reports as success. That is exactly how five heatpump
 * cells in a box came back blank with no error attached: `chooseInset` approved a compact card for a
 * string the table did not carry, and the component threw where nothing could see it.
 *
 * So the decision asks the same question, before frame 0, with the same table. A card whose strings
 * are unmeasured is a refusal with a reason the report can quote, not a blank cell.
 */
function missingAdvances(language: LanguageId, line: ValueLineData, size: number, unitSize: number): string[] {
  const missing: string[] = [];
  for (const row of line.rows) {
    if (advanceOf(language, "numbers", size, row.number) === undefined) missing.push(`number ${JSON.stringify(row.number)} at ${size}px`);
    if (line.unit && advanceOf(language, "notes", unitSize, line.unit) === undefined) missing.push(`unit ${JSON.stringify(line.unit)} at ${unitSize}px`);
    if (row.side && advanceOf(language, "notes", unitSize, row.side) === undefined) missing.push(`side ${JSON.stringify(row.side)} at ${unitSize}px`);
  }
  return missing;
}

export type InsetDecision = {
  layout: InsetLayout;
  /** True when the compact card was escalated to the composition because the beat draws nothing else. */
  escalated?: boolean;
  /** The region the layout draws in, in frame px. */
  box: Box;
  /** The margin the layout keeps inside the box. */
  margin: number;
  /** The requirement this layout had to meet, and what was available. */
  required: InsetRequirement;
  available: { width: number; height: number };
  /** One sentence a report can quote for why this layout and not the other. */
  reason: string;
};

export class PresentationRefusal extends Error {
  readonly layout: InsetLayout;
  readonly required: InsetRequirement;
  readonly box: Box;
  constructor(layout: InsetLayout, required: InsetRequirement, box: Box, why: string) {
    super(
      `presentation refused: ${layout} needs ${Math.ceil(required.width)}x${Math.ceil(required.height)} px ` +
        `(${required.detail}) and the box is ${box.width}x${box.height} px; ${why}`,
    );
    this.name = "PresentationRefusal";
    this.layout = layout;
    this.required = required;
    this.box = box;
  }
}

/** The languages whose composition has a boxed-insert layout. A language absent here is not broken. */
export const BOXED_INSERT_LAYOUTS: Partial<Record<LanguageId, true>> = {
  "swiss-motion": true,
};

export function insetMargin(box: Box): number {
  return Math.max(8, Math.min(48, Math.round(Math.min(box.width, box.height) * 0.06)));
}

/** The type size the compact graphic draws its value at: the largest scale step that fits, floored. */
export function compactValueSize(language: LanguageId, box: Box, value: string, label: string): number | null {
  const t = tokens(language);
  const margin = insetMargin(box);
  const innerWidth = box.width - 2 * margin;
  const labelLines = label ? wrapLines(label, t.type.body, innerWidth) : 0;
  for (const size of [t.type.headline, t.type.body]) {
    if (size < MIN_READABLE_PX) continue;
    if (advance(value, size) > innerWidth) continue;
    const height = 2 * margin + size * 1.08 + 12 + labelLines * t.type.body * 1.3;
    if (height > box.height) continue;
    return size;
  }
  return null;
}

export function compactRequirement(language: LanguageId, box: Box, value: string, label: string): InsetRequirement {
  const t = tokens(language);
  const margin = insetMargin(box);
  const innerWidth = box.width - 2 * margin;
  const size = compactValueSize(language, box, value, label) ?? t.type.body;
  const labelLines = label ? wrapLines(label, t.type.body, innerWidth) : 0;
  return {
    width: Math.max(advance(value, size), label ? widestWord(label, t.type.body) : 0) + 2 * margin,
    height: 2 * margin + size * 1.08 + 12 + labelLines * t.type.body * 1.3,
    detail: `value ${value} at ${size} px, label ${labelLines} line(s) at ${t.type.body} px, margin ${margin} px`,
  };
}

/**
 * The boxed-insert layout, as geometry the renderer draws and the chooser measures with.
 *
 * One function, two consumers. The chooser asks it whether the content fits; the composition asks it
 * where to put each element. If these were two pieces of arithmetic they would disagree the first
 * time either changed, and the disagreement would be invisible until a film was delivered - the same
 * split that let a geometry gate approve a box the renderer never read.
 */
export type BoxedRow = { index: number; top: number; height: number; lines: number };

export type BoxedLayout = {
  margin: number;
  innerWidth: number;
  titleTop: number;
  titleHeight: number;
  titleLines: number;
  rows: BoxedRow[];
  valueTop: number | null;
  valueHeight: number;
  contentBottom: number;
};

export function boxedLayout(language: LanguageId, box: Box, content: InsetContent): BoxedLayout {
  const t = tokens(language);
  const margin = insetMargin(box);
  const innerWidth = box.width - 2 * margin;
  const titleLines = wrapLines(content.title, t.type.headline, innerWidth);
  const titleHeight = titleLines * t.type.headline * 1.08;
  const titleTop = margin;
  const gap = 24;
  let cursor = titleTop + titleHeight + gap;
  const rows: BoxedRow[] = content.statements.map((statement, index) => {
    const lines = wrapLines(statement, t.type.body, innerWidth);
    // A rule, the separation the layout keeps under it, and the line box itself.
    const height = 3 + 12 + lines * t.type.body * 1.4;
    const row = { index, top: cursor, height, lines };
    cursor += height;
    return row;
  });
  const valueHeight = content.value ? t.type.headline * 1.08 + 12 : 0;
  const valueTop = content.value ? cursor : null;
  if (content.value) cursor += valueHeight;
  return { margin, innerWidth, titleTop, titleHeight, titleLines, rows, valueTop, valueHeight, contentBottom: cursor };
}

export function boxedRequirement(language: LanguageId, box: Box, content: InsetContent): InsetRequirement {
  const t = tokens(language);
  const layout = boxedLayout(language, box, content);
  const widest = Math.max(
    widestWord(content.title, t.type.headline),
    ...content.statements.map((statement) => widestWord(statement, t.type.body)),
    content.value ? advance(content.value.label, t.type.note) : 0,
  );
  return {
    width: widest + 2 * layout.margin,
    height: layout.contentBottom + layout.margin,
    detail:
      `title ${layout.titleLines} line(s) at ${t.type.headline} px, ${content.statements.length} row(s) at ` +
      `${t.type.body} px${content.value ? ", value line" : ""}, margin ${layout.margin} px`,
  };
}

/**
 * Choose the inset layout for a region, or refuse with the numbers.
 *
 * The order is fixed and it is not a preference: the fuller composition is tried first, because it
 * carries more of the language, and the compact graphic is what remains when the region cannot hold
 * it. A language with no boxed layout goes straight to compact and the reason says so.
 */
export type InsetOptions = {
  /**
   * How many other visual nodes the beat draws besides this graphic.
   *
   * The compact presentation is supporting: one claim in a box is a card that illustrates something
   * else, and a frame whose only visual node is that card is a nearly blank film frame. The count is
   * what decides it, not the declared box: a beat that draws nothing else gets the composition, and
   * if the box cannot hold the composition the placement is refused with its numbers rather than
   * quietly filled with a card. Undefined means the caller did not say, and the chooser does not
   * invent a host count for it.
   */
  hostVisuals?: number;
};

export function chooseInset(
  language: LanguageId,
  box: Box,
  content: InsetContent,
  options: InsetOptions = {},
): InsetDecision {
  if (box.width < MIN_INSET_BOX.width || box.height < MIN_INSET_BOX.height) {
    const required = {
      width: MIN_INSET_BOX.width,
      height: MIN_INSET_BOX.height,
      detail:
        `the smallest declared box is ${MIN_INSET_BOX.width}x${MIN_INSET_BOX.height} px ` +
        `(${Math.round((MIN_INSET_BOX.width * PHONE_WIDTH) / 1080)}x${Math.round((MIN_INSET_BOX.height * PHONE_WIDTH) / 1080)} px at 390), ` +
        "because below it the graphic is a speck in the frame however legible its type is",
    };
    throw new PresentationRefusal("compact-graphic", required, box, "the box is under the minimum an inset may declare");
  }
  const t = tokens(language);
  const margin = insetMargin(box);
  const available = { width: box.width, height: box.height };
  const boxedSupported = BOXED_INSERT_LAYOUTS[language] === true;
  if (boxedSupported) {
    const required = boxedRequirement(language, box, content);
    if (required.width <= box.width && required.height <= box.height) {
      // The composition draws the scene's value line at the language's headline size; a string the
      // advance table has not measured is a refusal here, before frame 0, not a throw in the tree.
      if (content.value) {
        const missing = missingAdvances(language, valueLine(compactQuantity(content.value.quantity)), t.type.headline, t.type.note);
        if (missing.length) {
          throw new PresentationRefusal(
            "boxed-insert",
            required,
            box,
            `the composition draws a value line with no measured advance for ${missing.join(", ")}`,
          );
        }
      }
      return {
        layout: "boxed-insert",
        box,
        margin,
        required,
        available,
        escalated: options.hostVisuals === 0 ? true : undefined,
        reason:
          (options.hostVisuals === 0
            ? "the beat draws no other visual node, so the compact card was escalated to the composition: "
            : "the box holds the language's composition at design type: ") +
          `needs ${Math.ceil(required.width)}x${Math.ceil(required.height)} px of ${box.width}x${box.height}`,
      };
    }
  }
  const value = content.value;
  if (!value) {
    const required = boxedSupported
      ? boxedRequirement(language, box, content)
      : { width: box.width + 1, height: box.height + 1, detail: `${language} has no boxed-insert layout` };
    throw new PresentationRefusal("boxed-insert", required, box, "the scene carries no headline claim to compact to");
  }
  const number = compactNumber(value.quantity);
  const shown = compactLabel(value.label, value.quantity) ?? "";
  if (options.hostVisuals === 0) {
    // A compact graphic is supporting, and this beat has nothing for it to support. Escalate to the
    // composition rather than fill an empty frame with a card, and when the box cannot hold the
    // composition, refuse: the box is the plan's to fix and the numbers say how much bigger.
    const required = boxedSupported
      ? boxedRequirement(language, box, content)
      : { width: box.width + 1, height: box.height + 1, detail: `${language} has no boxed-insert layout` };
    if (boxedSupported && required.width <= box.width && required.height <= box.height) {
      return {
        layout: "boxed-insert",
        box,
        margin,
        required,
        available,
        escalated: true,
        reason:
          "the beat draws no other visual node, so the compact card was escalated to the composition: " +
          `it needs ${Math.ceil(required.width)}x${Math.ceil(required.height)} px of ${box.width}x${box.height}`,
      };
    }
    throw new PresentationRefusal(
      "boxed-insert",
      required,
      box,
      "the beat draws no other visual node, so compact would be a card on an empty frame, and the " +
        "composition does not fit this box: escalate the box or give the beat something to support",
    );
  }
  const compact = compactRequirement(language, box, number, shown);
  const compactSize = compactValueSize(language, box, number, shown);
  if (compactSize === null) {
    const composition = boxedSupported
      ? `the composition needs ${Math.ceil(boxedRequirement(language, box, content).height)} px of height at design type`
      : `${language} has no boxed-insert layout`;
    throw new PresentationRefusal("compact-graphic", compact, box, `${composition}, and the one-claim graphic does not fit either`);
  }
  // The card draws `compactQuantity`'s value line at `compactSize` with the body size for its unit.
  // Asking the table here is what makes a missing advance a named refusal instead of a blank frame.
  const unmeasured = missingAdvances(language, valueLine(compactQuantity(value.quantity)), compactSize, t.type.body);
  if (unmeasured.length) {
    throw new PresentationRefusal(
      "compact-graphic",
      compact,
      box,
      `the card draws a value line with no measured advance for ${unmeasured.join(", ")}`,
    );
  }
  return {
    layout: "compact-graphic",
    box,
    margin,
    required: compact,
    available,
    reason: boxedSupported
      ? `the box is too small for the composition (needs ${Math.ceil(boxedRequirement(language, box, content).height)} px ` +
        `of height at design type), so it carries one claim: needs ${Math.ceil(compact.width)}x${Math.ceil(compact.height)} px`
      : `${language} has no boxed-insert layout yet, so the inset carries one claim: needs ` +
        `${Math.ceil(compact.width)}x${Math.ceil(compact.height)} px of ${box.width}x${box.height}`,
  };
}

/** The content an inset may carry, read from the scene the full-frame composition draws. */
export function insetContentFor(scene: Scene): InsetContent {
  const headline = scene.headline_quantity
    ? scene.nodes.find((node) => node.id === scene.headline_quantity)
    : undefined;
  return {
    title: scene.title,
    statements: scene.statements,
    value: headline?.quantity
      ? { quantity: headline.quantity, label: headline.label || headline.quantity.metric }
      : undefined,
  };
}

/** Whether a declared presentation and a declared box agree. The caller refuses when they do not. */
export function presentationConflict(
  presentation: GraphicPresentation | undefined,
  box: Box | undefined,
): string | null {
  if (presentation === undefined) {
    return "the graphic declares no presentation, so whether it owns the frame or sits in a box is unknown";
  }
  if (presentation === "full_frame" && box) {
    return (
      "a full_frame graphic declares a box at " +
      `${box.x},${box.y} ${box.width}x${box.height}; it owns the frame, and a box it does not honour is a plan defect`
    );
  }
  if (presentation === "inset" && !box) {
    return "an inset graphic declares no box, so there is no region to lay out for";
  }
  return null;
}
