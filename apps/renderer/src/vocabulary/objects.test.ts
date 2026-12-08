import { describe, expect, it } from "vitest";

import { DEMO_SCENE } from "../languages/demo-scene.generated.js";
import { SPACING_SCENE } from "../languages/spacing-scene.generated.js";
import { ARCHETYPES, PRESENTATION_STYLES, present } from "./objects.js";

describe("shared creative object vocabulary", () => {
  it("presents every archetype in all six styles", () => {
    for (const id of Object.keys(ARCHETYPES)) {
      for (const style of PRESENTATION_STYLES) {
        const presentation = present(id, style);
        expect(presentation.primitives.length, `${id} in ${style}`).toBeGreaterThan(0);
        expect(presentation.style).toBe(style);
      }
    }
  });

  it("presents the same archetype differently in each style, so no style is a copy of another", () => {
    for (const id of Object.keys(ARCHETYPES)) {
      const shapes = PRESENTATION_STYLES.map((style) => JSON.stringify(present(id, style).primitives));
      expect(new Set(shapes).size, `${id} has duplicate presentations`).toBe(PRESENTATION_STYLES.length);
    }
  });

  it("refuses an unknown archetype or a state the archetype does not have", () => {
    expect(() => present("satellite", "line")).toThrow(/unknown archetype/);
    expect(() => present("unit", "line", "measured")).toThrow(/has no measured state/);
  });

  it("draws every node of both approved content sets", () => {
    for (const scene of [DEMO_SCENE, SPACING_SCENE]) {
      for (const node of scene.nodes) {
        expect(node.object, `${node.id} names no archetype`).toBeTruthy();
        for (const style of PRESENTATION_STYLES) {
          expect(present(node.object as string, style).primitives.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it("carries data only, never executable payloads", () => {
    for (const id of Object.keys(ARCHETYPES)) {
      for (const primitive of ARCHETYPES[id]!.base) {
        expect(["circle", "rect", "line", "path", "text"]).toContain(primitive.shape);
        for (const value of Object.values(primitive)) {
          if (typeof value === "string") {
            expect(value).not.toMatch(/function|=>|javascript:|eval\(/);
          }
        }
      }
    }
  });
});
