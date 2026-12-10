// Render named frames of the board composition as stills, at the widths a reviewer reads them at.
// usage: node .render-board-stills.mjs PROPS OUTDIR FRAMES WIDTHS [BROWSER]
import path from "node:path";
import { mkdirSync, readFileSync } from "node:fs";
import { bundle } from "@remotion/bundler";
import { selectComposition, renderStill } from "@remotion/renderer";

const here = path.dirname(new URL(import.meta.url).pathname);
const [propsPath, outDir, framesCsv, widthsCsv, browserExecutable] = process.argv.slice(2);
const inputProps = JSON.parse(readFileSync(propsPath, "utf8"));
const frames = framesCsv.split(",").map(Number);
const widths = widthsCsv.split(",").map(Number);
mkdirSync(outDir, { recursive: true });
const serveUrl = await bundle({
  entryPoint: path.resolve(here, "src/hero/index.tsx"),
  onProgress: () => {},
  webpackOverride: (config) => {
    config.resolve = config.resolve ?? {};
    config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return config;
  },
});
const composition = await selectComposition({ serveUrl, id: "VisualLanguage", inputProps, browserExecutable });
for (const width of widths) {
  const scale = width / composition.width;
  for (const frame of frames) {
    const output = path.join(outDir, `f${frame}-${width}.png`);
    await renderStill({ serveUrl, composition, inputProps, frame, output, scale, imageFormat: "png", browserExecutable });
    console.log(output);
  }
}
