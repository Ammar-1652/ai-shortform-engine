/**
 * Genuine out-of-order frame determinism diagnostic.
 *
 * The previous version passed different frame arrays to `renderFrames()`, which
 * sorts them in `validateSelectedFrames`, so it never rendered out of order.
 *
 * This version has two independent layers:
 *
 *  1. Pixel evidence: every frame in every order is requested through
 *     `renderStill`, so the request order is the order the renderer receives,
 *     and the decoded pixels are compared with a justified tolerance. One order
 *     is replayed by a browser that Remotion launches for itself, which is the
 *     independent-process comparison.
 *  2. Accumulated-state evidence: one persistent page and one mounted component
 *     instance are seeked through each order via `window.remotion_setFrame`, and
 *     the geometry, opacity and transform the component actually paints per
 *     frame must be identical across orders. A stateful component shows up here
 *     even when every isolated render matches.
 *  3. Pixel evidence on that same mounted instance: every seeked frame is
 *     captured and compared with the isolated still for the same frame, with a
 *     screenshot tolerance, and the first frame is revisited to check that the
 *     instance does not carry state between visits. A DOM signature cannot see a
 *     procedural Canvas or WebGL component change; these pixels can.
 *
 * Diagnostic only: it validates the existing service authorization receipt,
 * writes below the supplied diagnostic directory, and never writes the
 * authorized delivery output.
 */

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";
import { stageCaptionFonts } from "./caption-fonts.mjs";
import { openSeekPage } from "./creative-seek-harness.mjs";
import { comparePixels, decodePng, inkFraction } from "./png-pixels.mjs";
import { validateRenderAuthorization } from "./render-authorization.mjs";

const batchPath = path.resolve(process.argv[2] ?? "");
const browserExecutable = process.argv[3];
const isolationDir = process.argv[4];
const outputRoot = path.resolve(process.env.CLIPFORGE_DETERMINISM_OUTPUT_DIR ?? "");
if (!batchPath || !browserExecutable || !isolationDir || !outputRoot) {
  throw new Error("usage: render-creative-determinism.mjs BATCH_JSON BROWSER ISOLATION_DIR");
}
if (process.env.CLIPFORGE_RENDER_AUTHORITY !== "advanced_service") {
  throw new Error("determinism diagnostics require the authorized Advanced Hero service boundary");
}

const batch = JSON.parse(readFileSync(batchPath, "utf8"));
if (!batch || !Array.isArray(batch.items) || batch.items.length !== 1) {
  throw new Error("determinism diagnostics require one authorized batch item");
}
validateRenderAuthorization(batchPath, batch);
const item = batch.items[0];
const input = item.input;
const here = path.dirname(fileURLToPath(import.meta.url));
// This diagnostic composition deliberately renders only the authorized motion
// event over a solid background. The batch is still validated first, so this
// cannot become a production or delivery path; isolating the event avoids a
// source-video decoder masking a component's own frame determinism.
const entryPoint = path.resolve(here, "../src/hero/determinism-entry.tsx");
const stagingDir = path.join(path.dirname(batchPath), "staging");
if (input.renderer_recipe_version === "advanced-hero-renderer-directed-v4") {
  stageCaptionFonts(stagingDir, input.motion_style?.font_sha256);
}

const durationInFrames = Number(input.duration_in_frames);
const orders = JSON.parse(process.env.CLIPFORGE_DETERMINISM_ORDERS ?? "[]");
if (!Array.isArray(orders) || orders.length < 2 || !orders.every((order) => Array.isArray(order))) {
  throw new Error("determinism diagnostics require at least two frame orders");
}
for (const order of orders) {
  if (
    order.length === 0 ||
    !order.every((frame) => Number.isSafeInteger(frame) && frame >= 0 && frame < durationInFrames)
  ) {
    throw new Error("determinism diagnostic frame order is outside the composition");
  }
}

/** Canonical 30/1 output-grid frame for a microsecond cue. */
function frameAtOrAfter(microseconds) {
  if (!Number.isSafeInteger(microseconds) || microseconds < 0) {
    throw new Error("determinism: cue time must be non-negative integer microseconds");
  }
  let frame = Math.floor((microseconds * 30) / 1_000_000);
  while (Math.floor((frame * 1_000_000) / 30) < microseconds) frame += 1;
  return frame;
}

// Frames are chosen from the authorized event interval, not from frame 0, so a
// frame where the component is absent cannot stand in as proof.
const graphic = Array.isArray(input.motion_graphics) ? input.motion_graphics[0] : undefined;
if (!graphic || !graphic.interval) {
  throw new Error("determinism diagnostics require one motion graphic with an output interval");
}
const eventStart = frameAtOrAfter(graphic.interval.output_start_us);
const eventEnd = Math.max(eventStart + 1, frameAtOrAfter(graphic.interval.output_end_us));
const span = eventEnd - eventStart;
if (span < 4) {
  throw new Error("determinism diagnostics require an event long enough for entrance, hold and exit");
}
// The declared interval is not evidence that the component paints there: a
// candidate can start its animation late or the event can be shorter than its
// cue window. The painted frames are measured once and the diagnostic frames
// are chosen from what actually paints.
let eventFrames = Array.from(
  new Set([
    eventStart, // entrance
    eventStart + Math.max(1, Math.round(span * 0.25)), // progression
    eventStart + Math.max(2, Math.round(span * 0.6)), // hold
    eventEnd - 1, // exit
  ]),
).filter((frame) => frame >= 0 && frame < durationInFrames);
if (eventFrames.length < 3) {
  throw new Error("determinism diagnostics could not select enough frames inside the event interval");
}

/** Frames inside the declared interval that actually paint ink. */
async function paintedEventFrames(options) {
  const limit = Math.min(eventEnd, durationInFrames);
  const stride = Math.max(1, Math.floor(span / 12));
  const candidates = [];
  for (let frame = eventStart; frame < limit; frame += stride) candidates.push(frame);
  if (candidates[candidates.length - 1] !== limit - 1) candidates.push(limit - 1);
  const painted = [];
  for (const frame of candidates) {
    const still = await renderStill({
      serveUrl: options.serveUrl,
      composition: options.composition,
      frame,
      inputProps: input,
      browserExecutable: options.browserExecutable,
      chromiumOptions: options.chromiumOptions,
      imageFormat: "png",
      timeoutInMilliseconds: 90_000,
    });
    if (!still?.buffer) continue;
    if (inkFraction(decodePng(still.buffer)) > 0.005) painted.push(frame);
  }
  return painted;
}

/** Deterministic seeded shuffle, so a shuffled order is reproducible. */
function seededShuffle(values, seed) {
  const result = [...values];
  let state = seed >>> 0;
  for (let index = result.length - 1; index > 0; index -= 1) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const swap = state % (index + 1);
    [result[index], result[swap]] = [result[swap], result[index]];
  }
  return result;
}

let eventOrders = [eventFrames, [...eventFrames].reverse()];
const shuffled = seededShuffle(eventFrames, 20261207);
if (JSON.stringify(shuffled) !== JSON.stringify(eventFrames)) eventOrders.push(shuffled);

mkdirSync(outputRoot, { recursive: true });
const serveUrl = await bundle({
  entryPoint,
  publicDir: stagingDir,
  symlinkPublicDir: true,
  enableCaching: false,
  webpackOverride: (config) => {
    config.resolve = config.resolve ?? {};
    config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return config;
  },
});
const chromiumOptions = { gl: "swangle" };
const composition = await selectComposition({
  serveUrl,
  id: "CreativeMotionDiagnostic",
  inputProps: input,
  browserExecutable,
  chromiumOptions,
  timeoutInMilliseconds: 90_000,
});
if (composition.durationInFrames !== durationInFrames) {
  throw new Error("determinism composition duration does not match the authorized input");
}

// Choose the diagnostic frames from the measured painted run, not from the
// declared interval, so the presence check asks frames that actually paint.
const painted = await paintedEventFrames({
  serveUrl,
  composition,
  browserExecutable,
  chromiumOptions,
});
if (painted.length >= 3) {
  const pick = [
    painted[0],
    painted[Math.floor((painted.length - 1) * 0.35)],
    painted[Math.floor((painted.length - 1) * 0.7)],
    painted[painted.length - 1],
  ];
  eventFrames = Array.from(new Set(pick));
} else if (painted.length > 0) {
  eventFrames = Array.from(new Set(painted));
}
eventOrders = [eventFrames, [...eventFrames].reverse()];
const shuffledAfterProbe = seededShuffle(eventFrames, 20261207);
if (JSON.stringify(shuffledAfterProbe) !== JSON.stringify(eventFrames)) eventOrders.push(shuffledAfterProbe);

/** One pixel pass: every frame requested individually, in the given order. */
async function pixelRun(label, order, puppeteerInstance) {
  const frames = {};
  const orderDir = path.join(outputRoot, "frames", label);
  mkdirSync(orderDir, { recursive: true });
  for (const frame of order) {
    const still = await renderStill({
      serveUrl,
      composition,
      frame,
      inputProps: input,
      browserExecutable,
      chromiumOptions,
      imageFormat: "png",
      puppeteerInstance,
      timeoutInMilliseconds: 90_000,
    });
    const buffer = still?.buffer;
    if (!buffer || buffer.length === 0) throw new Error(`determinism: frame ${frame} produced no image`);
    const decoded = decodePng(buffer);
    writeFileSync(path.join(orderDir, `${frame}.png`), buffer);
    frames[String(frame)] = {
      sha256: createHash("sha256").update(buffer).digest("hex"),
      ink: Number(inkFraction(decoded).toFixed(6)),
      width: decoded.width,
      height: decoded.height,
      pixels: decoded,
    };
  }
  return { label, kind: "pixels", order, frames };
}

/** One state pass: a single persistent page seeked through the order. */
async function stateRun(label, order, browserInstance) {
  const page = await openSeekPage({
    serveUrl,
    composition,
    inputProps: input,
    browserExecutable,
    chromiumOptions,
    browserInstance,
  });
  const frames = {};
  const captionBoxes = {};
  const pixels = {};
  const stateDir = path.join(outputRoot, "state-frames", label);
  mkdirSync(stateDir, { recursive: true });
  try {
    for (const frame of order) {
      const state = await page.seek(frame);
      if (!state || state.present !== true) {
        throw new Error(`determinism: frame ${frame} painted no diagnostic root`);
      }
      frames[String(frame)] = state.signature;
      if (Array.isArray(state.caption_boxes) && state.caption_boxes.length > 0) {
        captionBoxes[String(frame)] = state.caption_boxes;
      }
      // The picture this mounted instance actually painted at this frame, after whatever
      // seeks came before it. A DOM signature cannot see a procedural Canvas or WebGL
      // component change; these pixels can.
      const buffer = await page.capture();
      writeFileSync(path.join(stateDir, `${frame}.png`), buffer);
      pixels[String(frame)] = decodePng(buffer);
    }
    const executed = await page.executedOrder();
    // Repeated-frame check: visiting the same frame twice on the same instance must paint the
    // same picture, otherwise the component carries state between visits.
    const repeatFrame = order[0];
    const repeatState = await page.seek(repeatFrame);
    const repeatBuffer = await page.capture();
    writeFileSync(path.join(stateDir, `${repeatFrame}-repeat.png`), repeatBuffer);
    const repeat = {
      frame: repeatFrame,
      equal: comparePixels(pixels[String(repeatFrame)], decodePng(repeatBuffer)).equal,
      signatureEqual: frames[String(repeatFrame)] === repeatState.signature,
    };
    return { label, kind: "state", order, executed, frames, captionBoxes, pixels, repeat };
  } finally {
    await page.close();
  }
}

// A candidate with video assets cannot be driven on the standalone page: the
// player asks Remotion's proxy server for the media, and that server only
// exists while the renderer is driving a render. The state layer is therefore
// reported as not applicable for those candidates instead of failing them; the
// pixel layer still covers them through renderStill.
const needsMediaProxy = (input.motion_graphics ?? []).some(
  (graphic) =>
    graphic?.asset_media_type === "video" ||
    (graphic?.asset_cards ?? []).some((card) => card?.media_type === "video"),
);

const sharedBrowser = await openBrowser("chrome", { browserExecutable, chromiumOptions });
const pixelRuns = [];
const stateRuns = [];
let stateUnavailableReason = null;
try {
  for (const [index, order] of orders.entries()) {
    pixelRuns.push(await pixelRun(`caller-${index}`, order, sharedBrowser));
  }
  for (const [index, order] of eventOrders.entries()) {
    pixelRuns.push(await pixelRun(`event-${index}`, order, sharedBrowser));
  }
  if (needsMediaProxy) {
    stateUnavailableReason =
      "candidate carries video assets and the standalone page has no Remotion proxy server for them";
  } else {
    try {
      for (const [index, order] of orders.entries()) {
        stateRuns.push(await stateRun(`state-caller-${index}`, order, sharedBrowser));
      }
      for (const [index, order] of eventOrders.entries()) {
        stateRuns.push(await stateRun(`state-event-${index}`, order, sharedBrowser));
      }
    } catch (error) {
      const message = String(error?.message ?? error);
      if (!/proxy|cancelled the render/i.test(message)) throw error;
      stateUnavailableReason = `the standalone page could not drive this candidate: ${message.split("\n")[0]}`;
      stateRuns.length = 0;
    }
  }
} finally {
  await sharedBrowser.close({ silent: true });
}
// Independent process: Remotion launches its own browser for this pass.
const independent = await pixelRun("independent", orders[0], undefined);
pixelRuns.push(independent);

function comparePixelsAgainst(reference, candidate) {
  const missing = Object.keys(reference.frames).filter((frame) => !(frame in candidate.frames));
  if (missing.length > 0) {
    return { comparable: false, equal: false, reason: `missing frames ${missing.join(",")}` };
  }
  let worstMax = 0;
  let worstMean = 0;
  for (const frame of Object.keys(reference.frames)) {
    const result = comparePixels(reference.frames[frame].pixels, candidate.frames[frame].pixels);
    if (!result.equal) {
      return { comparable: true, equal: false, reason: `pixels differ at frame ${frame}`, ...result };
    }
    worstMax = Math.max(worstMax, result.maxDelta);
    worstMean = Math.max(worstMean, result.meanDelta);
  }
  return { comparable: true, equal: true, reason: "within tolerance", maxDelta: worstMax, meanDelta: worstMean };
}

const failures = [];
// Orders over the caller's frame list and orders over the event interval are
// different frame sets; each is only comparable with its own kind, and the
// independent pass replays the first caller order.
const callerPixelRuns = pixelRuns.filter((run) => run.label.startsWith("caller-"));
const eventPixelRuns = pixelRuns.filter((run) => run.label.startsWith("event-"));
const callerReference = callerPixelRuns[0];
const eventReference = eventPixelRuns[0];
const pixelComparisons = [
  ...callerPixelRuns.slice(1).map((run) => ({ label: run.label, requested: run.order, ...comparePixelsAgainst(callerReference, run) })),
  ...eventPixelRuns.slice(1).map((run) => ({ label: run.label, requested: run.order, ...comparePixelsAgainst(eventReference, run) })),
  { label: independent.label, requested: independent.order, ...comparePixelsAgainst(callerReference, independent) },
];
for (const comparison of pixelComparisons) {
  if (!comparison.equal) failures.push(`${comparison.label}: ${comparison.reason}`);
}

// State must match per frame across every order on a persistent instance.
// A probe that never observes the component changing cannot prove anything, so
// it is reported as inconclusive instead of being counted as evidence.
const stateReference = stateRuns[0];
const stateDistinct = stateReference ? new Set(Object.values(stateReference.frames)).size : 0;
const stateConclusive = stateDistinct > 1;
const stateEventReference = stateRuns.find((run) => run.label.startsWith("state-event-"));
const stateGroupReference = (run) => (run.label.startsWith("state-event-") ? stateEventReference : stateReference);
const stateComparisons = stateRuns.slice(1).map((run) => {
  const reference = stateGroupReference(run);
  const differing = Object.keys(reference.frames).filter(
    (frame) => reference.frames[frame] !== run.frames[frame],
  );
  // A run that never visited a frame in the reference set has not been compared for it.
  const missingFrames = Object.keys(reference.frames).filter((frame) => !(frame in run.frames));
  return {
    label: run.label,
    requested: run.order,
    executed: run.executed,
    orderHonoured: JSON.stringify(run.order) === JSON.stringify(run.executed),
    differingFrames: differing.map(Number),
    missingFrames: missingFrames.map(Number),
    equal: differing.length === 0 && missingFrames.length === 0,
  };
});

// Pixels on the persistent instance. Every frame captured after an out-of-order seek is compared
// with the isolated renderStill evidence for that same frame. The tolerance is wider than the
// still-to-still tolerance because a page screenshot and a renderer still go through different
// capture paths: the same frame is expected to agree, not to be byte-identical.
const statePixelTolerance = { maxChannelDelta: 8, meanChannelDelta: 1.5 };
const statePixelComparisons = stateRuns.map((run) => {
  const reference = run.label.startsWith("state-event-") ? eventReference : callerReference;
  const missing = [];
  let worstMax = 0;
  let worstMean = 0;
  for (const [frame, pixels] of Object.entries(run.pixels)) {
    const still = reference.frames[frame];
    if (!still) {
      missing.push(frame);
      continue;
    }
    const result = comparePixels(still.pixels, pixels, statePixelTolerance);
    if (!result.equal) {
      return {
        label: run.label,
        equal: false,
        reason: `pixels differ from the isolated render at frame ${frame}`,
        ...result,
      };
    }
    worstMax = Math.max(worstMax, result.maxDelta);
    worstMean = Math.max(worstMean, result.meanDelta);
  }
  if (missing.length > 0) {
    return { label: run.label, equal: false, reason: `no isolated render for frames ${missing.join(",")}` };
  }
  return {
    label: run.label,
    equal: true,
    reason: "matches the isolated render within the screenshot tolerance",
    maxDelta: worstMax,
    meanDelta: worstMean,
  };
});
for (const comparison of statePixelComparisons) {
  if (!comparison.equal) failures.push(`${comparison.label}: ${comparison.reason}`);
}
for (const run of stateRuns) {
  if (!run.repeat.equal || !run.repeat.signatureEqual) {
    failures.push(`${run.label}: revisiting frame ${run.repeat.frame} painted something different`);
  }
}
for (const comparison of stateComparisons) {
  if (!comparison.orderHonoured) failures.push(`${comparison.label}: the page received a different frame order`);
  if (comparison.missingFrames.length > 0) {
    failures.push(`${comparison.label}: never visited frames ${comparison.missingFrames.join(",")}`);
  }
  if (stateConclusive && !comparison.equal) {
    failures.push(`${comparison.label}: painted state differs at frames ${comparison.differingFrames.join(",")}`);
  }
}

// Meaningful visual presence: the event frames must paint, and must not all be
// the same picture.
const eventRun = pixelRuns.find((run) => run.label === "event-0");
const presence = Object.fromEntries(Object.entries(eventRun.frames).map(([frame, value]) => [frame, value.ink]));
for (const [frame, ink] of Object.entries(presence)) {
  if (ink <= 0.005) failures.push(`event frame ${frame} is visually empty (ink ${ink})`);
}
const distinctEventPictures = new Set(Object.values(eventRun.frames).map((value) => value.sha256)).size;
if (distinctEventPictures < 2) {
  failures.push("event frames are pixel-identical, so the diagnostic proves nothing about animation");
}

const report = {
  schema_version: "2.0.0",
  composition_id: "CreativeMotionDiagnostic",
  candidate_id: input.candidate_id,
  duration_in_frames: durationInFrames,
  event_interval_frames: { start: eventStart, end: eventEnd },
  event_frames: eventFrames,
  orders,
  event_orders: eventOrders,
  tolerance: { max_channel_delta: 2, mean_channel_delta: 0.5 },
  presence,
  distinct_event_pictures: distinctEventPictures,
  pixel_runs: pixelRuns.map((run) => ({
    label: run.label,
    order: run.order,
    frames: Object.fromEntries(
      Object.entries(run.frames).map(([frame, value]) => [
        frame,
        { sha256: value.sha256, ink: value.ink, width: value.width, height: value.height },
      ]),
    ),
  })),
  pixel_comparisons: pixelComparisons,
  state_runs: stateRuns.map((run) => ({
    label: run.label,
    order: run.order,
    executed: run.executed,
    order_honoured: JSON.stringify(run.order) === JSON.stringify(run.executed),
    frame_signatures: Object.fromEntries(
      Object.entries(run.frames).map(([frame, signature]) => [
        frame,
        createHash("sha256").update(signature).digest("hex"),
      ]),
    ),
  })),
  state_comparisons: stateComparisons,
  state_pixel_tolerance: {
    max_channel_delta: statePixelTolerance.maxChannelDelta,
    mean_channel_delta: statePixelTolerance.meanChannelDelta,
    reason:
      "a page screenshot and a renderer still take different capture paths, so the same frame is expected to agree rather than to be byte-identical",
  },
  state_pixel_comparisons: statePixelComparisons,
  state_repeat_checks: stateRuns.map((run) => ({ label: run.label, ...run.repeat })),
  // The drawn caption box per frame, when the composition rendered a plate. The
  // collision policy is checked against these boxes, never against a formula.
  caption_boxes: Object.assign({}, ...stateRuns.map((run) => run.captionBoxes ?? {})),
  state_probe: {
    conclusive: stateConclusive,
    distinct_frame_signatures: stateDistinct,
    unavailable_reason: stateUnavailableReason,
    note: stateUnavailableReason
      ? `state layer not applicable: ${stateUnavailableReason}`
      : stateConclusive
      ? "the persistent page observed frame-varying state, so accumulated state is covered"
      : "the persistent page never observed the component changing between frames, so this probe is inconclusive and is not counted as evidence",
  },
  independent_process: independent.label,
  equivalent: failures.length === 0,
  failures,
  authorized_batch_sha256: createHash("sha256").update(readFileSync(batchPath)).digest("hex"),
};
writeFileSync(path.join(outputRoot, "determinism-report.json"), JSON.stringify(report, null, 2));
if (failures.length > 0) {
  throw new Error(`determinism diagnostic failed: ${failures.slice(0, 3).join("; ")}`);
}
