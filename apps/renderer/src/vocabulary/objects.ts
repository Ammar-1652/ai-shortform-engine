/**
 * The shared creative object vocabulary.
 *
 * One definition per meaningful object, presented in six styles, so the six languages differ in
 * grammar rather than in inventory. A scene names an archetype and what it means; a language asks
 * the vocabulary for that archetype in its own presentation style and gets geometry, states and an
 * animation envelope. Nothing here names a subject: "instrument" draws a satellite's clock, a
 * thermometer or a gauge without knowing which it is.
 *
 * Geometry lives in a 0..100 box, origin top-left, so any language can scale and place it. Every
 * value is data: a scene payload never carries executable code.
 */

export type PresentationStyle = "line" | "pictogram" | "isometric" | "schematic" | "geometric" | "spatial";

export const PRESENTATION_STYLES: PresentationStyle[] = [
  "line",
  "pictogram",
  "isometric",
  "schematic",
  "geometric",
  "spatial",
];

export type Primitive =
  | { shape: "circle"; cx: number; cy: number; r: number; fill?: boolean }
  | { shape: "rect"; x: number; y: number; w: number; h: number; fill?: boolean }
  | { shape: "line"; x1: number; y1: number; x2: number; y2: number }
  | { shape: "path"; d: string; fill?: boolean }
  | { shape: "text"; x: number; y: number; slot: "label" | "note" | "value" };

export type ObjectState = "rest" | "active" | "highlighted" | "measured";

export type AnimationEnvelope = {
  /** Frames the entrance may take, in beat frames. */
  entrance: number;
  /** Frames the object holds its drawn state. */
  hold: number;
  /** Frames the exit may take; 0 means the object stays to the cut. */
  exit: number;
};

export type Archetype = {
  /** Stable identity. A scene references this, never a drawing. */
  id: string;
  /** What the object is in the argument, in one line. */
  semantic_role: string;
  /** The states this archetype can be shown in. */
  states: ObjectState[];
  /** Base geometry, drawn in the "line" style before a presentation transform. */
  base: Primitive[];
  envelope: AnimationEnvelope;
};

export type Presentation = {
  archetype: string;
  style: PresentationStyle;
  state: ObjectState;
  primitives: Primitive[];
  envelope: AnimationEnvelope;
};

/** Objects required by the two approved subjects, kept generic so another subject maps onto them. */
export const ARCHETYPES: Record<string, Archetype> = {
  unit: {
    id: "unit",
    semantic_role: "a discrete thing the argument counts",
    states: ["rest", "active", "highlighted"],
    base: [
      { shape: "rect", x: 26, y: 26, w: 48, h: 48 },
      { shape: "text", x: 50, y: 80, slot: "label" },
    ],
    envelope: { entrance: 1, hold: 3, exit: 1 },
  },
  instrument: {
    id: "instrument",
    semantic_role: "a unit that measures or keeps time",
    states: ["rest", "active", "highlighted", "measured"],
    base: [
      { shape: "circle", cx: 50, cy: 46, r: 26 },
      { shape: "line", x1: 50, y1: 46, x2: 50, y2: 30 },
      { shape: "line", x1: 50, y1: 46, x2: 62, y2: 50 },
      { shape: "text", x: 50, y: 82, slot: "label" },
    ],
    envelope: { entrance: 1, hold: 4, exit: 1 },
  },
  signal: {
    id: "signal",
    semantic_role: "something travelling from one thing to another",
    states: ["rest", "active"],
    base: [
      { shape: "line", x1: 14, y1: 50, x2: 86, y2: 50 },
      { shape: "path", d: "M 78 42 L 88 50 L 78 58" },
    ],
    envelope: { entrance: 1, hold: 2, exit: 1 },
  },
  receiver: {
    id: "receiver",
    semantic_role: "the thing the argument arrives at",
    states: ["rest", "active", "highlighted"],
    base: [
      { shape: "rect", x: 34, y: 30, w: 32, h: 40 },
      { shape: "line", x1: 34, y1: 30, x2: 26, y2: 18 },
      { shape: "text", x: 50, y: 82, slot: "label" },
    ],
    envelope: { entrance: 1, hold: 3, exit: 1 },
  },
  curve: {
    id: "curve",
    semantic_role: "a measured change over a span",
    states: ["rest", "active", "measured"],
    base: [
      { shape: "path", d: "M 12 22 C 34 26, 52 54, 88 78" },
      { shape: "line", x1: 12, y1: 12, x2: 12, y2: 82 },
      { shape: "line", x1: 12, y1: 82, x2: 88, y2: 82 },
    ],
    envelope: { entrance: 2, hold: 4, exit: 1 },
  },
  interval: {
    id: "interval",
    semantic_role: "a span between two points in time",
    states: ["rest", "active", "highlighted"],
    base: [
      { shape: "line", x1: 14, y1: 50, x2: 86, y2: 50 },
      { shape: "line", x1: 14, y1: 40, x2: 14, y2: 60 },
      { shape: "line", x1: 86, y1: 40, x2: 86, y2: 60 },
      { shape: "text", x: 50, y: 70, slot: "label" },
    ],
    envelope: { entrance: 1, hold: 3, exit: 1 },
  },
  bar: {
    id: "bar",
    semantic_role: "a magnitude on a common scale",
    states: ["rest", "measured"],
    base: [
      { shape: "rect", x: 30, y: 20, w: 20, h: 62 },
      { shape: "line", x1: 22, y1: 82, x2: 62, y2: 82 },
      { shape: "text", x: 40, y: 92, slot: "value" },
    ],
    envelope: { entrance: 1, hold: 3, exit: 1 },
  },
  link: {
    id: "link",
    semantic_role: "a stated relationship between two things",
    states: ["rest", "active"],
    base: [
      { shape: "line", x1: 18, y1: 50, x2: 82, y2: 50 },
      { shape: "circle", cx: 18, cy: 50, r: 5, fill: true },
      { shape: "circle", cx: 82, cy: 50, r: 5, fill: true },
    ],
    envelope: { entrance: 1, hold: 2, exit: 1 },
  },
  plate: {
    id: "plate",
    semantic_role: "a surface that carries a label",
    states: ["rest", "highlighted"],
    base: [
      { shape: "rect", x: 14, y: 34, w: 72, h: 32 },
      { shape: "text", x: 50, y: 54, slot: "label" },
    ],
    envelope: { entrance: 1, hold: 4, exit: 1 },
  },
};

/**
 * Present one archetype in one style. The base geometry is authored once; the transform is what
 * makes a line drawing, a pictogram, an isometric object, a technical schematic, a geometric graphic
 * or a spatial element out of it, so the same fact is never defined six times.
 */
export function present(archetypeId: string, style: PresentationStyle, state: ObjectState = "rest"): Presentation {
  const archetype = ARCHETYPES[archetypeId];
  if (!archetype) throw new Error(`unknown archetype: ${archetypeId}`);
  if (!archetype.states.includes(state)) {
    throw new Error(`${archetypeId} has no ${state} state; it has ${archetype.states.join(", ")}`);
  }
  return {
    archetype: archetypeId,
    style,
    state,
    primitives: transform(archetype.base, style, state),
    envelope: archetype.envelope,
  };
}

function transform(base: Primitive[], style: PresentationStyle, state: ObjectState): Primitive[] {
  const emphasised = state === "active" || state === "highlighted";
  switch (style) {
    case "line":
      // Outline only: strokes, no fills, the label kept as a slot.
      return base.map((item) => ("fill" in item || item.shape === "rect" || item.shape === "circle" || item.shape === "path"
        ? { ...item, fill: false }
        : item));
    case "pictogram":
      // Flat silhouette: closed shapes filled, and a stroke becomes a ribbon so a pictogram reads as
      // a solid mark rather than a hairline.
      return base.flatMap((item): Primitive[] => {
        if (item.shape === "rect" || item.shape === "circle" || item.shape === "path") {
          return [{ ...item, fill: true }];
        }
        if (item.shape === "line") {
          return [item, { shape: "line" as const, x1: item.x1 + 3, y1: item.y1 + 3, x2: item.x2 + 3, y2: item.y2 + 3 }];
        }
        return [item];
      });
    case "isometric":
      // Projected: a second outline offset up and right, which reads as depth.
      return [
        ...base,
        ...base.map((item) =>
          item.shape === "rect"
            ? { shape: "line" as const, x1: item.x + 8, y1: item.y - 8, x2: item.x + item.w + 8, y2: item.y - 8 }
            : item.shape === "circle"
              ? { shape: "line" as const, x1: item.cx + 8, y1: item.cy - item.r - 8, x2: item.cx + item.r + 8, y2: item.cy - 8 }
              : item,
        ),
      ];
    case "schematic":
      // Drafting: the object plus a dimension line across its width.
      return [
        ...base,
        { shape: "line", x1: 10, y1: 92, x2: 90, y2: 92 },
        { shape: "line", x1: 10, y1: 88, x2: 10, y2: 96 },
        { shape: "line", x1: 90, y1: 88, x2: 90, y2: 96 },
      ];
    case "geometric":
      // Flat colour blocks on a baseline rule: the shape reduced to its bounding form, with the
      // measured baseline the geometric grammar draws under every object.
      return [
        ...base.map((item) =>
          item.shape === "path"
            ? { shape: "rect" as const, x: 12, y: 22, w: 76, h: 56, fill: true }
            : "fill" in item || item.shape === "rect" || item.shape === "circle"
              ? { ...item, fill: true }
              : item,
        ),
        { shape: "line", x1: 8, y1: 96, x2: 92, y2: 96 },
      ];
    case "spatial":
      // A framed element: the object inside a viewport with a corner mark.
      return [
        { shape: "rect", x: 6, y: 6, w: 88, h: 88 },
        ...base,
        { shape: "line", x1: 6, y1: 18, x2: 18, y2: 6 },
        ...(emphasised ? [{ shape: "line" as const, x1: 6, y1: 94, x2: 18, y2: 82 }] : []),
      ];
    default:
      throw new Error(`unknown presentation style: ${style}`);
  }
}
