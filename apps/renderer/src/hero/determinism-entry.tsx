import { Composition, registerRoot, useVideoConfig } from "remotion";

import { CreativeMotionGraphic } from "./CreativeMotion.js";
import type { MotionGraphic } from "./MotionGraphic.js";

type DiagnosticInput = {
  duration_in_frames: number;
  motion_graphics?: Array<Record<string, unknown>>;
  asset_names?: Record<string, string>;
  /** Font family the diagnostic paints with; defaults to the Latin stack. */
  font_family?: string;
  /**
   * Diagnostic-only: a second graphic is mounted alongside the first, with a different
   * text and box, to check that neither instance reads the other's measurement.
   */
};

function DiagnosticComposition(input: DiagnosticInput) {
  const { width, height } = useVideoConfig();
  const graphic = input.motion_graphics?.[0];
  if (!graphic) throw new Error("determinism diagnostic requires one motion graphic");
  const assetId = typeof graphic.asset_id === "string" ? graphic.asset_id : undefined;
  const assetName = assetId ? input.asset_names?.[assetId] : undefined;
  // A second instance exists only in the isolation pass. It carries a longer line and a different
  // box, so if either instance took the other's measurement the picture would change. It travels
  // as a second entry in the authorized prop, which is a shape the composition schema carries.
  const pair = input.motion_graphics?.[1] ?? null;
  return (
    <div style={{ width, height, position: "relative", overflow: "hidden", background: "#101722" }}>
      {/* The diagnostic reads the geometry and visibility this root actually
          paints per requested frame; a component's declared rectangle is not
          evidence of what it rendered. */}
      <div data-creative-diagnostic="root" style={{ position: "absolute", inset: 0 }}>
        <div data-creative-diagnostic-instance="a" style={{ position: "absolute", inset: 0 }}>
          <CreativeMotionGraphic graphic={graphic as MotionGraphic} assetName={assetName} assetNames={input.asset_names} fontFamily={input.font_family ?? "'DejaVu Sans', sans-serif"} accent="#64d8ff" />
        </div>
        {pair ? (
          <div data-creative-diagnostic-instance="b" style={{ position: "absolute", inset: 0 }}>
            <CreativeMotionGraphic graphic={pair as unknown as MotionGraphic} assetName={assetName} assetNames={input.asset_names} fontFamily={input.font_family ?? "'DejaVu Sans', sans-serif"} accent="#f6c875" />
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function Root() {
  return (
    <Composition
      id="CreativeMotionDiagnostic"
      component={DiagnosticComposition}
      width={1080}
      height={1920}
      fps={30}
      durationInFrames={90}
      defaultProps={{ duration_in_frames: 90, motion_graphics: [] }}
      calculateMetadata={({ props }) => ({ durationInFrames: props.duration_in_frames })}
    />
  );
}

registerRoot(Root);
