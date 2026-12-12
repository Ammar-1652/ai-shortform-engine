import { describe, expect, it } from "vitest";

import { DEMO_SCENE } from "../languages/demo-scene.generated.js";
import type { Scene } from "../languages/scene.js";
import { resolveVisualLanguageGraphic } from "./visualLanguageDispatch.js";

const scene: Scene = {
  title: "موضوع مختلف",
  nodes: [{ id: "a", label: "عقدة", role: "object" }],
  edges: [],
  statements: ["جملة من مشهد آخر."],
};

describe("visual language dispatch", () => {
  it("renders the scene the graphic carries", () => {
    const resolved = resolveVisualLanguageGraphic({
      template: "visual_language",
      scene,
      parameters: { visual_language: "blueprint", beat_frames: 19 },
    });
    expect(resolved.scene).toBe(scene);
    expect(resolved.scene_source).toBe("graphic");
    expect(resolved.language).toBe("blueprint");
    expect(resolved.beatFrames).toBe(19);
  });

  it("marks the demo scene as diagnostic rather than passing it off as content", () => {
    const resolved = resolveVisualLanguageGraphic({ template: "visual_language" });
    expect(resolved.scene).toBe(DEMO_SCENE);
    expect(resolved.scene_source).toBe("diagnostic-demo");
    expect(resolved.language).toBe("swiss-motion");
  });
});
