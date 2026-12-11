/**
 * Shared scene foundations: semantic nodes and edges, a deterministic grid, isometric
 * projection, and path drawing driven by a 0..1 progress. Every language composes these;
 * none of them invents its own layout arithmetic.
 */

import { firstText } from "./text.js";

export type NodeRole = "concept" | "step" | "quantity" | "object" | "label";

/** What kind of thing the node is, which decides what may be drawn from it. */
export type ConceptKind =
  | "entity"
  | "object"
  | "process_step"
  | "relationship"
  | "quantity"
  | "measurement"
  | "state"
  | "action"
  | "evidence_label"
  | "metaphor";

/** A number with the meaning that makes it comparable. */
export type SceneQuantity = {
  /** The generator stamps every quantity it writes; the drawing never reads it. */
  schema_version?: string;
  metric: string;
  unit: string;
  /** The unit in the film's own language; the annotation prints this, never the English `unit`. */
  unit_ar?: string | null;
  value: number;
  /** The upper bound when the source states a range. Absent for a point value. */
  // The generator writes the absent fields as explicit nulls, so the type says so rather than
  // forcing every generated scene through a cast it cannot satisfy.
  value_max?: number | null;
  value_second?: number | null;
  /** The two sides of a comparison, named in the film's language. Required with value_second. */
  comparison_ar?: { first: string; second: string } | null;
  scope: string;
  comparison: string;
};

export type SceneNode = {
  id: string;
  label: string;
  role: NodeRole;
  kind?: ConceptKind;
  /** What the node does in the argument, separate from how it is drawn. */
  semantic_role?: string;
  /** How the language should draw it. Style never decides what the content is. */
  style?: string;
  /** The drawable archetype from the shared vocabulary (apps/renderer/src/vocabulary/objects.ts). */
  object?: string;
  /**
   * A quantity, with its metric, unit, scope and comparison. A layout may scale by
   * `quantity.value` only when the quantity exists; there is no ordinal fallback.
   */
  quantity?: SceneQuantity;
  /**
   * When this node happens, on the timeline the language is drawing.
   *
   * A quantity, not a bare number, and the same shape `quantity` uses: a moment has a metric (what is
   * being measured along the axis), a unit (seconds, hours, weeks), a scope (what the figure covers)
   * and a comparison. The isometric chain lays its stations out by this value and refuses to draw a
   * station without one (apps/renderer/src/languages/isoTimeline.ts), because a chain that advances by
   * array index is a list wearing a spatial costume.
   */
  time?: SceneQuantity;
  /** Indices into `Scene.sources` that support this node. */
  evidence?: number[];
  /** Optional second line: a note, a translation, a unit. */
  note?: string;
};

/**
 * Which nodes are stations on a chain, in order, when a language draws this scene as one.
 *
 * Absent means every node is a station. Present, the chain is exactly these nodes: a comparison, a
 * range or a caveat is a fact of another kind and does not sit on a time axis. The isometric language
 * refuses when a station has no time, and refuses a timed node left off the chain - a fact with a
 * moment that the film declines to place is the film withholding what the content paid for.
 */
export type SceneStations = string[];

export type SceneEdge = {
  from: string;
  to: string;
  label?: string;
  kind?: "flow" | "relation" | "callout";
  /** What the edge asserts. A drawing must not turn "supports" into a causal arrow. */
  relation?: "causes" | "produces" | "enables" | "carries" | "measures" | "supports" | "part_of" | "contrast" | "sequence";
  evidence?: number[];
};

/**
 * What the sheet draws while one statement is being read, when the direction declares it.
 *
 * Absent means the language keeps its own fixed entrance, which is what every scene written before
 * this field did. Present, the drawing spreads its own construction across the film: the first GPS
 * blueprint finished the whole sheet in 120 frames of 904 and then held it.
 */
export type SceneRevealBeat = {
  statement: number;
  nodes: string[];
  edges: [string, string][];
};

export type Scene = {
  scene_id?: string;
  title: string;
  subtitle?: string;
  nodes: SceneNode[];
  edges: SceneEdge[];
  /** Facts the film must state, in reading order. */
  statements: string[];
  /** Which source in `sources` supports each statement, by index. */
  statement_evidence?: number[][];
  /** The sources the scene cites, in the order its evidence indices refer to. */
  sources?: string[];
  /** The node whose quantity the film's claim turns on, and therefore what the value line states. */
  headline_quantity?: string;
  /** When each part of the sheet arrives, per statement. */
  reveal_beats?: SceneRevealBeat[];
  /** Which nodes are stations on a chain, in order, when a language draws this scene as one. */
  stations?: SceneStations;
  /**
   * The scale the chain's axis is drawn on. Declared by the content, not inferred by the drawing: it
   * says what a distance on the axis means. On a log axis the distance between two stations is the
   * ratio of their times, and the origin - the start of the rule - is not a station, because log has
   * no zero.
   */
  axis?: { scale?: "linear" | "log" } | null;
};

/** A deterministic grid. Columns and rows are derived from the content, never random. */
export type Grid = {
  left: number;
  top: number;
  width: number;
  height: number;
  columns: number;
  rows: number;
  gutter: number;
};

export function makeGrid(
  viewport: { width: number; height: number },
  options: { columns: number; rows: number; margin?: number; gutter?: number },
): Grid {
  const margin = options.margin ?? 96;
  const gutter = options.gutter ?? 24;
  return {
    left: margin,
    top: margin,
    width: viewport.width - margin * 2,
    height: viewport.height - margin * 2,
    columns: options.columns,
    rows: options.rows,
    gutter,
  };
}

/** Cell rectangle for a column/row span. Pure arithmetic, identical on every render. */
export function cell(
  grid: Grid,
  column: number,
  row: number,
  columnSpan = 1,
  rowSpan = 1,
): { x: number; y: number; width: number; height: number } {
  const columnWidth = (grid.width - grid.gutter * (grid.columns - 1)) / grid.columns;
  const rowHeight = (grid.height - grid.gutter * (grid.rows - 1)) / grid.rows;
  return {
    x: grid.left + column * (columnWidth + grid.gutter),
    y: grid.top + row * (rowHeight + grid.gutter),
    width: columnWidth * columnSpan + grid.gutter * (columnSpan - 1),
    height: rowHeight * rowSpan + grid.gutter * (rowSpan - 1),
  };
}

/** Isometric projection with a 30 degree axis, the standard for this kind of diagram. */
export function iso(x: number, y: number, z = 0): { x: number; y: number } {
  const cos = Math.cos(Math.PI / 6);
  const sin = Math.sin(Math.PI / 6);
  return { x: (x - y) * cos, y: (x + y) * sin - z };
}

/** Clamped progress for a frame window, so every language shares one easing contract. */
export function progress(frame: number, start: number, duration: number): number {
  if (duration <= 0) return frame >= start ? 1 : 0;
  return Math.min(1, Math.max(0, (frame - start) / duration));
}

/** Precise snap ease from the Swiss grammar: cubic-bezier(.7,0,.2,1). No overshoot. */
export function snap(t: number): number {
  const p = Math.min(1, Math.max(0, t));
  // Cubic bezier (.7,0,.2,1) solved by fixed-point iteration; deterministic and branch-free.
  const bezier = (u: number) => {
    const inv = 1 - u;
    return 3 * inv * inv * u * 0.7 + 3 * inv * u * u * 0.2 + u * u * u;
  };
  let low = 0;
  let high = 1;
  for (let i = 0; i < 24; i += 1) {
    const mid = (low + high) / 2;
    if (bezier(mid) < p) low = mid;
    else high = mid;
  }
  const u = (low + high) / 2;
  const inv = 1 - u;
  return 3 * inv * inv * u * 0 + 3 * inv * u * u * 1 + u * u * u;
}

/**
 * The value as the film states it: the number, the unit in the film's own language, and a range
 * when the source states one.
 *
 * `unit_ar` exists for this line, and the English `unit` is the fallback rather than the text, so an
 * annotation never prints "satellites" under an Arabic label. The number is printed as the source
 * states it: a share of 0.5 stays 0.5, because turning it into 50% would be a second fact the
 * source did not write.
 */
/**
 * The isolation the statement prose gives every number: U+2066 LEFT-TO-RIGHT ISOLATE before it and
 * U+2069 POP DIRECTIONAL ISOLATE after, with the percent sign outside. The value line prints the same
 * number as the prose, so it has to print the same characters: a bare 47.3 beside Arabic can land on
 * the wrong side of the words, and then the line and the statement disagree about the same fact in
 * the same film. Copied from the prose rather than invented.
 */
const LRI = "\u2066";
const PDI = "\u2069";

export function isolateNumber(text: string): string {
  return `${LRI}${text}${PDI}`;
}

/**
 * Statement prose with every number isolated, so bidi cannot reorder it.
 *
 * The spacing statement names two ranges - "about 20-40% of the delay for a week, falling to 5-10% for
 * a year" - and drawn raw in an RTL paragraph the first range was moved to the wrong end of the
 * sentence and the second percent sign was left alone at the start of its own line. A film whose
 * argument is that a number must be measured cannot print its own citation with the numbers
 * reordered, and no gate noticed because nothing measured the prose.
 *
 * The repair is the same one the value line already uses: U+2066 LEFT-TO-RIGHT ISOLATE around the
 * number and U+2069 POP DIRECTIONAL ISOLATE after it, with the percent sign inside the isolate so it
 * cannot separate from the number it belongs to. A range is one isolate, because "20-40%" is one
 * token to a reader and two numbers to bidi.
 */
/**
 * The prose split where a line may not break: the isolated numbers come back as their own runs so a
 * renderer can hold each one together. An isolate stops bidi reordering but not line breaking - the
 * browser will still break between "5-10" and "%" - so the token is drawn as one nowrap run.
 */
export function proseRuns(text: string): { text: string; nowrap: boolean }[] {
  const isolated = isolateProse(text);
  const runs: { text: string; nowrap: boolean }[] = [];
  const pattern = /\u2066[^\u2069]*\u2069/g;
  let cursor = 0;
  for (const match of isolated.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > cursor) runs.push({ text: isolated.slice(cursor, index), nowrap: false });
    runs.push({ text: match[0], nowrap: true });
    cursor = index + match[0].length;
  }
  if (cursor < isolated.length) runs.push({ text: isolated.slice(cursor), nowrap: false });
  return runs;
}

export function isolateProse(text: string): string {
  if (!text) return text;
  // A number, optionally a range of two, optionally with its percent sign, that is not already
  // inside an isolate.
  return text.replace(/(?<!\u2066)(\d+(?:[.,]\d+)?(?:\s*[-\u2013\u2014]\s*\d+(?:[.,]\d+)?)?\s*%)/g, (match) => `${LRI}${match.trim()}${PDI}`);
}

export function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(1)));
}

export function quantityText(quantity: SceneQuantity): string {
  const format = formatNumber;
  const top = quantity.value_max;
  const span =
    top !== undefined && top !== null && top !== quantity.value
      ? `${format(quantity.value)}-${format(top)}`
      : format(quantity.value);
  const unit = firstText(quantity.unit_ar, quantity.unit);
  const number = isolateNumber(span);
  return unit ? `${number} ${unit}` : number;
}

/** A straight path segment with a length, used for draw-on reveals. */
export type Segment = { x1: number; y1: number; x2: number; y2: number };

export function segmentLength(segment: Segment): number {
  return Math.hypot(segment.x2 - segment.x1, segment.y2 - segment.y1);
}

/** Point at progress p along a segment. */
export function pointAt(segment: Segment, p: number): { x: number; y: number } {
  const t = Math.min(1, Math.max(0, p));
  return {
    x: segment.x1 + (segment.x2 - segment.x1) * t,
    y: segment.y1 + (segment.y2 - segment.y1) * t,
  };
}

/**
 * The value line's rows, as data rather than as markup.
 *
 * A single quantity is one row and the unit beneath it. A comparison is two rows, each a number with
 * the side it belongs to, so the line never prints two numbers and leaves the reader to guess which
 * is which; the unit is printed once, under both. The rows come from here rather than from each
 * language's component so all six state the same fact the same way, and so a test can hold the shape
 * without rendering a film.
 */
export type ValueRow = { number: string; side?: string };
export type ValueLine = { rows: ValueRow[]; unit?: string };

/** Whether a quantity is a percentage, read from its own unit rather than a new field. */
export function isPercent(quantity: SceneQuantity): boolean {
  const unit = `${quantity.unit ?? ""} ${quantity.unit_ar ?? ""}`;
  return /percent|بالمئة/.test(unit);
}

/**
 * The unit a value line prints beside its numbers.
 *
 * When the number carries its own percent sign the unit must not say "percent" again: the sign is on
 * the numeral, so "بالمئة" comes off the label and what remains is what the label was actually for.
 */
export function unitLabel(quantity: SceneQuantity): string {
  const raw = firstText(quantity.unit_ar, quantity.unit);
  if (!isPercent(quantity)) return raw;
  return raw.replace(/بالمئة/g, "").replace(/\bpercent\b/gi, "").replace(/\s+/g, " ").trim();
}

export function valueLine(quantity: SceneQuantity): ValueLine {
  const unit = unitLabel(quantity);
  const mark = isPercent(quantity) ? "%" : "";
  const top = quantity.value_max;
  const span =
    top !== undefined && top !== null && top !== quantity.value
      ? `${formatNumber(quantity.value)}-${formatNumber(top)}`
      : formatNumber(quantity.value);
  if (quantity.value_second !== undefined && quantity.value_second !== null) {
    // The contract refuses a comparison without both sides, so the sides are present here; the
    // fallback keeps a malformed scene from drawing two anonymous numbers.
    const sides = quantity.comparison_ar;
    return {
      rows: [
        { number: isolateNumber(formatNumber(quantity.value) + mark), side: sides?.first },
        { number: isolateNumber(formatNumber(quantity.value_second) + mark), side: sides?.second },
      ],
      unit: unit || undefined,
    };
  }
  return { rows: [{ number: isolateNumber(span + mark) }], unit: unit || undefined };
}
