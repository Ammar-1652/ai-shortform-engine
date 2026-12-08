/**
 * Shared scene foundations: semantic nodes and edges, a deterministic grid, isometric
 * projection, and path drawing driven by a 0..1 progress. Every language composes these;
 * none of them invents its own layout arithmetic.
 */

export type NodeRole = "concept" | "step" | "quantity" | "object" | "label";

export type SceneNode = {
  id: string;
  label: string;
  role: NodeRole;
  /** Optional numeric value the layout may use for size or position. */
  value?: number;
  /** Optional second line: a note, a translation, a unit. */
  note?: string;
};

export type SceneEdge = {
  from: string;
  to: string;
  label?: string;
  kind?: "flow" | "relation" | "callout";
};

export type Scene = {
  title: string;
  subtitle?: string;
  nodes: SceneNode[];
  edges: SceneEdge[];
  /** Facts the film must state, in reading order. */
  statements: string[];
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
