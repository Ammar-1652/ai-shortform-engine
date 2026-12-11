import { Composition } from "remotion";

import { AdvancedHeroDraft } from "./AdvancedHeroDraft.js";
import { DEFAULT_SCENE, VisualLanguage, type VisualLanguageProps } from "../languages/VisualLanguageComposition.js";
import { assertBoardAdvances, assertSceneAdvances } from "../languages/advancePreflight.js";
import { assertIsoTimeline } from "../languages/isoTimeline.js";
import { chooseInset, insetContentFor } from "../languages/presentation.js";
import { scheduleFor } from "../languages/captionSchedule.js";
import { HeroDraft } from "./HeroDraft.js";
import type { HeroDraftInput } from "./types.js";
import { compositionFacts, parseHeroInput } from "./validation.js";

const placeholder: HeroDraftInput = {
  composition_id: "HeroDraft",
  candidate_id: "placeholder",
  hero_set_id: "placeholder",
  video_path: "/work/staging/analysis.mp4",
  audio_path: "/work/staging/asr.flac",
  media_trim_frame: 0,
  duration_in_frames: 30,
  fps_numerator: 30,
  fps_denominator: 1,
  width: 1080,
  height: 1920,
  source_width: 1920,
  source_height: 1080,
  video_fit: "contain",
  background: "neutral-dark-v1",
  alignment_quality: "forced",
  alignment_sha256: "a".repeat(64),
  edit_plan_sha256: "b".repeat(64),
  time_map_sha256: "c".repeat(64),
  review_id: "review-placeholder",
  review_digest: "d".repeat(64),
  motion_library_version: "motion-library-v1",
  profile_fingerprint: "e".repeat(64),
  captions: [
    {
      cue_id: "cue-placeholder",
      text: "Placeholder.",
      source_start_us: 0,
      source_end_us: 1_000_000,
      output_start_us: 0,
      output_end_us: 1_000_000,
      output_start_frame: 0,
      output_end_frame_exclusive: 30,
      alignment_quality: "forced",
      words: [{ text: "Placeholder.", output_start_frame: 0, output_end_frame_exclusive: 30 }],
    },
  ],
  motion_events: [],
};

const advancedPlaceholder = {
  duration_in_frames: 30,
  reframing_strategy: "contain",
  base_video_name: "analysis.mp4",
  speech_name: "asr.flac",
  typography: [{ text: "Café $12.50", interval: { output_start_us: 0, output_end_us: 1_000_000 } }],
  diagrams: [],
  broll: [],
  sfx: [],
  emphasis: [],
  asset_names: {},
};

export function HeroRoot() {
  return (
    <>
    <Composition
      id="AdvancedHeroDraft"
      component={AdvancedHeroDraft}
      durationInFrames={30}
      fps={30}
      width={1080}
      height={1920}
      defaultProps={advancedPlaceholder}
      calculateMetadata={({ props }) => ({
        durationInFrames: props.duration_in_frames,
        fps: 30,
        width: 1080,
        height: 1920,
        props,
      })}
    />
    <Composition
      id="VisualLanguage"
      component={VisualLanguage}
      durationInFrames={150}
      fps={30}
      width={1080}
      height={1920}
      defaultProps={{ language: "swiss-motion", scene: DEFAULT_SCENE, beatFrames: 24, showGrid: true } as VisualLanguageProps}
      calculateMetadata={({ props }) => {
        // The value lines are refused here, before frame 0, and not inside the drawing path: a throw
        // in a component unmounts the tree and leaves a transparent frame the renderer reports as
        // success (measured, see advancePreflight.ts). This is the one place a refusal fails a film.
        assertSceneAdvances(props.language, props.scene?.scene_id ?? props.language, props.scene);
        // The isometric chain is a timeline: every station carries a time and its place on the spine
        // derives from it. A chain of stations without times is a list in a spatial costume, so the
        // build refuses and names the nodes instead of drawing index-spaced blocks.
        assertIsoTimeline(props.language, props.scene?.scene_id ?? props.language, props.scene);
        // A BOX THAT CANNOT HOLD THE LANGUAGE MUST FAIL THE RENDER. The inset decision was made inside
        // the component, where a throw unmounts the tree and leaves a transparent frame the renderer
        // reports as success - measured again on this box: heatpump in a 936x1000 box drew nothing at
        // all, and the matrix recorded "no box drawn" because there was no error to record. Asking the
        // same question here means an unsupported box is a named refusal before frame 0.
        if (props.box) {
          chooseInset(props.language, props.box, insetContentFor(props.scene), {
            hostVisuals: props.beatHostVisuals,
          });
        }
        // The board builds its own value lines from its beats, outside the scene, so it gets the same
        // refusal here rather than a second chance to draw nothing quietly.
        if (props.board?.length) {
          assertBoardAdvances(props.language, props.scene?.scene_id ?? props.language, props.board);
        }
        return {
        // With a reading schedule the film is as long as its own script needs: the scene enters on
        // its beats, then each statement is held for exactly the time its text takes to read. The
        // fixed formula below stays for the films built before that existed.
        // The fixture variant's length is its own beats': the direction says when each beat runs, so
        // the film cannot be a formula over the scene's statements. A film that outran its beats would
        // hold the last frame through silence that was never declared, and a film padded past its last
        // word would be a film with a tail nobody asked for: 816 frames is 27.2 s is the fixture audio.
        durationInFrames: props.language === "whiteboard" && props.board?.length
          ? props.board.reduce((total, beat) => total + beat.frames, 0)
          : props.language === "swiss-motion-fixture" && props.beats?.length
          ? Math.max(...props.beats.map((beat) => beat.end_frame_exclusive))
          : props.captionSchedule === "reading"
          ? scheduleFor(
            props.language,
            props.scene.statements,
            props.scene.nodes.length,
            props.beatFrames ?? 24,
          ).durationInFrames
          : Math.max(
            150,
            (props.beatFrames ?? 24) * Math.max(1, props.scene.nodes.length + props.scene.statements.length) + 30,
          ),
        fps: 30,
        width: 1080,
        height: 1920,
        props,
        };
      }}
    />
    <Composition
      id="HeroDraft"
      component={HeroDraft}
      durationInFrames={placeholder.duration_in_frames}
      fps={30}
      width={1080}
      height={1920}
      defaultProps={placeholder}
      calculateMetadata={({ props }) => {
        const facts = compositionFacts(props);
        return {
          durationInFrames: facts.durationInFrames,
          fps: facts.fps,
          width: facts.width,
          height: facts.height,
          props: parseHeroInput(props),
        };
      }}
    />
    </>
  );
}
