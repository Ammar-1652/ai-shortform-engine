/** Dispatcher: one composition id, one language per render, no cross-language fallback. */

import { AbsoluteFill } from "remotion";

import { SwissMotion, type SwissMotionProps } from "./SwissMotion.js";
import { Whiteboard, type WhiteboardProps } from "./Whiteboard.js";
import { Isometric, type IsometricProps } from "./Isometric.js";
import { Keynote, type KeynoteProps } from "./Keynote.js";
import { Blueprint, type BlueprintProps } from "./Blueprint.js";
import { Pictogram, type PictogramProps } from "./Pictogram.js";
import { fontFor, MAX_EMPTY_STRIP, tokens, type LanguageId } from "./tokens.js";
import type { Scene } from "./scene.js";

export type VisualLanguageProps = {
  language: LanguageId;
  scene: Scene;
  beatFrames?: number;
  showGrid?: boolean;
  /** "reading" derives the film's duration and its caption reveals from the text (captionSchedule.ts). */
  captionSchedule?: "reading";
  /**
   * Where the language sits when it is an insert rather than the film.
   *
   * Absent, the language owns the frame, which is what the standalone films do. Present, the
   * composition is laid out at its own 1080x1920 and fitted into this box by a uniform scale, so
   * nothing is cropped and nothing is reflowed: the layout a language was measured at is the layout
   * that lands in the box, smaller. The scale is published on the wrapper so a report can state the
   * factor and the type sizes that follow from it instead of guessing.
   */
  box?: { x: number; y: number; width: number; height: number };
  /**
   * A slate mark burned into every frame of a fixture proof.
   *
   * It is drawn by the composition rather than stamped onto an encoded file, so every frame, every
   * extracted PNG and every comparison sheet carries it because it was never separable. Metadata does
   * not survive a screenshot; this does. The six production films pass no slate, so nothing they
   * produced changes.
   */
  slate?: { label: string };
};

/**
 * The slate: a signal square, quiet words, and a hairline rule around the full frame.
 *
 * The rule is not decoration. Cropping the corner text removes the border with it, so a frame that has
 * lost its label is visibly wrong on its own rather than quietly unlabelled.
 */
function Slate({ label, language }: { label: string; language: LanguageId }) {
  const t = tokens(language);
  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      <div
        data-slate-rule="frame"
        style={{ position: "absolute", inset: 0, boxSizing: "border-box", border: `2px solid ${t.ink}` }}
      />
      <div
        data-slate-mark="label"
        style={{
          position: "absolute",
          left: 72,
          bottom: 22,
          display: "flex",
          alignItems: "center",
          gap: 10,
        }}
      >
        <div style={{ width: 14, height: 14, backgroundColor: t.signal }} />
        <span
          style={{
            color: t.ink,
            fontFamily: fontFor(language, label),
            fontSize: t.type.note,
            lineHeight: 1,
            letterSpacing: "0.18em",
            textTransform: "uppercase",
          }}
        >
          {label}
        </span>
      </div>
    </div>
  );
}

const IMPLEMENTED: LanguageId[] = [
  "swiss-motion",
  "whiteboard",
  "iso-infographic",
  "dark-keynote",
  "blueprint",
  "pictogram-motion",
];

function VisualLanguageFrame({ language, scene, beatFrames, showGrid, captionSchedule }: VisualLanguageProps) {
  // The limit on the air between this language's own elements travels with the render, so the measure
  // reads the number the composition declares rather than a share of the band it guessed. Published on
  // every branch: a language whose composition does not publish it is a violation in the harness, not
  // a default.
  const air = { "data-max-empty-strip": String(MAX_EMPTY_STRIP[language]) } as const;
  // A plain div, not a prop on AbsoluteFill: Remotion validates a composition's props against its own
  // schema and drops what it does not know, so a data attribute handed to AbsoluteFill never reached the
  // DOM and the harness read no limit at all. The wrapper is the same box AbsoluteFill draws.
  const AIR_FILL = { position: "absolute", inset: 0 } as const;
  if (!IMPLEMENTED.includes(language)) {
    // Loud rather than a silent fallback: a language that is not built must not render
    // as some other language's layout.
    throw new Error(`visual language not implemented: ${language}`);
  }
  if (language === "pictogram-motion") {
    const pictogramProps: PictogramProps = { scene, beatFrames, captionSchedule };
    return (
      <div {...air} style={AIR_FILL}>
        <AbsoluteFill>
        <Pictogram {...pictogramProps} />
      </AbsoluteFill>
      </div>
    );
  }
  if (language === "blueprint") {
    const blueprintProps: BlueprintProps = { scene, stepFrames: beatFrames, captionSchedule };
    return (
      <div {...air} style={AIR_FILL}>
        <AbsoluteFill>
        <Blueprint {...blueprintProps} />
      </AbsoluteFill>
      </div>
    );
  }
  if (language === "dark-keynote") {
    const keynoteProps: KeynoteProps = { scene, beatFrames, captionSchedule };
    return (
      <div {...air} style={AIR_FILL}>
        <AbsoluteFill>
        <Keynote {...keynoteProps} />
      </AbsoluteFill>
      </div>
    );
  }
  if (language === "iso-infographic") {
    const isoProps: IsometricProps = { scene, stepFrames: beatFrames, captionSchedule };
    return (
      <div {...air} style={AIR_FILL}>
        <AbsoluteFill>
        <Isometric {...isoProps} />
      </AbsoluteFill>
      </div>
    );
  }
  if (language === "whiteboard") {
    const whiteboardProps: WhiteboardProps = { scene, stepFrames: beatFrames, captionSchedule };
    return (
      <div {...air} style={AIR_FILL}>
        <AbsoluteFill>
        <Whiteboard {...whiteboardProps} />
      </AbsoluteFill>
      </div>
    );
  }
  const props: SwissMotionProps = { scene, beatFrames, showGrid };
  return (
    <div {...air} style={AIR_FILL}>
        <AbsoluteFill>
      <SwissMotion {...props} />
    </AbsoluteFill>
      </div>
  );
}

/** The composition's own canvas. Every language lays out against this frame. */
const FRAME = { width: 1080, height: 1920 } as const;

export function VisualLanguage(props: VisualLanguageProps) {
  const content = (
    <AbsoluteFill>
      <VisualLanguageFrame {...props} />
      {props.slate ? <Slate label={props.slate.label} language={props.language} /> : null}
    </AbsoluteFill>
  );
  const box = props.box;
  if (!box) return content;
  // Uniform fit, never a crop and never a reflow: the smaller of the two ratios is the scale, and
  // what does not fill the box is centred in it. A box narrower than the frame shrinks the type by
  // the same factor, which is a readability question the caller has to answer with a box size - the
  // scale is published here so that question can be asked with a number attached.
  const scale = Math.min(box.width / FRAME.width, box.height / FRAME.height);
  return (
    <div
      data-language-box=""
      data-language-scale={scale.toFixed(4)}
      style={{
        position: "absolute",
        left: box.x,
        top: box.y,
        width: box.width,
        height: box.height,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: (box.width - FRAME.width * scale) / 2,
          top: (box.height - FRAME.height * scale) / 2,
          width: FRAME.width,
          height: FRAME.height,
          transform: `scale(${scale})`,
          transformOrigin: "top left",
        }}
      >
        {content}
      </div>
    </div>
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
