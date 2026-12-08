/**
 * Bundle the renderer once and render stills of one visual language.
 *
 * usage: node render-visual-language.mjs PROPS_JSON OUT_DIR BROWSER_EXECUTABLE FRAME [FRAME...]
 *
 * This script exists so a language can be inspected as pixels before it is wired into the
 * production hero path. It authorizes nothing and writes only where told.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [propsPath, outDir, browserExecutable, ...frameArgs] = process.argv.slice(2);
if (!propsPath || !outDir || !browserExecutable || frameArgs.length === 0) {
  throw new Error("usage: node render-visual-language.mjs PROPS_JSON OUT_DIR BROWSER_EXECUTABLE FRAME [FRAME...]");
}

const here = path.dirname(fileURLToPath(import.meta.url));
const entryPoint = path.resolve(here, "../src/hero/index.tsx");
const inputProps = JSON.parse(readFileSync(propsPath, "utf8"));
const frames = frameArgs.map((value) => Number.parseInt(value, 10));
if (frames.some((frame) => !Number.isInteger(frame) || frame < 0)) {
  throw new Error(`invalid frames: ${frameArgs.join(",")}`);
}

const [{ bundle }, { renderStill, selectComposition }] = await Promise.all([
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
const composition = await selectComposition({
  serveUrl,
  id: "VisualLanguage",
  inputProps,
  browserExecutable,
});
const results = [];
for (const frame of frames) {
  const output = path.join(outDir, `${inputProps.language}-f${String(frame).padStart(3, "0")}.png`);
  await renderStill({
    composition,
    serveUrl,
    output,
    frame,
    inputProps,
    browserExecutable,
    overwrite: true,
  });
  results.push({ frame, output });
}
const report = {
  language: inputProps.language,
  composition: {
    durationInFrames: composition.durationInFrames,
    fps: composition.fps,
    width: composition.width,
    height: composition.height,
  },
  frames: results,
  seconds: (Date.now() - started) / 1000,
};
writeFileSync(path.join(outDir, "render-report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
