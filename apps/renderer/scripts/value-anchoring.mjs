// The anchoring judgement, for the measurement side.
//
// The component keeps the same three checks in ValueLine.tsx, because the renderer has to declare
// its anchor and its tests have to exercise the mapping. Node cannot import a .tsx, so the pass
// carries this twin; value-anchoring.test.ts imports both and asserts they agree case for case, so
// the two cannot drift apart silently.
//
// Which edge the block's ink actually meets. The component declares the side it drew with; this
// reads where the ink landed. The two are different questions and the pass compares the answers, so
// agreement means the declaration matches the drawing rather than two copies of one piece of
// reasoning matching each other.
export function observedSide(input) {
  const tolerance = input.tolerance ?? 2;
  const leftMeets = Math.abs(input.blockLeft - input.rowLeft) <= tolerance;
  const rightMeets = Math.abs(input.blockRight - input.rowRight) <= tolerance;
  if (leftMeets && rightMeets) return "both";
  if (rightMeets) return "right";
  if (leftMeets) return "left";
  const leftVoid = input.blockLeft - input.rowLeft;
  const rightVoid = input.rowRight - input.blockRight;
  if (Math.abs(leftVoid - rightVoid) <= tolerance) return "centre";
  return "neither";
}

// A box inside its clearance is not a block in the right place: the first still that showed the
// defect had every box inside its limit and the block packed against the wrong edge of its own row.

export function anchoringViolations(input) {
  const tolerance = input.tolerance ?? 2;
  const anchor = input.anchor ?? "frame";
  const violations = [];
  const side = input.side;
  // A centred block has void on both sides on purpose, so the two one-sided checks say nothing about
  // it. What it can still do wrong is sit off centre or run out of its row.
  if (side === "centre") {
    const leftVoid = input.blockLeft - input.rowLeft;
    const rightVoid = input.rowRight - input.blockRight;
    // Running past the row's ends is containment, and the pass asks it in the harness over the ink
    // against every container the block sits in. Asking it here as well made a 4.9 px overhang
    // arrive as an anchoring disagreement, which is a different question with a different fix.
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
  // The side itself is observed by observedSide and compared with the declaration in the pass; this
  // function only asks the questions the declaration can answer on its own (the frame margin).
  // The far-side overhang is containment too, measured in the harness over the ink.
  const frameMargin = side === "right" ? input.frameWidth - nearEdge : nearEdge;
  if (anchor === "frame" && Math.abs(frameMargin - input.margin) > tolerance + 8) {
    violations.push(
      `the block's ${side} edge sits ${frameMargin.toFixed(1)} px from the frame, against the ` +
        `composition's ${input.margin} px margin`,
    );
  }
  return violations;
}
