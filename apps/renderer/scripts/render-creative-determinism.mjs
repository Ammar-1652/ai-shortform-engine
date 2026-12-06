/**
 * Render selected global frames in caller-specified orders through Remotion.
 *
 * This is a diagnostic-only harness. It validates the existing service
 * authorization receipt, writes PNGs below the supplied diagnostic directory,
 * and never writes the authorized delivery output.
 */

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { renderFrames, selectComposition } from "@remotion/renderer";
import { stageCaptionFonts } from "./caption-fonts.mjs";
import { validateRenderAuthorization } from "./render-authorization.mjs";

const batchPath = path.resolve(process.argv[2] ?? "");
const browserExecutable = process.argv[3];
const isolationDir = process.argv[4];
const outputRoot = path.resolve(process.env.CLIPFORGE_DETERMINISM_OUTPUT_DIR ?? "");
if (!batchPath || !browserExecutable || !isolationDir || !outputRoot) {
  throw new Error("usage: render-creative-determinism.mjs BATCH_JSON BROWSER ISOLATION_DIR");
}
if (process.env.CLIPFORGE_RENDER_AUTHORITY !== "advanced_service") {
  throw new Error("determinism diagnostics require the authorized Advanced Hero service boundary");
}

const batch = JSON.parse(readFileSync(batchPath, "utf8"));
if (!batch || !Array.isArray(batch.items) || batch.items.length !== 1) {
  throw new Error("determinism diagnostics require one authorized batch item");
}
validateRenderAuthorization(batchPath, batch);
const item = batch.items[0];
const input = item.input;
const here = path.dirname(fileURLToPath(import.meta.url));
// This diagnostic composition deliberately renders only the authorized motion
// event over a solid background. The batch is still validated first, so this
// cannot become a production or delivery path; isolating the event avoids a
// source-video decoder masking a component's own frame determinism.
const entryPoint = path.resolve(here, "../src/hero/determinism-entry.tsx");
const stagingDir = path.join(path.dirname(batchPath), "staging");
if (input.renderer_recipe_version === "advanced-hero-renderer-directed-v4") {
  stageCaptionFonts(stagingDir, input.motion_style?.font_sha256);
}
const chromiumOptions = { gl: "swangle" };
const orders = JSON.parse(process.env.CLIPFORGE_DETERMINISM_ORDERS ?? "[]");
if (!Array.isArray(orders) || orders.length < 2 || !orders.every((order) => Array.isArray(order))) {
  throw new Error("determinism diagnostics require at least two frame orders");
}
for (const order of orders) {
  if (!order.every((frame) => Number.isSafeInteger(frame) && frame >= 0 && frame < input.duration_in_frames)) {
    throw new Error("determinism diagnostic frame order is outside the composition");
  }
}

mkdirSync(outputRoot, { recursive: true });
const serveUrl = await bundle({
  entryPoint,
  publicDir: stagingDir,
  symlinkPublicDir: true,
  enableCaching: false,
  webpackOverride: (config) => {
    config.resolve = config.resolve ?? {};
    config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return config;
  },
});
const composition = await selectComposition({
  serveUrl,
  id: "CreativeMotionDiagnostic",
  inputProps: input,
  browserExecutable,
  chromiumOptions,
  timeoutInMilliseconds: 90_000,
});
if (composition.durationInFrames !== input.duration_in_frames) {
  throw new Error("determinism composition duration does not match the authorized input");
}

const reports = [];
for (const order of orders) {
  const frameHashes = {};
  await renderFrames({
    serveUrl,
    composition,
    inputProps: input,
    browserExecutable,
    chromiumOptions,
    timeoutInMilliseconds: 90_000,
    frames: order,
    outputDir: null,
    imageFormat: "png",
    concurrency: 1,
    onFrameBuffer: (buffer, frame) => {
      frameHashes[String(frame)] = createHash("sha256").update(buffer).digest("hex");
    },
  });
  reports.push({ order, frameHashes });
}
const reference = reports[0].frameHashes;
const equivalent = reports.every((report) =>
  Object.keys(reference).every((frame) => report.frameHashes[frame] === reference[frame]),
);
const report = {
  schema_version: "1.0.0",
  composition_id: "CreativeMotionDiagnostic",
  candidate_id: input.candidate_id,
  duration_in_frames: input.duration_in_frames,
  orders,
  reports,
  equivalent,
  authorized_batch_sha256: createHash("sha256").update(readFileSync(batchPath)).digest("hex"),
};
writeFileSync(path.join(outputRoot, "determinism-report.json"), JSON.stringify(report, null, 2));
if (!equivalent) throw new Error("decoded frames differ across render orders");
