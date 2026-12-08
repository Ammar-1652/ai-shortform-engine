/**
 * Capture the settled frame of visual-language films as PNGs, for the six-language sheet.
 *
 * usage: node capture-visual-language-settled.mjs MANIFEST_JSON OUT_DIR [BROWSER]
 *
 * MANIFEST is [{ "props": PROPS_JSON, "out": NAME, "frame"?: FRAME }]. Without a frame the last one
 * the film paints is captured, which is the settled frame the gate judges fill and void on. A frame
 * may be named when the picture has to show something the settled frame no longer holds, such as a
 * caption: each film holds its last second without one, so the settled frame is silent by design.
 */

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { openSeekPage } from "./creative-seek-harness.mjs";

const [manifestPath, outDir, browserArg] = process.argv.slice(2);
if (!manifestPath || !outDir) throw new Error("usage: capture-visual-language-settled.mjs MANIFEST OUT_DIR [BROWSER]");
const browserExecutable = browserArg ?? "/opt/google/chrome/google-chrome";
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));

const here = path.dirname(fileURLToPath(import.meta.url));
const entryPoint = path.resolve(here, "../src/hero/index.tsx");
const [{ bundle }, { selectComposition }] = await Promise.all([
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

for (const item of manifest) {
  const inputProps = JSON.parse(readFileSync(item.props, "utf8"));
  const composition = await selectComposition({ serveUrl, id: "VisualLanguage", inputProps, browserExecutable });
  const page = await openSeekPage({ serveUrl, composition, inputProps, browserExecutable });
  try {
    const frame = Number.isFinite(item.frame) ? Math.min(item.frame, composition.durationInFrames - 1) : composition.durationInFrames - 1;
    await page.seek(frame);
    const png = await page.capture();
    writeFileSync(path.join(outDir, `${item.out}.png`), png);
    console.log(`${item.out} ${frame} ${png.length}`);
  } finally {
    await page.close();
  }
}
