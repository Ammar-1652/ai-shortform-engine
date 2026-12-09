/**
 * Render one fixture film as a lossless PNG sequence, so a claim about which pixels differ between two
 * directions is not a claim about two h264 bitstreams. The films are also rendered to mp4; the PNGs
 * exist only to measure.
 *
 * usage: node render_fixture_pngs.mjs PROPS_JSON OUT_DIR AUDIO_NAME_IN_PUBLIC
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [propsPath, outDir, audioName] = process.argv.slice(2);
if (!propsPath || !outDir || !audioName) throw new Error("usage: render_fixture_pngs.mjs PROPS OUTDIR AUDIO");
const here = path.dirname(fileURLToPath(import.meta.url));
const entryPoint = path.resolve(here, "../src/hero/index.tsx");
const [{ bundle }, { renderFrames, selectComposition }] = await Promise.all([
  import("@remotion/bundler"),
  import("@remotion/renderer"),
]);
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
const inputProps = { ...JSON.parse(readFileSync(propsPath, "utf8")), audio: audioName };
const composition = await selectComposition({ serveUrl, id: "VisualLanguage", inputProps, browserExecutable: "/opt/google/chrome/google-chrome" });
console.log(`durationInFrames ${composition.durationInFrames}`);
await renderFrames({
  composition,
  serveUrl,
  inputProps,
  outputDir: outDir,
  imageFormat: "png",
  concurrency: 1,
  browserExecutable: "/opt/google/chrome/google-chrome",
  onStart: ({ frameCount }) => console.log(`rendering ${frameCount} frames`),
  onFrameUpdate: (done) => { if (done % 200 === 0) console.log(`  ${done}`); },
});
console.log(`pngs in ${outDir}`);
