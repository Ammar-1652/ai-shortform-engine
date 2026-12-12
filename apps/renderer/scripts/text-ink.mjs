/**
 * The ink gates, in plain JavaScript, for the measure pass.
 *
 * The measure script runs under node and cannot import the TypeScript the component uses, so the
 * judgement lives twice: once in src/languages/textInk.ts where the composition can call it, and
 * once here where the pass calls it. Two copies of a rule drift silently, and a gate that has
 * drifted is worse than no gate because it reports on a rule nobody holds. gatesAgreement.test.ts
 * runs both over one table of cases and fails if any case answers differently.
 */

export function inkOverflowViolations(input) {
  const tolerance = input.tolerance ?? 1;
  const violations = [];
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

export function glyphBoxViolations(input) {
  const tolerance = input.tolerance ?? 1;
  const needed = (input.boxWidth * input.bandHeight) / 100;
  const spare = input.boxHeight - needed;
  if (spare > tolerance) {
    return [
      `${input.name}: the box is ${input.boxHeight.toFixed(1)} px tall for ${needed.toFixed(1)} px of ink, ` +
        `reserving ${spare.toFixed(1)} px of height that encodes nothing`,
    ];
  }
  if (spare < -tolerance) {
    return [`${input.name}: the ink needs ${needed.toFixed(1)} px but the box gives ${input.boxHeight.toFixed(1)}`];
  }
  return [];
}
