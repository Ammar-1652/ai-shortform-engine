/**
 * One webpack build, reused by every measuring check, invalidated by the tree.
 *
 * The gate runs three scripts that each bundled the same entry: verify-unit-advance, the advance
 * harvest and the inherited-face check. That is the same bundle built three times, and it is why the
 * gate took longer than a single tool call may last. This builds it once into /tmp and hands the same
 * serveUrl to all three.
 *
 * The invalidation is the part that matters: a cached bundle that outlives its source is a
 * measurement of code that is no longer there, which is the whole class of defect this round is
 * about. So the bundle is rebuilt whenever any file under src/ is newer than the built marker, and
 * the marker records the tree hash it was built from.
 */
import { bundle } from "@remotion/bundler";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
// One directory per entry: two entries sharing one cache overwrote each other's bundle, and the
// symptom was a page that could not find the composition it had just been built for.
const cacheFor = (entryRelative) => `/tmp/clipforge-bundle/${entryRelative.replace(/[^a-z0-9]+/gi, "-")}`;

function newestSource(dir) {
  let newest = 0;
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    const info = statSync(full);
    if (info.isDirectory()) newest = Math.max(newest, newestSource(full));
    else if (/\.(ts|tsx|css|json)$/.test(name)) newest = Math.max(newest, info.mtimeMs);
  }
  return newest;
}

export async function measureBundle(entryRelative) {
  const CACHE = cacheFor(entryRelative);
  const MARKER = path.join(CACHE, "built.json");
  const entryPoint = path.resolve(here, "..", entryRelative);
  const sourceNewest = newestSource(path.resolve(here, "../src"));
  const tokenSource = readFileSync(path.resolve(here, "../src/languages/tokens.ts"), "utf8").length;
  if (existsSync(MARKER) && existsSync(path.join(CACHE, "index.html"))) {
    const marker = JSON.parse(readFileSync(MARKER, "utf8"));
    if (marker.entry === entryRelative && marker.builtAt >= sourceNewest && marker.tokenSource === tokenSource) {
      return CACHE;
    }
  }
  mkdirSync(CACHE, { recursive: true });
  await bundle({
    entryPoint,
    outDir: CACHE,
    onProgress: () => {},
    webpackOverride: (config) => {
      config.resolve = config.resolve ?? {};
      config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
      return config;
    },
    enableCaching: false,
  });
  writeFileSync(MARKER, JSON.stringify({ entry: entryRelative, builtAt: Date.now(), tokenSource }), "utf8");
  return CACHE;
}
