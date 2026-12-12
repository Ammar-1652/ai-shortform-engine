/**
 * Resolve which visual language a graphic asks for and which scene it renders.
 *
 * Round 39's dispatch passed DEMO_SCENE unconditionally, so an Advanced Hero direction could select
 * a language and still show the GPS demo content. The graphic now carries the validated scene; the
 * demo scene survives only as a clearly named diagnostic default, and `scene_source` says which one
 * was used so a caller can refuse the diagnostic case where it matters.
 */

import { DEMO_SCENE } from "../languages/demo-scene.generated.js";
import type { Scene } from "../languages/scene.js";
import type { LanguageId } from "../languages/tokens.js";

export type VisualLanguageGraphicLike = {
  template?: string;
  scene?: Scene;
  parameters?: {
    visual_language?: LanguageId;
    beat_frames?: number;
  };
};

export type ResolvedVisualLanguage = {
  language: LanguageId;
  scene: Scene;
  beatFrames: number;
  scene_source: "graphic" | "diagnostic-demo";
};

export function resolveVisualLanguageGraphic(graphic: VisualLanguageGraphicLike): ResolvedVisualLanguage {
  return {
    language: graphic.parameters?.visual_language ?? "swiss-motion",
    scene: graphic.scene ?? DEMO_SCENE,
    beatFrames: graphic.parameters?.beat_frames ?? 24,
    scene_source: graphic.scene ? "graphic" : "diagnostic-demo",
  };
}
