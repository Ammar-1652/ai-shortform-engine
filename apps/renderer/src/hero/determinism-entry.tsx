import { Composition, registerRoot, useVideoConfig } from "remotion";

import { CreativeMotionGraphic } from "./CreativeMotion.js";
import type { MotionGraphic } from "./MotionGraphic.js";

type DiagnosticInput = {
  duration_in_frames: number;
  motion_graphics?: Array<Record<string, unknown>>;
  asset_names?: Record<string, string>;
};

function DiagnosticComposition(input: DiagnosticInput) {
  const { width, height } = useVideoConfig();
  const graphic = input.motion_graphics?.[0];
  if (!graphic) throw new Error("determinism diagnostic requires one motion graphic");
  const assetId = typeof graphic.asset_id === "string" ? graphic.asset_id : undefined;
  const assetName = assetId ? input.asset_names?.[assetId] : undefined;
  return (
    <div style={{ width, height, position: "relative", overflow: "hidden", background: "#101722" }}>
      <CreativeMotionGraphic graphic={graphic as MotionGraphic} assetName={assetName} fontFamily="'DejaVu Sans', sans-serif" accent="#64d8ff" />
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
