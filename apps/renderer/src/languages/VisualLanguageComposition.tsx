/** Dispatcher: one composition id, one language per render, no cross-language fallback. */

import { AbsoluteFill } from "remotion";

import { SwissMotion, type SwissMotionProps } from "./SwissMotion.js";
import { Whiteboard, type WhiteboardProps } from "./Whiteboard.js";
import { Isometric, type IsometricProps } from "./Isometric.js";
import { Keynote, type KeynoteProps } from "./Keynote.js";
import { Blueprint, type BlueprintProps } from "./Blueprint.js";
import { Pictogram, type PictogramProps } from "./Pictogram.js";
import type { LanguageId } from "./tokens.js";
import type { Scene } from "./scene.js";

export type VisualLanguageProps = {
  language: LanguageId;
  scene: Scene;
  beatFrames?: number;
  showGrid?: boolean;
  /** "reading" derives the film's duration and its caption reveals from the text (captionSchedule.ts). */
  captionSchedule?: "reading";
};

const IMPLEMENTED: LanguageId[] = [
  "swiss-motion",
  "whiteboard",
  "iso-infographic",
  "dark-keynote",
  "blueprint",
  "pictogram-motion",
];

export function VisualLanguage({ language, scene, beatFrames, showGrid, captionSchedule }: VisualLanguageProps) {
  if (!IMPLEMENTED.includes(language)) {
    // Loud rather than a silent fallback: a language that is not built must not render
    // as some other language's layout.
    throw new Error(`visual language not implemented: ${language}`);
  }
  if (language === "pictogram-motion") {
    const pictogramProps: PictogramProps = { scene, beatFrames, captionSchedule };
    return (
      <AbsoluteFill>
        <Pictogram {...pictogramProps} />
      </AbsoluteFill>
    );
  }
  if (language === "blueprint") {
    const blueprintProps: BlueprintProps = { scene, stepFrames: beatFrames, captionSchedule };
    return (
      <AbsoluteFill>
        <Blueprint {...blueprintProps} />
      </AbsoluteFill>
    );
  }
  if (language === "dark-keynote") {
    const keynoteProps: KeynoteProps = { scene, beatFrames, captionSchedule };
    return (
      <AbsoluteFill>
        <Keynote {...keynoteProps} />
      </AbsoluteFill>
    );
  }
  if (language === "iso-infographic") {
    const isoProps: IsometricProps = { scene, stepFrames: beatFrames, captionSchedule };
    return (
      <AbsoluteFill>
        <Isometric {...isoProps} />
      </AbsoluteFill>
    );
  }
  if (language === "whiteboard") {
    const whiteboardProps: WhiteboardProps = { scene, stepFrames: beatFrames, captionSchedule };
    return (
      <AbsoluteFill>
        <Whiteboard {...whiteboardProps} />
      </AbsoluteFill>
    );
  }
  const props: SwissMotionProps = { scene, beatFrames, showGrid };
  return (
    <AbsoluteFill>
      <SwissMotion {...props} />
    </AbsoluteFill>
  );
}

export const DEFAULT_SCENE: Scene = {
  title: "Five rules for a poster",
  subtitle: "Swiss motion",
  nodes: [],
  edges: [],
  statements: [
    "One grid. Every element sits on it.",
    "One typeface. Flush left, ragged right.",
    "One signal colour, on one element only.",
    "Movement lands on the beat, never between.",
    "خمس قواعد، وواحدة فقط تُكسر",
  ],
};
