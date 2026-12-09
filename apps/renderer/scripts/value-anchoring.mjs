// The anchoring judgement, for the measurement side.
//
// The component keeps the same three checks in ValueLine.tsx, because the renderer has to declare
// its anchor and its tests have to exercise the mapping. Node cannot import a .tsx, so the pass
// carries this twin; value-anchoring.test.ts imports both and asserts they agree case for case, so
// the two cannot drift apart silently.
//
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
    if (leftVoid < -tolerance) {
      violations.push(`the block runs ${Math.abs(leftVoid).toFixed(1)} px past the left end of its row`);
    }
    if (rightVoid < -tolerance) {
      violations.push(`the block runs ${Math.abs(rightVoid).toFixed(1)} px past the right end of its row`);
    }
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
  const farEdge = side === "right" ? input.blockLeft : input.blockRight;
  const rowFar = side === "right" ? input.rowLeft : input.rowRight;
  const inkSideVoid = side === "right" ? rowEdge - nearEdge : nearEdge - rowEdge;
  if (Math.abs(inkSideVoid) > tolerance) {
    violations.push(
      `the block leaves ${inkSideVoid.toFixed(1)} px of void on the ${side} side of its own row ` +
        `(block ${side} edge ${nearEdge.toFixed(1)}, row ${side} edge ${rowEdge.toFixed(1)}); ` +
        `the composition hangs from the ${side}`,
    );
  }
  const farVoid = side === "right" ? farEdge - rowFar : rowFar - farEdge;
  if (farVoid < -tolerance) {
    violations.push(`the block runs ${Math.abs(farVoid).toFixed(1)} px past its row on the far side`);
  }
  const frameMargin = side === "right" ? input.frameWidth - nearEdge : nearEdge;
  if (anchor === "frame" && Math.abs(frameMargin - input.margin) > tolerance + 8) {
    violations.push(
      `the block's ${side} edge sits ${frameMargin.toFixed(1)} px from the frame, against the ` +
        `composition's ${input.margin} px margin`,
    );
  }
  return violations;
}
