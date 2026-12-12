import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ARCHETYPES, PRESENTATION_STYLES, present } from "./objects.js";
import { Primitives } from "./Primitives.js";

function draw(props: Record<string, unknown>): string {
  return renderToStaticMarkup(createElement(Primitives, props as never));
}

describe("vocabulary primitives render as SVG", () => {
  it("draws every archetype in every style without throwing", () => {
    for (const id of Object.keys(ARCHETYPES)) {
      for (const style of PRESENTATION_STYLES) {
        const markup = draw({
          primitives: present(id, style).primitives,
          left: 0,
          top: 0,
          size: 320,
          ink: "#000",
          label: "label",
          note: "note",
          value: "1",
        });
        expect(markup).toContain("<svg");
        expect(markup.match(/<(rect|circle|line|path)/g)?.length ?? 0).toBeGreaterThan(0);
      }
    }
  });

  it("renders a label slot only when a label is supplied", () => {
    const withLabel = draw({ primitives: present("plate", "line").primitives, left: 0, top: 0, size: 200, ink: "#000", label: "أربعة أقمار" });
    const withoutLabel = draw({ primitives: present("plate", "line").primitives, left: 0, top: 0, size: 200, ink: "#000" });
    expect(withLabel).toContain("أربعة أقمار");
    expect(withoutLabel).not.toContain("<text");
  });
});
