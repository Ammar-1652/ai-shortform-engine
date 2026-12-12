// The frame-margin judgement, kept as a pure function so its logic can be proved without a
// browser. It reads the worst text-box edge margin per edge over a film and returns the violations
// a 72 px frame margin produces. Margin furniture is excluded upstream, when the edges are read.
export const FRAME_MARGIN_PX = 72;

export function frameMarginViolations(perFrame, floor = FRAME_MARGIN_PX) {
  const worstEdge = new Map();
  for (const entry of perFrame) {
    const edges = entry.text_edge_margins;
    if (!edges) continue;
    for (const edge of ["left", "top", "right", "bottom"]) {
      const value = edges[edge];
      if (typeof value !== "number") continue;
      const held = worstEdge.get(edge);
      if (!held || value < held.value) worstEdge.set(edge, { value, frame: entry.frame });
    }
  }
  const violations = [];
  for (const [edge, held] of worstEdge) {
    if (held.value < floor) {
      violations.push({
        frame: held.frame,
        id: `text-${edge}`,
        kind: "frame_margin",
        detail: `a text box sits ${held.value} px from the ${edge} frame edge, inside the ${floor} px frame margin`,
      });
    }
  }
  return violations;
}
