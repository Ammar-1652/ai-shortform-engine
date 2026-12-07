/**
 * Event-local card window evidence (V3.0 section 3).
 *
 * Renders the sticky-grid diagnostic at frames inside and outside each card's
 * declared local window and writes the stills so the pixels can be measured.
 * A card outside its window must be absent from the frame, not merely faded.
 */
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";

const repo = "/home/sandbox/projects/clipforge";
const outDir = process.env.STICKY_OUT ?? "/tmp/sticky-frames";
const graphic = {
  template: "sticky_grid",
  interval: { output_start_us: 1000000, output_end_us: 2000000 },
  display_text: "",
  x: 80,
  y: 620,
  width: 920,
  height: 420,
  language: "en-US",
  parameters: { parameter_set: "sticky_grid", grid_count: 2, grid_gap_px: 24, grid_axis: "x" },
  asset_cards: [
    { card_id: "card-a", asset_id: "asset-a", source_evidence_ids: ["ev-a"], semantic_role: "opening", local_start_frame: 0, local_end_frame_exclusive: 6 },
    { card_id: "card-b", asset_id: "asset-b", source_evidence_ids: ["ev-b"], semantic_role: "comparison", local_start_frame: 8 },
  ],
};
const input = {
  duration_in_frames: 90,
  motion_graphics: [graphic],
  asset_names: { "asset-a": "card-a.png", "asset-b": "card-b.png" },
};
const serveUrl = await bundle({
  entryPoint: path.join(repo, "apps/renderer/src/hero/determinism-entry.tsx"),
  publicDir: "/tmp/2d-staging",
  symlinkPublicDir: true,
  enableCaching: false,
  webpackOverride: (c) => {
    c.resolve = c.resolve ?? {};
    c.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return c;
  },
});
const composition = await selectComposition({
  serveUrl,
  id: "CreativeMotionDiagnostic",
  inputProps: input,
  browserExecutable: "/usr/bin/google-chrome",
  chromiumOptions: { gl: "swangle" },
  timeoutInMilliseconds: 90000,
});
for (const frame of [32, 34, 39, 44]) {
  const output = `${outDir}/frame-${frame}.png`;
  await renderStill({
    composition,
    serveUrl,
    output,
    frame,
    inputProps: input,
    browserExecutable: "/usr/bin/google-chrome",
    chromiumOptions: { gl: "swangle" },
    timeoutInMilliseconds: 90000,
  });
  console.log("wrote", output);
}
