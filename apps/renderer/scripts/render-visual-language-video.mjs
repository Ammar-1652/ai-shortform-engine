/**
 * Render one visual language to MP4.
 *
 * usage: node render-visual-language-video.mjs PROPS_JSON OUT_DIR BROWSER_EXECUTABLE [AUTHORIZATION_JSON]
 *
 * With an authorization file the render is a production render: the props must hash to the value the
 * authorization names, the composition must be the frame count it expects, and the renderer writes an
 * execution record quoting the authorization's render token and the sha256 of the bytes it produced.
 * Without one it is the standalone diagnostic path: it renders and reports, and proves nothing about
 * lineage.
 */

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [propsPath, outDir, browserExecutable, authorizationPath] = process.argv.slice(2);
if (!propsPath || !outDir || !browserExecutable) {
  throw new Error("usage: node render-visual-language-video.mjs PROPS_JSON OUT_DIR BROWSER_EXECUTABLE");
}

const here = path.dirname(fileURLToPath(import.meta.url));
const entryPoint = path.resolve(here, "../src/hero/index.tsx");
const propsBytes = readFileSync(propsPath);
const propsSha256 = createHash("sha256").update(propsBytes).digest("hex");
const inputProps = JSON.parse(propsBytes.toString("utf8"));

let authorization = null;
if (authorizationPath) {
  authorization = JSON.parse(readFileSync(authorizationPath, "utf8"));
  if (authorization.props_sha256 !== propsSha256) {
    throw new Error(
      `props hash ${propsSha256.slice(0, 12)} is not the hash the authorization names (${String(authorization.props_sha256).slice(0, 12)})`,
    );
  }
}

const [{ bundle }, { renderMedia, selectComposition }] = await Promise.all([
  import("@remotion/bundler"),
  import("@remotion/renderer"),
]);

mkdirSync(outDir, { recursive: true });
const startedAt = new Date();
const started = Date.now();
const serveUrl = await bundle({
  entryPoint,
  onProgress: () => {},
  webpackOverride: (config) => {
    config.resolve = config.resolve ?? {};
    config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return config;
  },
  enableCaching: false,
});
const composition = await selectComposition({ serveUrl, id: "VisualLanguage", inputProps, browserExecutable });
if (authorization && composition.durationInFrames !== authorization.expected_frames) {
  throw new Error(
    `composition renders ${composition.durationInFrames} frames, the authorization expects ${authorization.expected_frames}`,
  );
}
const output = path.join(outDir, `${inputProps.language}.mp4`);
await renderMedia({
  composition,
  serveUrl,
  codec: "h264",
  outputLocation: output,
  inputProps,
  browserExecutable,
  overwrite: true,
  muted: true,
});
const report = {
  language: inputProps.language,
  output,
  durationInFrames: composition.durationInFrames,
  fps: composition.fps,
  width: composition.width,
  height: composition.height,
  seconds: (Date.now() - started) / 1000,
};
writeFileSync(path.join(outDir, `${inputProps.language}.render.json`), JSON.stringify(report, null, 2));

if (authorization) {
  const outputSha256 = createHash("sha256").update(readFileSync(output)).digest("hex");
  const execution = {
    authorization_id: authorization.authorization_id,
    render_token: authorization.render_token,
    props_sha256: propsSha256,
    output_path: output,
    output_sha256: outputSha256,
    frames: composition.durationInFrames,
    width: composition.width,
    height: composition.height,
    fps: composition.fps,
    started_at: startedAt.toISOString(),
    finished_at: new Date().toISOString(),
  };
  writeFileSync(path.join(outDir, `${inputProps.language}.execution.json`), JSON.stringify(execution, null, 2));
}
console.log(JSON.stringify(report, null, 2));
