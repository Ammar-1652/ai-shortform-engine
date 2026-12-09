/**
 * Text ink against the box that declares it.
 *
 * A box that reports a height while its ink exceeds it is the same class of defect as a fill measure
 * that could never fail and a font that was not in the digest: the number exists, it is published,
 * and nothing compares it to the thing it describes. The whiteboard card's lettering box was given
 * 145.2 px and its three lines needed 156.2, spilling 5.8 px above and 5.2 below, visibly, and every
 * gate passed because no gate read the ink against the box.
 */

export type InkBoxInput = {
  /** What the box is, so a violation names it. */
  name: string;
  boxTop: number;
  boxBottom: number;
  /** The drawn ink, from a range over the element's contents rather than its rect. */
  inkTop: number;
  inkBottom: number;
  /** How far the ink may reach past the box before it counts, in px. */
  tolerance?: number;
};

export function inkOverflowViolations(input: InkBoxInput): string[] {
  const tolerance = input.tolerance ?? 1;
  const violations: string[] = [];
  const above = input.boxTop - input.inkTop;
  const below = input.inkBottom - input.boxBottom;
  if (above > tolerance) {
    violations.push(
      `${input.name}: ink sits ${above.toFixed(1)} px above its declared box ` +
        `(ink top ${input.inkTop.toFixed(1)}, box top ${input.boxTop.toFixed(1)})`,
    );
  }
  if (below > tolerance) {
    violations.push(
      `${input.name}: ink sits ${below.toFixed(1)} px below its declared box ` +
        `(ink bottom ${input.inkBottom.toFixed(1)}, box bottom ${input.boxBottom.toFixed(1)})`,
    );
  }
  return violations;
}
