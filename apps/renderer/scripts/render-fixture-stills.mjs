/**
 * Render named frames of a fixture composition straight to PNG.
 *
 * A check that asks whether a declared quiet holds the beat's frame is asking about the picture the
 * component drew. The delivered MP4 is that picture after coding, and the encoder moves pixels on a
 * still frame, so a comparison made only on decoded frames measures the encoder as much as the film.
 * These stills are the picture itself: same props, same component, no video encoding.
 *
 * usage: node render-fixture-stills.mjs PROPS_JSON OUT_DIR FRAMES_CSV [BROWSER_EXECUTABLE]
 */
import { readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [propsPath, outDir, framesCsv, browserArg] = process.argv.slice(2);
if (!propsPath || !outDir || !framesCsv) {
  throw new Error("usage: node render-fixture-stills.mjs PROPS_JSON OUT_DIR FRAMES_CSV [BROWSER_EXECUTABLE]");
}
const browserExecutable = browserArg ?? "/opt/google/chrome/google-chrome";
const here = path.dirname(fileURLToPath(import.meta.url));
const inputProps = JSON.parse(readFileSync(propsPath, "utf8"));
const [{ bundle }, { renderStill, selectComposition }] = await Promise.all([
  import("@remotion/bundler"),
  import("@remotion/renderer"),
]);
const serveUrl = await bundle({
  entryPoint: path.resolve(here, "../src/hero/index.tsx"),
  onProgress: () => {},
  webpackOverride: (config) => {
    config.resolve = config.resolve ?? {};
    config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return config;
  },
  enableCaching: false,
});
const composition = await selectComposition({ serveUrl, id: "VisualLanguage", inputProps, browserExecutable });
mkdirSync(outDir, { recursive: true });
for (const frame of framesCsv.split(",").map(Number)) {
  const output = path.join(outDir, `source-${frame}.png`);
  await renderStill({ serveUrl, composition, inputProps, frame, output, imageFormat: "png", browserExecutable });
  console.log(output);
}
