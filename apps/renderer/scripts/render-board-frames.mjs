// Render every frame of the board film to PNG, straight from the components, with no video encoding.
//
// The motion check reads these: an encoded film carries the encoder's own frame-to-frame noise, and a
// check that measured that noise would pass a static film whose encoder dithers. Source stills are the
// only frames whose bytes mean "this is what the board drew".
//
// usage: node render-board-frames.mjs PROPS_JSON OUT_DIR [WIDTH] [FROM] [TO]
import { readFileSync, mkdirSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const [propsPath, outDir, widthArg, fromArg, toArg] = process.argv.slice(2);
const inputProps = JSON.parse(readFileSync(propsPath, "utf8"));
const rendererRoot = path.resolve(import.meta.dirname, "..");
const require = createRequire(path.join(rendererRoot, "package.json"));
const { bundle } = require("@remotion/bundler");
const { renderFrames, selectComposition } = await import(
  path.join(rendererRoot, "node_modules/@remotion/renderer/dist/esm/index.mjs")
);
const serveUrl = await bundle({
  entryPoint: path.join(rendererRoot, "src/hero/index.tsx"),
  onProgress: () => {},
  webpackOverride: (config) => {
    config.resolve = config.resolve ?? {};
    config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return config;
  },
  enableCaching: false,
});
const browserExecutable = "/opt/google/chrome/google-chrome";
const composition = await selectComposition({ serveUrl, id: "VisualLanguage", inputProps, browserExecutable });
mkdirSync(outDir, { recursive: true });
const width = widthArg ? Number(widthArg) : composition.width;
const scale = width / composition.width;
const from = fromArg ? Number(fromArg) : 0;
const to = toArg ? Number(toArg) : composition.durationInFrames - 1;
// A whole film is 800-plus frames. Rendering them one still at a time costs about a second each,
// which puts a motion check far outside a gate; renderFrames keeps one page and walks the range, the
// same path a video render uses, so the film's frames cost what a render costs.
await renderFrames({
  composition,
  serveUrl,
  inputProps,
  outputDir: outDir,
  imageFormat: "png",
  scale,
  // This box reports one core, and Remotion refuses more concurrency than the machine has, so the
// render walks the range on one page. The cost is real: about a second a frame, which is why the
// motion check is a slow gate part rather than a fast one.
  concurrency: Number(process.env.RENDER_CONCURRENCY ?? "1"),
  frameRange: [from, to],
  browserExecutable,
  onStart: () => {},
  onFrameUpdate: () => {},
});
const written = readdirSync(outDir).filter((name) => name.startsWith("frame-") && name.endsWith(".png")).length;
console.log(JSON.stringify({ frames: written, from, to, width, dir: outDir }));
