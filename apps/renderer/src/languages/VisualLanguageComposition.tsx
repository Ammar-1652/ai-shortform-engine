/** Dispatcher: one composition id, one language per render, no cross-language fallback. */

import { AbsoluteFill, Audio, staticFile } from "remotion";

import { SwissMotion, type SwissMotionProps } from "./SwissMotion.js";
import { Whiteboard, type WhiteboardProps } from "./Whiteboard.js";
import { BOARD_AIR, BoardBeats, type BoardBeat } from "./BoardBeats.js";
import { Isometric, type IsometricProps } from "./Isometric.js";
import { Keynote, type KeynoteProps } from "./Keynote.js";
import { Blueprint, type BlueprintProps, type RevealPlan } from "./Blueprint.js";
import { Pictogram, type PictogramProps } from "./Pictogram.js";
import { FixtureSwiss, type FixtureBeat } from "./FixtureSwiss.js";
import { CompactGraphic } from "./CompactGraphic.js";
import { chooseInset, insetContentFor, type Box } from "./presentation.js";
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
   * Where each part of a drawing arrives, when the direction declares it.
   *
   * Built by scripts/build_visual_language_props.py from the scene's reveal beats and the reading
   * schedule, so the film draws from the same numbers the motion check reads.
   */
  revealPlan?: RevealPlan;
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
   * How many other visual nodes the beat draws besides this graphic. Zero means this graphic is the
   * whole picture, and a compact card is then not a supporting presentation but the entire frame.
   */
  beatHostVisuals?: number;
  /**
   * A slate mark burned into every frame of a fixture proof, and nothing else.
   *
   * It is drawn by the composition rather than stamped onto an encoded file, so every frame, every
   * extracted PNG, every contact sheet and every comparison image comes off the full canvas with the
   * mark already in it, and no step in this chain crops. That is the property. It is not crop
   * resistance: a hand crop to the paper removes the label and the edge rule together, and against a
   * hand crop there is no technical defence, only the fact that the mark sits where a careless crop
   * leaves a trace.
   *
   * The provenance fields are required, not decorative. The mark means "this film was built on a
   * declared alignment of this audio", so a slate without one is refused here rather than drawn on a
   * film that cannot claim it. The six production films pass no slate at all.
   */
  /** The fixture variant's beats: intervals, display policy and frame mode, per beat. */
  beats?: FixtureBeat[];
  /**
   * The board's beats, as the direction declares them: order, kind, values, points, spans, caption.
   * Present, the whiteboard is rendered from this and not from the scene at all.
   */
  board?: BoardBeat[];
  /** The number's size in a solo frame, in px. Chosen by eye; see FixtureSwiss. */
  soloNumberSize?: number;
  /** A file in public/, the fixture's own audio. Absent means a silent film, which is what a still is. */
  audio?: string;
  /** Declared silences: a quiet holds the frame of the beat it belongs to. */
  quiets?: { beat_id: string; start_frame: number; end_frame: number }[];
  slate?: {
    label: string;
    declaredAlignmentId: string;
    audioSha256: string;
    verificationSha256: string;
  };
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
          // The ground band is the 72 px margin under the paper. The label is centred in that band
          // rather than pushed to its edge, so it sits on the grid instead of looking placed by
          // accident. Nothing is shrunk to make it fit: the type stays at the language's note size.
          bottom: (72 - t.type.note) / 2,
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
  "swiss-motion-fixture",
  "whiteboard",
  "iso-infographic",
  "dark-keynote",
  "blueprint",
  "pictogram-motion",
];

function VisualLanguageFrame({ language, scene, beatFrames, showGrid, captionSchedule, revealPlan, beats, board, soloNumberSize, audio, quiets, region }: VisualLanguageProps & { region?: { width: number; height: number } }) {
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
  if (language === "swiss-motion-fixture") {
    if (!beats || !beats.length) {
      throw new Error("swiss-motion-fixture needs the compiled beats; it draws from the direction, not the scene");
    }
    return (
      <div {...air} style={AIR_FILL}>
        {audio ? <Audio src={staticFile(audio)} /> : null}
        <AbsoluteFill>
          <FixtureSwiss scene={scene} beats={beats} quiets={quiets} soloNumberSize={soloNumberSize} />
        </AbsoluteFill>
      </div>
    );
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
    const blueprintProps: BlueprintProps = { scene, stepFrames: beatFrames, captionSchedule, revealPlan };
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
  if (language === "whiteboard" && board?.length) {
    // The direction's board: the scene is not read, no card grid is drawn, and a beat that needs
    // something the direction cannot say draws nothing rather than borrowing a word from here.
    // The air it publishes is its own: the strip every pair of its rows leaves between them, which its
    // lanes are laid out from. Inheriting the card composition's number would be the board declaring a
    // limit it never chose, which is the same defect as declaring none.
    return (
      <div {...{ "data-max-empty-strip": String(BOARD_AIR) }} style={AIR_FILL}>
        <AbsoluteFill>
          <BoardBeats beats={board} />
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
  const props: SwissMotionProps = { scene, beatFrames, showGrid, region };
  return (
    <div {...air} style={AIR_FILL}>
        <AbsoluteFill>
      <SwissMotion {...props} />
    </AbsoluteFill>
      </div>
  );
}

export function VisualLanguage(props: VisualLanguageProps) {
  if (props.slate) {
    const missing = (["declaredAlignmentId", "audioSha256", "verificationSha256"] as const).filter(
      (field) => !props.slate?.[field],
    );
    if (missing.length) {
      throw new Error(
        `a slate mark is only for a film built on a declared alignment; missing ${missing.join(", ")}`,
      );
    }
  }
  const content = (
    <AbsoluteFill>
      <VisualLanguageFrame {...props} />
      {props.slate ? <Slate label={props.slate.label} language={props.language} /> : null}
    </AbsoluteFill>
  );
  const box = props.box;
  if (!box) return content;
  // A box is not a smaller picture of the frame. It is a region this language either has a layout for
  // or does not, and the answer is decided by arithmetic before anything is drawn: the boxed
  // composition if the region holds it at design type, one claim if it holds that instead, and a
  // refusal with the numbers when it holds neither. The scale this used to apply - 0.5208 at a
  // 936x1000 box, which drew a 26 px note at 13.5 px - is gone, and with it the idea that legibility
  // is a question the caller answers after the fact.
  const decision = chooseInset(props.language, box as Box, insetContentFor(props.scene), {
    hostVisuals: props.beatHostVisuals,
  });
  return (
    <div
      data-language-box=""
      data-presentation={decision.layout}
      data-presentation-reason={decision.reason}
      data-presentation-required={`${Math.ceil(decision.required.width)}x${Math.ceil(decision.required.height)}`}
      data-presentation-escalated={decision.escalated ? "true" : undefined}
      style={{
        position: "absolute",
        left: box.x,
        top: box.y,
        width: box.width,
        height: box.height,
        overflow: "hidden",
      }}
    >
      {decision.layout === "boxed-insert" ? (
        <VisualLanguageFrame {...props} region={{ width: box.width, height: box.height }} />
      ) : (
        <CompactGraphic
          language={props.language}
          scene={props.scene}
          width={box.width}
          height={box.height}
          value={insetContentFor(props.scene).value}
        />
      )}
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
