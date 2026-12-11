import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { advanceGaps, assertSceneAdvances, declaredSizes } from "./advancePreflight.js";
import type { Scene } from "./scene.js";
import { tokens } from "./tokens.js";

const here = dirname(fileURLToPath(import.meta.url));

const LANGUAGES = ["swiss-motion", "whiteboard", "iso-infographic", "dark-keynote", "blueprint", "pictogram-motion"] as const;

function published(): { scene: Scene; sceneId: string } {
  const artifact = JSON.parse(readFileSync(resolve(here, "gps-blueprint-scene.generated.json"), "utf8")) as {
    scene: Scene & { scene_id: string };
  };
  return { scene: artifact.scene, sceneId: artifact.scene.scene_id };
}

/** The published scene with the 38-microsecond plate's numeral changed.
 *
 *  This is what a non-integer quantity does: the numeral the value line draws stops being one the
 *  table has measured. 2.5 is the numeral from the measured trap (a transparent 48138-byte frame
 *  that the renderer reported as success); 11.4 is a non-integer the table does carry, and it is here
 *  so the check cannot pass by refusing every non-integer value. */
function withNumeral(value: number): Scene {
  const { scene } = published();
  const clone = structuredClone(scene);
  const plate = clone.nodes.find((node) => node.quantity?.value === 38);
  if (!plate?.quantity) throw new Error("the published scene has no 38-microsecond plate to change");
  plate.quantity.value = value;
  return clone;
}

describe("a value line the advance table has not measured is refused before frame 0", () => {
  it("names the numeral, the metric and the scene", () => {
    const { sceneId } = published();
    let message = "";
    try {
      assertSceneAdvances("blueprint", sceneId, withNumeral(2.5));
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain(`scene ${JSON.stringify(sceneId)}`);
    expect(message).toContain('numeral "2.5"');
    expect(message).toContain("clock rate offset");
    expect(message).toContain("measure-unit-advance.mjs");
  });

  it("refuses it in every language, not only the one the trap was measured in", () => {
    const { sceneId } = published();
    for (const language of LANGUAGES) {
      expect(() => assertSceneAdvances(language, sceneId, withNumeral(2.5))).toThrow(/numeral "2\.5"/);
    }
  });

  // The plant on the other side: a check that refused every value would pass the two tests above and
  // stop every film in the repo. The published scene, an integer that draws the same numeral, and a
  // non-integer the table carries all have to pass.
  it("passes the published scene, an integer that draws a measured numeral, and a measured non-integer", () => {
    const { scene, sceneId } = published();
    expect(advanceGaps("blueprint", scene)).toEqual([]);
    expect(() => assertSceneAdvances("blueprint", sceneId, withNumeral(38))).not.toThrow();
    expect(() => assertSceneAdvances("blueprint", sceneId, withNumeral(11.4))).not.toThrow();
  });

  it("checks the whole declared scale, which is the table's own invariant", () => {
    const scale = tokens("blueprint").type;
    expect(new Set(declaredSizes("blueprint"))).toEqual(new Set([scale.display, scale.headline, scale.body, scale.note]));
    const gaps = advanceGaps("blueprint", withNumeral(2.5));
    expect(new Set(gaps.map((gap) => gap.size))).toEqual(new Set(declaredSizes("blueprint")));
  });
});
