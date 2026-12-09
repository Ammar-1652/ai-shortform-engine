/**
 * The compact semantic graphic: one claim, in a box, at a size a phone can read.
 *
 * It draws one value and its label, and nothing else. Not the value and its comparison, not two
 * values, not a value with context: those are claims about which of them matters, and an inset too
 * small to carry the language's composition is not the place to make that choice. The label names
 * what the number is; the number is the claim.
 *
 * Everything here is in frame px at the box's own size. There is no scale factor, so the type is the
 * language's own body or headline size, and `compactValueSize` in presentation.ts has already
 * established that the largest of those which fits the box clears MIN_READABLE_PX. If it did not, the
 * placement was refused before this component was reached.
 */

import { AbsoluteFill } from "remotion";

import { ValueLine } from "./ValueLine.js";
import { compactLabel, compactNumber, insetMargin, compactValueSize, MIN_READABLE_PX } from "./presentation.js";
import { fontFor, tokens, type LanguageId } from "./tokens.js";
import type { Scene, SceneQuantity } from "./scene.js";

export type CompactGraphicProps = {
  language: LanguageId;
  scene: Scene;
  width: number;
  height: number;
  /** The one claim. Absent means there is nothing this presentation can honestly carry. */
  value?: { quantity: SceneQuantity; label: string };
};

export function CompactGraphic({ language, scene, width, height, value }: CompactGraphicProps) {
  const t = tokens(language);
  const margin = insetMargin({ x: 0, y: 0, width, height });
  const claim = value ?? compactClaimFrom(scene);
  if (!claim) {
    throw new Error("a compact graphic carries exactly one claim, and this scene has none to carry");
  }
  const number = compactNumber(claim.quantity);
  const label = compactLabel(claim.label, claim.quantity);
  const size = compactValueSize(language, { x: 0, y: 0, width, height }, number, label ?? "");
  if (size === null) {
    // Unreachable through chooseInset, which refuses first. Kept as a hard stop because a component
    // that quietly drew at 26 px when asked for 44 would be the defect this whole module removes.
    throw new Error(
      `compact graphic cannot hold ${number} and its label at ${MIN_READABLE_PX} px or above in ${width}x${height}`,
    );
  }
  const rtl = /[\u0600-\u06FF]/.test(claim.label);
  return (
    <AbsoluteFill style={{ backgroundColor: t.surfaces[1] }}>
      <div
        data-compact-claim={claim.quantity.metric}
        style={{
          position: "absolute",
          left: margin,
          top: margin,
          width: width - 2 * margin,
          height: height - 2 * margin,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 12,
        }}
      >
        <ValueLine
          language={language}
          quantity={singleValue(claim.quantity)}
          size={size}
          unitSize={t.type.body}
          align={rtl ? "right" : "left"}
          rtl={rtl}
        />
        {label ? (
        <div
          data-compact-label={label}
          style={{
            fontFamily: fontFor(language, claim.label),
            fontSize: t.type.body,
            lineHeight: 1.3,
            color: t.ink,
            direction: rtl ? "rtl" : "ltr",
            textAlign: rtl ? "right" : "left",
          }}
        >
          {label}
        </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
}

/**
 * The quantity reduced to the one claim this presentation states.
 *
 * The comparison, its two sides and any range are removed, not hidden: a value line that kept them
 * would draw two rows and their labels into a box measured for one row and one label, which is how
 * the first render of this component overflowed a 420x300 box and clipped its own labels.
 */
function singleValue(quantity: SceneQuantity): SceneQuantity {
  return { ...quantity, value_second: undefined, value_max: undefined, comparison_ar: undefined };
}

function compactClaimFrom(scene: Scene): { quantity: SceneQuantity; label: string } | undefined {
  const node = scene.headline_quantity
    ? scene.nodes.find((entry) => entry.id === scene.headline_quantity)
    : undefined;
  if (!node?.quantity) return undefined;
  return { quantity: node.quantity, label: node.label || node.quantity.metric };
}
