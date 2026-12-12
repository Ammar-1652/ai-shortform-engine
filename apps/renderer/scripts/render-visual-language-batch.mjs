/**
 * Bundle the renderer once and render MP4s for several visual languages.
 *
 * usage: node render-visual-language-batch.mjs OUT_DIR BROWSER_EXECUTABLE PROPS_JSON [PROPS_JSON...]
 */

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [outDir, browserExecutable, ...propsPaths] = process.argv.slice(2);
if (!outDir || !browserExecutable || propsPaths.length === 0) {
  throw new Error("usage: node render-visual-language-batch.mjs OUT_DIR BROWSER_EXECUTABLE PROPS_JSON...");
}

const here = path.dirname(fileURLToPath(import.meta.url));
const entryPoint = path.resolve(here, "../src/hero/index.tsx");
const [{ bundle }, { renderMedia, selectComposition }] = await Promise.all([
  import("@remotion/bundler"),
  import("@remotion/renderer"),
]);

mkdirSync(outDir, { recursive: true });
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

const results = [];
for (const propsPath of propsPaths) {
  const inputProps = JSON.parse(readFileSync(propsPath, "utf8"));
  const started = Date.now();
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
  const bytes = readFileSync(output);
  results.push({
    language: inputProps.language,
    output,
    durationInFrames: composition.durationInFrames,
    fps: composition.fps,
    width: composition.width,
    height: composition.height,
    bytes: bytes.byteLength,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    props_sha256: createHash("sha256").update(readFileSync(propsPath)).digest("hex"),
    props_path: propsPath,
    seconds: (Date.now() - started) / 1000,
  });
}
writeFileSync(path.join(outDir, "render-report.json"), JSON.stringify({ results }, null, 2));
console.log(JSON.stringify({ count: results.length, results: results.map((r) => ({ language: r.language, sha256: r.sha256, bytes: r.bytes, seconds: r.seconds })) }, null, 2));
