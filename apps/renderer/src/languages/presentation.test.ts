import { describe, expect, it } from "vitest";

import {
  BOXED_INSERT_LAYOUTS,
  MIN_READABLE_PX,
  PresentationRefusal,
  boxedLayout,
  boxedRequirement,
  chooseInset,
  compactRequirement,
  compactValueSize,
  insetContentFor,
  presentationConflict,
  valueLabelHierarchy,
  VALUE_TO_LABEL_BODY_MIN_RATIO,
  type InsetContent,
} from "./presentation.js";
import { DEMO_SCENE } from "./demo-scene.generated.js";
import { SPACING_SCENE } from "./spacing-scene.generated.js";

const content: InsetContent = {
  title: "لماذا يتفوق التكرار المتباعد على الحشو",
  statements: ["سنة 1885 قاس إبنجهاوس النسيان: بعد ساعة يبقى نصف الجهد، وبعد شهر نحو الخمس."],
  value: { quantity: { metric: "recall", unit: "percent", value: 47.3, value_second: 36.7, scope: "study", comparison: "spaced versus massed" }, label: "التذكر" },
};

const box = (width: number, height: number) => ({ x: 72, y: 460, width, height });

describe("the presentation contract", () => {
  it("refuses a box on a full_frame graphic, and an inset with no box", () => {
    expect(presentationConflict(undefined, box(420, 300))).toMatch(/declares no presentation/);
    expect(presentationConflict("full_frame", box(420, 300))).toMatch(/a full_frame graphic declares a box/);
    expect(presentationConflict("inset", undefined)).toMatch(/declares no box/);
    expect(presentationConflict("inset", box(420, 300))).toBeNull();
    expect(presentationConflict("full_frame", undefined)).toBeNull();
  });

  it("lays a large box out as the language's composition, at design type", () => {
    const decision = chooseInset("swiss-motion", box(936, 1500), content);
    expect(decision.layout).toBe("boxed-insert");
    // Nothing is scaled: the requirement is expressed in the box's own pixels and the layout's own
    // type sizes, and the same numbers are what the composition draws with.
    const layout = boxedLayout("swiss-motion", box(936, 1500), content);
    expect(boxedRequirement("swiss-motion", box(936, 1500), content).height).toBeCloseTo(
      layout.contentBottom + layout.margin,
      6,
    );
    expect(layout.rows).toHaveLength(content.statements.length);
  });

  it("drops to one claim when the box cannot hold the composition", () => {
    const decision = chooseInset("swiss-motion", box(420, 300), content);
    expect(decision.layout).toBe("compact-graphic");
    expect(decision.reason).toMatch(/too small for the composition/);
  });

  it("refuses a box under the minimum an inset may declare, before any content question", () => {
    const speck = box(220, 180);
    expect(() => chooseInset("swiss-motion", speck, content)).toThrow(/under the minimum an inset may declare/);
  });

  it("refuses the placement, with the numbers, when neither layout fits", () => {
    const tiny = box(320, 240);
    const long = {
      ...content,
      value: { quantity: { ...content.value!.quantity, value: 1234567 }, label: "التكرار المتباعد على الحشو في تحليل تلوي" },
    };
    expect(() => chooseInset("swiss-motion", tiny, long)).toThrow(PresentationRefusal);
    try {
      chooseInset("swiss-motion", tiny, long);
    } catch (error) {
      const refusal = error as PresentationRefusal;
      expect(refusal.message).toMatch(/presentation refused: compact-graphic needs \d+x\d+ px/);
      expect(refusal.box).toEqual(tiny);
      expect(Math.max(refusal.required.width / tiny.width, refusal.required.height / tiny.height)).toBeGreaterThan(1);
    }
  });

  it("never returns a compact type size under the floor", () => {
    const sizes = [box(320, 240), box(420, 300), box(936, 1500), box(400, 320)].map((region) =>
      compactValueSize("swiss-motion", region, "47.3", "التذكر"),
    );
    for (const size of sizes) {
      if (size === null) continue;
      expect(size).toBeGreaterThanOrEqual(MIN_READABLE_PX);
    }
  });

  it("measures the compact requirement with the size it will draw at", () => {
    const region = box(420, 300);
    const requirement = compactRequirement("swiss-motion", region, "47.3", "التذكر");
    const size = compactValueSize("swiss-motion", region, "47.3", "التذكر");
    expect(size).not.toBeNull();
    expect(requirement.detail).toContain(`at ${size} px`);
    expect(requirement.height).toBeLessThanOrEqual(region.height);
  });

  it("only claims a boxed layout for the languages that have one", () => {
    // A language absent from this map is not broken: it falls to the one-claim graphic, and the
    // decision says so instead of pretending the composition fits.
    expect(BOXED_INSERT_LAYOUTS["swiss-motion"]).toBe(true);
    const decision = chooseInset("whiteboard", box(936, 1500), content);
    expect(decision.layout).toBe("compact-graphic");
    expect(decision.reason).toMatch(/no boxed-insert layout/);
  });

  it("reads the claim it will compact to out of the scene it was given", () => {
    const spacing = insetContentFor(SPACING_SCENE);
    expect(spacing.value?.quantity.value).toBe(47.3);
    const demo = insetContentFor(DEMO_SCENE);
    expect(demo.value?.quantity.metric).toContain("clock offset");
    // A scene with no headline claim cannot be compacted, so a box too small for it is refused
    // rather than drawn with an invented claim.
    const noClaim = insetContentFor({
      scene_id: "no-claim",
      title: "بلا رقم",
      subtitle: "",
      sources: [],
      nodes: [],
      edges: [],
      statements: ["جملة بلا رقم."],
    });
    expect(noClaim.value).toBeUndefined();
    expect(() => chooseInset("swiss-motion", box(320, 240), noClaim)).toThrow(/no headline claim/);
  });
});

describe("the value block's hierarchy is a property, not an ink-band ratio", () => {
  it("passes where the value is 96 and its label 40, which is the frame that was judged", () => {
    const h = valueLabelHierarchy(96, 40);
    expect(h.ratio).toBeGreaterThanOrEqual(VALUE_TO_LABEL_BODY_MIN_RATIO);
    // 0.68 x 96 = 65.28 px of digit against 0.5 x 40 = 20 px of letter body, and the frame measures
    // 65 px and 20 px, so the metric and the pixels agree rather than the metric standing in for them.
    expect(Math.round(h.digitHeight)).toBe(65);
    expect(h.letterBody).toBe(20);
  });

  it("fails when the value is no taller than its label, so the check is not a tautology", () => {
    expect(valueLabelHierarchy(40, 40).ok).toBe(false);
    expect(valueLabelHierarchy(96, 40).ok).toBe(true);
  });
});

describe("compact is a supporting presentation, and a beat that draws nothing else escalates", () => {
  const content = { title: "spacing", statements: ["one"], value: { quantity: { value: 47.3 } as never, label: "recall" } };

  it("escalates to the composition when the beat draws no other visual node", () => {
    const decision = chooseInset("swiss-motion", { x: 0, y: 0, width: 936, height: 1500 }, content, { hostVisuals: 0 });
    expect(decision.layout).toBe("boxed-insert");
    expect(decision.escalated).toBe(true);
    expect(decision.reason).toContain("escalated");
  });

  it("refuses when the beat draws nothing else and the box cannot hold the composition", () => {
    expect(() =>
      chooseInset("swiss-motion", { x: 0, y: 0, width: 320, height: 240 }, content, { hostVisuals: 0 }),
    ).toThrow(/card on an empty frame/);
  });

  it("still chooses compact when the beat draws something for it to support", () => {
    const decision = chooseInset("swiss-motion", { x: 0, y: 0, width: 420, height: 300 }, content, { hostVisuals: 1 });
    expect(decision.layout).toBe("compact-graphic");
    expect(decision.escalated).toBeUndefined();
  });

  it("does not invent a host count when the caller does not say", () => {
    const decision = chooseInset("swiss-motion", { x: 0, y: 0, width: 420, height: 300 }, content);
    expect(decision.layout).toBe("compact-graphic");
  });
});
