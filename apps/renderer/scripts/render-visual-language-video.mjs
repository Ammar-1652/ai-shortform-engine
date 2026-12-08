/**
 * Render one visual language to MP4.
 *
 * usage: node render-visual-language-video.mjs PROPS_JSON OUT_DIR BROWSER_EXECUTABLE
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [propsPath, outDir, browserExecutable] = process.argv.slice(2);
if (!propsPath || !outDir || !browserExecutable) {
  throw new Error("usage: node render-visual-language-video.mjs PROPS_JSON OUT_DIR BROWSER_EXECUTABLE");
}

const here = path.dirname(fileURLToPath(import.meta.url));
const entryPoint = path.resolve(here, "../src/hero/index.tsx");
const inputProps = JSON.parse(readFileSync(propsPath, "utf8"));

const [{ bundle }, { renderMedia, selectComposition }] = await Promise.all([
  import("@remotion/bundler"),
  import("@remotion/renderer"),
]);

mkdirSync(outDir, { recursive: true });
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
console.log(JSON.stringify(report, null, 2));
