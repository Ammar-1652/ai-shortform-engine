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
    // One solid thing seen in three-quarter view: a front face, a top and a side, so it reads as a
    // discrete object rather than a bag, a lock or a blank square, and names no subject.
    base: [
      { shape: "rect", x: 26, y: 40, w: 40, h: 38 },
      { shape: "path", d: "M 26 40 L 40 26 L 80 26 L 66 40" },
      { shape: "path", d: "M 66 40 L 80 26 L 80 64 L 66 78" },
      { shape: "text", x: 50, y: 94, slot: "label" },
    ],
    envelope: { entrance: 1, hold: 3, exit: 1 },
  },
  instrument: {
    id: "instrument",
    semantic_role: "a unit that measures or keeps time",
    states: ["rest", "active", "highlighted", "measured"],
    // A dial: face, ticks, a needle and a stem. Which instrument it is comes from the scene.
    base: [
      { shape: "circle", cx: 50, cy: 42, r: 24 },
      { shape: "circle", cx: 50, cy: 42, r: 17 },
      { shape: "line", x1: 50, y1: 18, x2: 50, y2: 23 },
      { shape: "line", x1: 74, y1: 42, x2: 69, y2: 42 },
      { shape: "line", x1: 50, y1: 66, x2: 50, y2: 61 },
      { shape: "line", x1: 26, y1: 42, x2: 31, y2: 42 },
      { shape: "line", x1: 50, y1: 42, x2: 60, y2: 31 },
      { shape: "rect", x: 45, y: 66, w: 10, h: 14 },
      { shape: "text", x: 50, y: 94, slot: "label" },
    ],
    envelope: { entrance: 1, hold: 4, exit: 1 },
  },
  signal: {
    id: "signal",
    semantic_role: "something travelling from one thing to another",
    states: ["rest", "active"],
    // A directed transmission: a shaft with a head and two waves leaving it.
    base: [
      { shape: "line", x1: 10, y1: 50, x2: 74, y2: 50 },
      { shape: "path", d: "M 66 40 L 82 50 L 66 60" },
      { shape: "path", d: "M 30 34 a 24 24 0 0 1 0 32" },
      { shape: "path", d: "M 20 26 a 34 34 0 0 1 0 48" },
    ],
    envelope: { entrance: 1, hold: 2, exit: 1 },
  },
  receiver: {
    id: "receiver",
    semantic_role: "the thing the argument arrives at",
    states: ["rest", "active", "highlighted"],
    // A handset with a screen and two incoming waves: the thing the signal reaches.
    base: [
      { shape: "rect", x: 34, y: 34, w: 30, h: 48 },
      { shape: "rect", x: 40, y: 42, w: 18, h: 28 },
      { shape: "line", x1: 45, y1: 76, x2: 53, y2: 76 },
      { shape: "path", d: "M 72 40 a 18 18 0 0 1 0 26" },
      { shape: "path", d: "M 80 32 a 28 28 0 0 1 0 42" },
      { shape: "text", x: 50, y: 94, slot: "label" },
    ],
    envelope: { entrance: 1, hold: 3, exit: 1 },
  },
  rate: {
    id: "rate",
    semantic_role: "a quantity accumulating at a constant rate",
    states: ["rest", "active", "measured"],
    // A straight line at constant slope over a time axis, with an arrowhead where it leaves the
    // frame. A falling curve said the offset decays to zero; a constant offset does not decay, and a
    // glyph that says otherwise asserts something false about the number it encodes.
    base: [
      { shape: "line", x1: 14, y1: 86, x2: 90, y2: 86 },
      { shape: "line", x1: 14, y1: 86, x2: 14, y2: 16 },
      { shape: "line", x1: 30, y1: 86, x2: 30, y2: 82 },
      { shape: "line", x1: 52, y1: 86, x2: 52, y2: 82 },
      { shape: "line", x1: 74, y1: 86, x2: 74, y2: 82 },
      { shape: "path", d: "M 16 82 L 86 26" },
      { shape: "path", d: "M 78 27 L 86 26 L 84 34" },
    ],
    envelope: { entrance: 2, hold: 4, exit: 1 },
  },
  curve: {
    id: "curve",
    semantic_role: "a measured change over a span",
    states: ["rest", "active", "measured"],
    // Axes with heads, ticks and a decaying curve: a chart, not a squiggle.
    base: [
      { shape: "line", x1: 14, y1: 14, x2: 14, y2: 84 },
      { shape: "line", x1: 14, y1: 84, x2: 88, y2: 84 },
      { shape: "path", d: "M 14 16 L 14 10 M 14 16 L 20 16" },
      { shape: "path", d: "M 88 84 L 92 78 M 88 84 L 92 90" },
      { shape: "path", d: "M 18 24 C 40 28, 58 56, 84 74" },
      { shape: "line", x1: 18, y1: 84, x2: 18, y2: 80 },
      { shape: "line", x1: 52, y1: 84, x2: 52, y2: 80 },
      { shape: "line", x1: 84, y1: 84, x2: 84, y2: 80 },
      { shape: "text", x: 50, y: 96, slot: "label" },
    ],
    envelope: { entrance: 2, hold: 4, exit: 1 },
  },
  interval: {
    id: "interval",
    semantic_role: "a span between two points in time",
    states: ["rest", "active", "highlighted"],
    // A bracket with witness ticks at both ends: the span itself is the drawing.
    base: [
      { shape: "line", x1: 16, y1: 50, x2: 84, y2: 50 },
      { shape: "line", x1: 16, y1: 36, x2: 16, y2: 64 },
      { shape: "line", x1: 84, y1: 36, x2: 84, y2: 64 },
      { shape: "path", d: "M 16 50 l 8 -5 M 16 50 l 8 5" },
      { shape: "path", d: "M 84 50 l -8 -5 M 84 50 l -8 5" },
      { shape: "line", x1: 16, y1: 24, x2: 16, y2: 34 },
      { shape: "line", x1: 84, y1: 24, x2: 84, y2: 34 },
      { shape: "text", x: 50, y: 80, slot: "label" },
    ],
    envelope: { entrance: 1, hold: 3, exit: 1 },
  },
  bar: {
    id: "bar",
    semantic_role: "a magnitude on a common scale",
    states: ["rest", "measured"],
    // A bar standing on a ruled baseline with a scale tick, so its height means something.
    base: [
      { shape: "rect", x: 34, y: 22, w: 26, h: 58 },
      { shape: "line", x1: 20, y1: 80, x2: 78, y2: 80 },
      { shape: "line", x1: 20, y1: 60, x2: 26, y2: 60 },
      { shape: "line", x1: 20, y1: 40, x2: 26, y2: 40 },
      { shape: "line", x1: 20, y1: 22, x2: 26, y2: 22 },
      { shape: "text", x: 50, y: 94, slot: "value" },
    ],
    envelope: { entrance: 1, hold: 3, exit: 1 },
  },
  tally: {
    id: "tally",
    semantic_role: "a count of discrete things, not a share of one",
    states: ["rest", "measured"],
    // Four marks and a strike across them on a ruled baseline: the mark a count makes, so a count
    // and a share are never the same drawing.
    base: [
      { shape: "line", x1: 14, y1: 74, x2: 86, y2: 74 },
      { shape: "line", x1: 26, y1: 30, x2: 26, y2: 74 },
      { shape: "line", x1: 38, y1: 30, x2: 38, y2: 74 },
      { shape: "line", x1: 50, y1: 30, x2: 50, y2: 74 },
      { shape: "line", x1: 62, y1: 30, x2: 62, y2: 74 },
      { shape: "line", x1: 20, y1: 66, x2: 70, y2: 38 },
      { shape: "text", x: 50, y: 92, slot: "value" },
    ],
    envelope: { entrance: 1, hold: 3, exit: 1 },
  },
  link: {
    id: "link",
    semantic_role: "a stated relationship between two things",
    states: ["rest", "active"],
    // Two terminals joined by a line with a head, so direction is visible.
    base: [
      { shape: "circle", cx: 16, cy: 50, r: 7 },
      { shape: "circle", cx: 84, cy: 50, r: 7 },
      { shape: "line", x1: 24, y1: 50, x2: 74, y2: 50 },
      { shape: "path", d: "M 68 43 L 78 50 L 68 57" },
    ],
    envelope: { entrance: 1, hold: 2, exit: 1 },
  },
  position: {
    id: "position",
    semantic_role: "a place inside a bounded area",
    states: ["rest", "active", "highlighted"],
    // A bounded area with one marked point in it. A handset with waves was read as a phone, not as
    // where the phone is: the fact is a location, so the drawing has to show a place in a frame.
    base: [
      { shape: "rect", x: 6, y: 14, w: 88, h: 72 },
      { shape: "circle", cx: 62, cy: 44, r: 7, fill: true },
      { shape: "line", x1: 62, y1: 26, x2: 62, y2: 62 },
      { shape: "line", x1: 44, y1: 44, x2: 80, y2: 44 },
    ],
    envelope: { entrance: 10, hold: 40, exit: 0 },
  },
  comparison: {
    id: "comparison",
    semantic_role: "two parts of the same whole, compared",
    states: ["rest", "active", "highlighted", "measured"],
    // One frame is the whole, and both values fill it: a card whose label compares 47.3% with 36.7%
    // drew a single share, so it drew half its own sentence. The two fills share the frame, so the
    // comparison is the drawing.
    base: [
      { shape: "rect", x: 0, y: 14, w: 100, h: 32 },
      { shape: "rect", x: 0, y: 14, w: 100, h: 32, fill: true },
      { shape: "rect", x: 0, y: 54, w: 100, h: 32 },
      { shape: "rect", x: 0, y: 54, w: 100, h: 32, fill: true },
    ],
    envelope: { entrance: 10, hold: 40, exit: 0 },
  },
  share: {
    id: "share",
    semantic_role: "a part of a whole, measured against the whole",
    states: ["rest", "active", "highlighted", "measured"],
    // A 100% frame with the filled portion inside it. The frame is the whole, so a reader can see
    // what the number is a fraction of: a bar alone was read as 39% of its card under a label that
    // said 10%. Both share facts use this one grammar, so 10% and 60% are comparable drawings.
    base: [
      { shape: "rect", x: 0, y: 25, w: 100, h: 50 },
      { shape: "rect", x: 0, y: 25, w: 100, h: 50, fill: true },
    ],
    envelope: { entrance: 10, hold: 40, exit: 0 },
  },
  transfer: {
    id: "transfer",
    semantic_role: "a quantity moved across a boundary",
    states: ["rest", "active", "highlighted"],
    // A solid arrow through a wall. It carries no terminals and no junction dot, so it cannot be
    // read as another relation: the sheet's relations are dashed, join two plates and meet a dot.
    base: [
      { shape: "line", x1: 50, y1: 6, x2: 50, y2: 94 },
      { shape: "path", d: "M 6 50 H 94" },
      { shape: "path", d: "M 80 40 L 94 50 L 80 60" },
    ],
    envelope: { entrance: 12, hold: 40, exit: 0 },
  },
  plate: {
    id: "plate",
    semantic_role: "a surface that carries a label",
    states: ["rest", "highlighted"],
    // A flat slab bolted at two points with a ruled band across it: a plate that carries a label,
    // not a sheet of paper. The two holes are what make it a plate at a glance.
    base: [
      { shape: "rect", x: 12, y: 30, w: 76, h: 40 },
      { shape: "circle", cx: 22, cy: 39, r: 3 },
      { shape: "circle", cx: 78, cy: 39, r: 3 },
      { shape: "line", x1: 12, y1: 52, x2: 88, y2: 52 },
      { shape: "line", x1: 12, y1: 60, x2: 88, y2: 60 },
      { shape: "text", x: 50, y: 68, slot: "label" },
    ],
    envelope: { entrance: 1, hold: 4, exit: 1 },
  },
};

/**
 * Present one archetype in one style. The base geometry is authored once; the transform is what
 * makes a line drawing, a pictogram, an isometric object, a technical schematic, a geometric graphic
 * or a spatial element out of it, so the same fact is never defined six times.
 */
export function present(
  archetypeId: string,
  style: PresentationStyle,
  state: ObjectState = "rest",
  options: { fraction?: number; count?: number; fraction2?: number; illustrative?: boolean } = {},
): Presentation {
  const archetype = ARCHETYPES[archetypeId];
  if (!archetype) throw new Error(`unknown archetype: ${archetypeId}`);
  if (!archetype.states.includes(state)) {
    throw new Error(`${archetypeId} has no ${state} state; it has ${archetype.states.join(", ")}`);
  }
  // A magnitude draws to a fraction of its own scale, about its own baseline, so two values of the
  // same metric are different drawings rather than the same shape with different numbers.
  const base =
    archetypeId === "tally" && options.count !== undefined
      ? tallyMarks(options.count)
      : archetypeId === "bar" && options.fraction !== undefined
        ? scaleBar(archetype.base, options.fraction)
        : archetypeId === "curve" && options.fraction !== undefined
          ? scaleCurve(archetype.base, options.fraction)
          : archetypeId === "share" && options.fraction !== undefined
            ? scaleShare(archetype.base, options.fraction)
            : archetypeId === "comparison" && options.fraction !== undefined
              ? scaleComparison(archetype.base, options.fraction, options.fraction2 ?? 0)
            : archetype.base;
  // AN ILLUSTRATIVE CURVE IS A CURVE AND NOTHING ELSE. The archetype declared its own role as "a
  // measured change over a span" and drew axes with heads, end ticks and three interior ticks, so
  // every call site drew a measured chart whether or not the node had a measurement behind it. The
  // forgetting curve carries no values, and the axes were most of its ink - which is why it read as a
  // triangle. The role belongs to the node, so the option belongs to the call: illustrative drops the
  // axes, the heads and the ticks, and the drawing is the decay alone.
  // The illustrative curve is a decay, not the measured chart's S. The measured path starts flat and
  // steepens, which is the right shape for a plotted series and the wrong one for forgetting: what the
  // source describes is a steep loss that flattens, and the measured path drawn alone read as a
  // diagonal. Same span, same band, the curvature reversed.
  const drawn = options.illustrative && archetypeId === "curve"
    // The span is the full 0..100 width and the fall is 40 units, so a body zone that is wider than
    // it is tall gets a curve that fills it without being stretched to do it: at 392 px wide the decay
    // is 178 px tall in a 185 px zone, and the fit that used to shrink it to a wedge has nothing to do.
    ? [{ shape: "path" as const, d: "M 6 30 C 26 64, 60 68, 94 70" }]
    : base;
  return {
    archetype: archetypeId,
    style,
    state,
    primitives: transform(drawn, style, state),
    envelope: archetype.envelope,
  };
}

/** A count draws itself: four strokes for four, a strike through each completed five.
 *
 *  The tally was a fixed five-mark drawing, so a card whose label said four printed the mark for
 *  five. A count that cannot take the count is decoration.
 */
function tallyMarks(count: number): Primitive[] {
  const whole = Math.max(0, Math.floor(count));
  const groups = Math.floor(whole / 5);
  const rest = whole % 5;
  const out: Primitive[] = [];
  let x = 10;
  const top = 22;
  const bottom = 78;
  for (let g = 0; g < groups; g += 1) {
    for (let i = 0; i < 4; i += 1) out.push({ shape: "line", x1: x + i * 12, y1: top, x2: x + i * 12, y2: bottom });
    out.push({ shape: "path", d: `M ${x - 5} ${bottom - 8} L ${x + 41} ${top + 8}` });
    x += 54;
  }
  for (let i = 0; i < rest; i += 1) out.push({ shape: "line", x1: x + i * 12, y1: top, x2: x + i * 12, y2: bottom });
  out.push({ shape: "line", x1: 4, y1: bottom + 8, x2: 96, y2: bottom + 8 });
  return out;
}

/** A curve draws to a fraction of its own height, about its own baseline. */
function scaleCurve(base: Primitive[], fraction: number): Primitive[] {
  const f = Math.max(0, Math.min(1, fraction));
  return base.map((primitive) => {
    if (primitive.shape === "path" && primitive.d.includes("C")) {
      // The plotted curve is the only cubic path: squash it about the baseline at y 84.
      const scaled = primitive.d.replace(/(-?\d+(?:\.\d+)?)[ ,](-?\d+(?:\.\d+)?)/g, (m, a, b) => {
        const y = 84 - (84 - Number(b)) * f;
        return `${a} ${Math.round(y * 100) / 100}`;
      });
      return { ...primitive, d: scaled };
    }
    return primitive;
  });
}

/** A share's own fraction of its whole: a percent is hundredths, a stated fraction is used as it
 * stands. One home for the rule, so every language fills a share by the same reading of its unit. */
export function shareFraction(quantity: { value: number; unit: string }): number {
  return /percent|٪|%/.test(quantity.unit) ? quantity.value / 100 : quantity.value;
}

/** Fill the share's frame to a fraction of its width, keeping the frame itself whole. */
/** Fill both bars of a comparison to their own fractions, leaving both frames whole. */
export function scaleComparison(base: Primitive[], first: number, second: number): Primitive[] {
  const clamp = (value: number) => Math.max(0, Math.min(1, value));
  let index = 0;
  return base.map((primitive) => {
    if (primitive.shape === "rect" && primitive.fill) {
      const width = primitive.w * clamp(index === 0 ? first : second);
      index += 1;
      return { ...primitive, w: width };
    }
    return primitive;
  });
}

export function scaleShare(base: Primitive[], fraction: number): Primitive[] {
  const filled = Math.max(0, Math.min(1, fraction));
  return base.map((primitive) =>
    primitive.shape === "rect" && primitive.fill ? { ...primitive, w: primitive.w * filled } : primitive,
  );
}

/** Shorten the bar's column to a fraction of its height, keeping its baseline where it is. */
function scaleBar(base: Primitive[], fraction: number): Primitive[] {
  const f = Math.min(1, Math.max(0.12, fraction));
  return base.map((item) => {
    if (item.shape === "rect" && item.h > 30) {
      const h = item.h * f;
      return { ...item, y: item.y + (item.h - h), h };
    }
    return item;
  });
}

function transform(base: Primitive[], style: PresentationStyle, state: ObjectState): Primitive[] {
  const emphasised = state === "active" || state === "highlighted";
  switch (style) {
    case "line":
      // Outline only, except the regions an archetype declares as filled: a share's portion is ink
      // inside its frame and the value is the ink. Stripping the fill left a divider, and the reader
      // had to guess which side of it was the quantity - on a 10% card a wrong guess reads 90%.
      return base.map((item) => ("fill" in item ? { ...item, fill: item.fill === true } : item));
    case "pictogram":
      // Flat silhouette: a shape the archetype marks as filled is solid, and a stroke becomes a
      // ribbon so a pictogram reads as a mark rather than a hairline. A shape the archetype leaves
      // unfilled stays unfilled. Filling every closed shape turned a share's 100% frame into one
      // solid block, so the portion carrying the value vanished inside it, and it filled an open
      // curve into a wedge: the pictogram was drawing a rectangle where the content was a fraction.
      return base.flatMap((item): Primitive[] => {
        if (item.shape === "line") {
          return [item, { shape: "line" as const, x1: item.x1 + 3, y1: item.y1 + 3, x2: item.x2 + 3, y2: item.y2 + 3 }];
        }
        if (item.shape === "rect" || item.shape === "circle" || item.shape === "path") {
          return item.fill === true ? [{ ...item, fill: true }] : [item];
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


/** The vertical band the drawn primitives actually occupy, in their own 0..100 space.
 *
 *  A glyph box that is square because the viewBox is square reserves whatever the ink does not use,
 *  and that empty height looks like it encodes something. The band is what the drawing needs: the
 *  share archetype is two rects at y 25..75, so its band is 50 units tall and a box that is 138.6
 *  wide only needs to be 69.3 tall. Computed from the primitives rather than declared per archetype,
 *  so a new drawing cannot reintroduce the empty square.
 */
export function inkBand(primitives: Primitive[]): { top: number; bottom: number } {
  let top = Number.POSITIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  const take = (a: number, b: number) => {
    top = Math.min(top, a);
    bottom = Math.max(bottom, b);
  };
  for (const item of primitives) {
    if (item.shape === "rect") take(item.y, item.y + item.h);
    else if (item.shape === "line") take(Math.min(item.y1, item.y2), Math.max(item.y1, item.y2));
    else if (item.shape === "circle") take(item.cy - item.r, item.cy + item.r);
    else if (item.shape === "text") take(item.y - 8, item.y + 2);
    else take(0, 100);
  }
  if (!Number.isFinite(top) || !Number.isFinite(bottom) || bottom <= top) return { top: 0, bottom: 100 };
  return { top, bottom };
}
