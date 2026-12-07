/**
 * Dimensional typography bounds probe (Round 38 amendment, item 2.D).
 *
 * Measures what the text stack actually paints, not what its declared
 * rectangle claims: mounts the diagnostic composition in a real Chrome page,
 * seeks it frame by frame, and unions the client rectangles of every visible
 * painted element inside the diagnostic root.
 *
 * Usage: node scripts/measure-text-stack-bounds.mjs
 * Requires a local Chrome at /usr/bin/google-chrome and does not need the
 * pinned caption fonts, because the diagnostic composition renders only the
 * motion event over a solid background.
 */
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { openBrowser, selectComposition } from "@remotion/renderer";
const repo = "/home/sandbox/projects/clipforge";
const graphic = {
  template: "text_stack_3d",
  interval: { output_start_us: 1000000, output_end_us: 2000000 },
  display_text: process.env.STACK_TEXT ?? "Dimensional typography evidence for the whole run text stack",
  x: Number(process.env.STACK_X ?? 80),
  y: Number(process.env.STACK_Y ?? 620),
  width: Number(process.env.STACK_W ?? 920),
  height: Number(process.env.STACK_H ?? 420),
  language: process.env.STACK_LANG ?? "en-US",
  parameters: {
    parameter_set: "text_stack_3d",
    depth_px: Number(process.env.STACK_DEPTH ?? 80),
    layer_count: Number(process.env.STACK_LAYERS ?? 8),
    perspective_permille: Number(process.env.STACK_PERSPECTIVE ?? 500),
    rotation_x_deg: Number(process.env.STACK_ROT_X ?? 20),
    rotation_y_deg: Number(process.env.STACK_ROT_Y ?? 20),
    duration_frames: 18,
    exit_frames: 6,
  },
};
const input = { duration_in_frames: 90, motion_graphics: [graphic], asset_names: {} };
const be = "/usr/bin/google-chrome";
const co = { gl: "swangle" };
const serveUrl = await bundle({ entryPoint: path.join(repo, "apps/renderer/src/hero/determinism-entry.tsx"), publicDir: "/tmp/2d-staging", symlinkPublicDir: true, enableCaching: false, webpackOverride: (c) => { c.resolve = c.resolve ?? {}; c.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] }; return c; } });
const composition = await selectComposition({ serveUrl, id: "CreativeMotionDiagnostic", inputProps: input, browserExecutable: be, chromiumOptions: co, timeoutInMilliseconds: 90000 });
const browser = await openBrowser("chrome", { browserExecutable: be, chromiumOptions: co });
const page = await browser.newPage({ context: null, logLevel: "error", indent: false, pageIndex: 0, onBrowserLog: () => undefined, onLog: () => undefined });
await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
const props = JSON.stringify(input);
await page.evaluateOnNewDocument((p, t) => {
  window.remotion_puppeteerTimeout = t; window.remotion_isMainTab = true;
  window.remotion_mediaCacheSizeInBytes = null; window.remotion_initialMemoryAvailable = null; window.remotion_sampleRate = null;
  if (!window.process) window.process = {}; if (!window.process.env) window.process.env = {};
  window.process.env.NODE_ENV = "production";
  window.remotion_broadcastChannel = new BroadcastChannel("remotion-video-frame-extraction");
  window.remotion_inputProps = p; window.remotion_initialFrame = 0; window.remotion_attempt = 1;
  window.remotion_proxyPort = null; window.remotion_audioEnabled = false; window.remotion_videoEnabled = true;
  window.remotion_logLevel = "error"; window.remotion_envVariables = "{}";
}, props, 90000);
await page.goto({ url: `file://${serveUrl.replace(/\/+$/, "")}/index.html`, timeout: 90000 });
await page.evaluate((c, p) => window.remotion_setBundleMode({ type: "composition", compositionName: c.id, serializedResolvedPropsWithSchema: p, compositionDurationInFrames: c.durationInFrames, compositionFps: c.fps, compositionHeight: c.height, compositionWidth: c.width, compositionDefaultCodec: c.defaultCodec, compositionDefaultOutName: c.defaultOutName, compositionDefaultVideoImageFormat: c.defaultVideoImageFormat, compositionDefaultPixelFormat: c.defaultPixelFormat, compositionDefaultProResProfile: c.defaultProResProfile, compositionDefaultSampleRate: c.defaultSampleRate }), composition, props);
await new Promise((r) => setTimeout(r, 1500));
const measure = () => page.evaluate(() => {
  const root = document.querySelector('[data-creative-diagnostic="root"]');
  const rects = [];
  for (const el of root.querySelectorAll("*")) {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (r.width < 0.5 || r.height < 0.5) continue;
    if (cs.visibility === "hidden" || Number(cs.opacity) === 0) continue;
    rects.push({ l: r.left, t: r.top, r: r.right, b: r.bottom, tag: el.tagName });
  }
  if (!rects.length) return { painted: 0 };
  const box = document.querySelector('[data-text-stack-box]');
  const span = box ? box.querySelector('span') : null;
  const br = box ? box.getBoundingClientRect() : null;
  const sr = span ? span.getBoundingClientRect() : null;
  const fs = box ? getComputedStyle(box).fontSize : null;
  const u = rects.reduce((a, r) => ({ l: Math.min(a.l, r.l), t: Math.min(a.t, r.t), r: Math.max(a.r, r.r), b: Math.max(a.b, r.b) }), rects[0]);
  return { painted: rects.length, left: +u.l.toFixed(1), top: +u.t.toFixed(1), right: +u.r.toFixed(1), bottom: +u.b.toFixed(1), width: +(u.r - u.l).toFixed(1), height: +(u.b - u.t).toFixed(1), fontSize: fs, boxRect: br ? { t: +br.top.toFixed(1), b: +br.bottom.toFixed(1), l: +br.left.toFixed(1), r: +br.right.toFixed(1) } : null, spanRect: sr ? { t: +sr.top.toFixed(1), b: +sr.bottom.toFixed(1), h: +sr.height.toFixed(1) } : null };
});
for (const f of [30, 40, 50, 58]) {
  await page.evaluate((t, cid, a) => window.remotion_setFrame(t, cid, a), f, composition.id, 1);
  await new Promise((r) => setTimeout(r, 900));
  console.log(`frame ${f}:`, JSON.stringify(await measure()));
}
console.log("declared rect:", JSON.stringify({ x: graphic.x, y: graphic.y, width: graphic.width, height: graphic.height, right: graphic.x + graphic.width, bottom: graphic.y + graphic.height }));
await browser.close({ silent: true });
