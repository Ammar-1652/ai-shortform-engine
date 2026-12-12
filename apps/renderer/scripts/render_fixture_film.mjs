/**
 * Render one fixture film: the props from the compiler, the fixture's own audio, the slate on it.
 *
 * usage: node render_fixture_film.mjs PROPS_JSON OUT_MP4 AUDIO_NAME_IN_PUBLIC
 *
 * The film's length comes from calculateMetadata, which for this variant is the last beat's end, so
 * nothing here pads or trims: 816 frames is 27.2 s is the fixture audio's own length.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [propsPath, outPath, audioName] = process.argv.slice(2);
if (!propsPath || !outPath || !audioName) throw new Error("usage: render_fixture_film.mjs PROPS OUT AUDIO");
const here = path.dirname(fileURLToPath(import.meta.url));
const entryPoint = path.resolve(here, "../src/hero/index.tsx");
const [{ bundle }, { renderMedia, selectComposition }] = await Promise.all([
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
console.log(`durationInFrames ${composition.durationInFrames} fps ${composition.fps}`);
await renderMedia({
  composition,
  serveUrl,
  codec: "h264",
  audioCodec: "aac",
  crf: 20,
  concurrency: 1,
  outputLocation: outPath,
  inputProps,
  browserExecutable: "/opt/google/chrome/google-chrome",
  onProgress: ({ renderedFrames }) => {
    if (renderedFrames % 100 === 0) console.log(`frames ${renderedFrames}/${composition.durationInFrames}`);
  },
});
console.log(`rendered ${outPath}`);
