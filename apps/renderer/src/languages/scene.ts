/**
 * Shared scene foundations: semantic nodes and edges, a deterministic grid, isometric
 * projection, and path drawing driven by a 0..1 progress. Every language composes these;
 * none of them invents its own layout arithmetic.
 */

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
  metric: string;
  unit: string;
  /** The unit in the film's own language; the annotation prints this, never the English `unit`. */
  unit_ar?: string;
  value: number;
  /** The upper bound when the source states a range. Absent for a point value. */
  value_max?: number;
  value_second?: number;
  /** The two sides of a comparison, named in the film's language. Required with value_second. */
  comparison_ar?: { first: string; second: string };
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
  /** Indices into `Scene.sources` that support this node. */
  evidence?: number[];
  /** Optional second line: a note, a translation, a unit. */
  note?: string;
};

export type SceneEdge = {
  from: string;
  to: string;
  label?: string;
  kind?: "flow" | "relation" | "callout";
  /** What the edge asserts. A drawing must not turn "supports" into a causal arrow. */
  relation?: "causes" | "produces" | "enables" | "carries" | "measures" | "supports" | "part_of" | "contrast" | "sequence";
  evidence?: number[];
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
export function quantityText(quantity: SceneQuantity): string {
  const format = (value: number): string => (Number.isInteger(value) ? String(value) : String(Number(value.toFixed(1))));
  const top = quantity.value_max;
  const span =
    top !== undefined && top !== null && top !== quantity.value
      ? `${format(quantity.value)}-${format(top)}`
      : format(quantity.value);
  const unit = quantity.unit_ar ?? quantity.unit;
  return unit ? `${span} ${unit}` : span;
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
