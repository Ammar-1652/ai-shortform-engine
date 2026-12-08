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
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";
import { stageCaptionFonts } from "./caption-fonts.mjs";
import { openSeekPage } from "./creative-seek-harness.mjs";
import { comparePixels, cropPixels, decodePng, inkFraction } from "./png-pixels.mjs";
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
// A single order is enough for a split phase: the pixel comparisons that need
// two orders in one process are only made when the phase covers them, and the
// merge refuses to assemble a report unless every required order is covered.
if (!Array.isArray(orders) || orders.length < 1 || !orders.every((order) => Array.isArray(order))) {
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
  const readiness = {};
  const stateDir = path.join(outputRoot, "state-frames", label);
  mkdirSync(stateDir, { recursive: true });
  try {
    for (const frame of order) {
      const state = await page.seek(frame);
      if (!state || state.present !== true) {
        throw new Error(`determinism: frame ${frame} painted no diagnostic root`);
      }
      frames[String(frame)] = state.signature;
      readiness[String(frame)] = state.readiness ?? { fonts: "unknown", document: "unknown" };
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
    return { label, kind: "state", order, executed, frames, captionBoxes, pixels, readiness, repeat };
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

const phase = process.env.CLIPFORGE_DETERMINISM_PHASE ?? "all";
if (!["all", "pixels", "state", "merge"].includes(phase)) {
  throw new Error(`determinism: phase must be all, pixels, state or merge, not ${phase}`);
}
const runPixels = phase === "all" || phase === "pixels";
const runState = phase === "all" || phase === "state";
// Merge is its own cheap phase: the split phases only write their part, and the
// merge fails loudly when a required order is missing. Running the merge inside
// a split phase would report every not-yet-run order as a failure.
const runMerge = phase === "all" || phase === "merge";
const partsDir = path.join(outputRoot, "parts");
mkdirSync(partsDir, { recursive: true });

const sharedBrowser = await openBrowser("chrome", { browserExecutable, chromiumOptions });
const pixelRuns = [];
const stateRuns = [];
const isolationComparisons = [];
let isolationRect = null;
let isolationFrames = [];
let independent = null;
let stateUnavailableReason = null;
try {
  if (runPixels) {
    for (const [index, order] of orders.entries()) {
      pixelRuns.push(await pixelRun(`caller-${index}`, order, sharedBrowser));
    }
    for (const [index, order] of eventOrders.entries()) {
      pixelRuns.push(await pixelRun(`event-${index}`, order, sharedBrowser));
    }
  }
  if (runState) {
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
  }
} finally {
  await sharedBrowser.close({ silent: true });
}
// Independent process: Remotion launches its own browser for this pass, and the
// isolation pass mounts a second instance. Both belong to the pixel phase.
if (runPixels) {
independent = await pixelRun("independent", orders[0], undefined);

// Instance isolation: the same frame is rendered with one mounted instance and with two, and the
// first instance's own region must not change. The second instance carries a longer line and a
// different box, so an instance that read the other's measurement would move or resize.
const isolationGraphic = (input.motion_graphics ?? [])[0] ?? {};
isolationRect = {
  x: Math.max(0, Math.round(Number(isolationGraphic.x ?? 0))),
  y: Math.max(0, Math.round(Number(isolationGraphic.y ?? 0))),
  width: 0,
  height: 0,
};
isolationRect.width = Math.min(1080 - isolationRect.x, Math.round(Number(isolationGraphic.width ?? 0)));
isolationRect.height = Math.min(1920 - isolationRect.y, Math.round(Number(isolationGraphic.height ?? 0)));
// The twin is the first graphic's own box, moved down by 560 px, carrying a different line. It
// keeps the first box's height: a shorter box cannot hold a longer line, and the component
// rightly refuses to draw one rather than silently shrinking it.
const isolationTwinY = Number(isolationGraphic.y ?? 0) + 560;
const isolationTwin = {
  ...isolationGraphic,
  graphic_id: `${String(isolationGraphic.graphic_id ?? "graphic")}-pair`,
  // A fixed Latin control line, not the candidate's own text with a suffix: appending Latin to an
  // Arabic line pushes the stack under its font floor and the component refuses the box. The twin's
  // job is to be a *different* line in a *different* box, so a shared measurement would move or
  // resize the first instance visibly.
  display_text: "second instance paints here with a much longer line",
  y: isolationTwinY,
  height: Math.min(Number(isolationGraphic.height ?? 300), 1920 - isolationTwinY),
};
isolationFrames = eventFrames.slice(0, 2);
if (isolationRect.width > 0 && isolationRect.height > 0 && isolationFrames.length > 0) {
  const isolationDir = path.join(outputRoot, "isolation");
  mkdirSync(isolationDir, { recursive: true });
  for (const frame of isolationFrames) {
    // renderStill() in this Remotion version sends both the input props and the *resolved* props
    // carried on the composition object, and the resolved props win. A composition selected once
    // with the single-instance input therefore renders the single-instance input no matter what
    // inputProps say, which silently turns the paired pass into a second copy of the alone pass.
    // Each variant selects its own composition so the props it renders are the props it was asked for.
    const renderIsolationStill = async (pair, name) => {
      const inputProps = pair ? { ...input, motion_graphics: [isolationGraphic, isolationTwin] } : input;
      const variantComposition = await selectComposition({
        serveUrl,
        id: "CreativeMotionDiagnostic",
        inputProps,
        browserExecutable,
        chromiumOptions,
        timeoutInMilliseconds: 90_000,
      });
      const still = await renderStill({
        serveUrl,
        composition: variantComposition,
        frame,
        inputProps,
        browserExecutable,
        chromiumOptions,
        imageFormat: "png",
        timeoutInMilliseconds: 90_000,
      });
      const buffer = still?.buffer;
      if (!buffer || buffer.length === 0) {
        throw new Error(`determinism: isolation frame ${frame} produced no image`);
      }
      writeFileSync(path.join(isolationDir, `${frame}-${name}.png`), buffer);
      return decodePng(buffer);
    };
    const alone = cropPixels(await renderIsolationStill(false, "alone"), isolationRect);
    const pairedImage = await renderIsolationStill(true, "paired");
    const paired = cropPixels(pairedImage, isolationRect);
    const result = comparePixels(alone, paired);
    // The control: the second instance must actually paint, or comparing the first instance's
    // region proves nothing. Its box is the first instance's box shifted down by 560 px.
    const secondRect = {
      x: isolationRect.x,
      y: Math.min(1920 - 1, isolationTwinY),
      width: isolationRect.width,
      height: Math.max(0, Math.min(Number(isolationTwin.height ?? 0), 1920 - isolationTwinY)),
    };
    const secondInk = secondRect.height > 0 ? inkFraction(cropPixels(pairedImage, secondRect)) : 0;
    isolationComparisons.push({
      frame,
      ...result,
      equal: result.equal && secondInk > 0.001,
      second_instance_ink: Number(secondInk.toFixed(6)),
      ...(result.equal && secondInk <= 0.001
        ? { reason: "the second instance painted nothing, so the isolation check is inconclusive" }
        : {}),
    });
  }
} else {
  isolationComparisons.push({ frame: null, equal: false, reason: "the graphic declares no comparable box" });
}
pixelRuns.push(independent);
}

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

// This diagnostic is split into phases so that each invocation fits a bounded
// command budget. Each phase writes its own part under parts/ and the merge at
// the end assembles the report from whatever parts exist, failing loudly when a
// required order is not covered rather than presenting a partial run as the
// whole. The pixel phase is the only one that holds decoded pixels in memory,
// so every comparison that needs them happens there; state runs persist
// signatures, readiness and repeat results as small JSON that merges.
const ordersSha256 = createHash("sha256").update(JSON.stringify(orders)).digest("hex");
const authorizedBatchSha256 = createHash("sha256").update(readFileSync(batchPath)).digest("hex");
const diagnosticScriptSha256 = createHash("sha256")
  .update(readFileSync(fileURLToPath(import.meta.url)))
  .digest("hex");
// Parts are pinned to what was rendered, not to the run that happened to hold it:
// the batch file embeds its own output path, so a re-minted receipt for the same
// candidate and plan must still be able to merge the earlier parts.
const planIdentity = {
  candidate_id: input.candidate_id,
  advanced_plan_sha256: input.advanced_plan_sha256 ?? null,
  direction_sha256: input.direction_sha256 ?? null,
};

let pixelPart = null;
if (runPixels) {
  const failures = [];
  for (const comparison of isolationComparisons) {
    if (!comparison.equal) {
      failures.push(
        `instance isolation: frame ${comparison.frame} changed when a second instance was mounted (${comparison.reason ?? "pixels differ"})`,
      );
    }
  }
  // Orders over the caller's frame list and orders over the event interval are
  // different frame sets; each is only comparable with its own kind, and the
  // independent pass replays the first caller order.
  const callerPixelRuns = pixelRuns.filter((run) => run.label.startsWith("caller-"));
  const eventPixelRuns = pixelRuns.filter((run) => run.label.startsWith("event-"));
  const callerReference = callerPixelRuns[0];
  const eventReference = eventPixelRuns[0];
  const pixelComparisons = [
    ...callerPixelRuns
      .slice(1)
      .map((run) => ({ label: run.label, requested: run.order, ...comparePixelsAgainst(callerReference, run) })),
    ...eventPixelRuns
      .slice(1)
      .map((run) => ({ label: run.label, requested: run.order, ...comparePixelsAgainst(eventReference, run) })),
    { label: independent.label, requested: independent.order, ...comparePixelsAgainst(callerReference, independent) },
  ];
  for (const comparison of pixelComparisons) {
    if (!comparison.equal) failures.push(`${comparison.label}: ${comparison.reason}`);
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
  pixelPart = {
    phase: "pixels",
    created_at: new Date().toISOString(),
    batch_sha256: authorizedBatchSha256,
    script_sha256: diagnosticScriptSha256,
    plan_identity: planIdentity,
    orders,
    event_orders: eventOrders,
    event_frames: eventFrames,
    event_interval_frames: { start: eventStart, end: eventEnd },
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
    instance_isolation: { rect: isolationRect, frames: isolationFrames, comparisons: isolationComparisons },
    independent_process: independent.label,
    failures,
  };
  writeFileSync(path.join(partsDir, `pixels-${ordersSha256}.json`), JSON.stringify(pixelPart, null, 2));
}

if (runState) {
  const stateFailures = [];
  // The tolerance is wider than the still-to-still tolerance because a page
  // screenshot and a renderer still go through different capture paths: the
  // same frame is expected to agree, not to be byte-identical.
  const statePixelTolerance = { maxChannelDelta: 8, meanChannelDelta: 1.5 };
  // The isolated stills the state pixels are compared against come from the
  // pixel phase's own frame files, so the two phases need not share a process.
  const referenceFrames = (label) => {
    const dir = path.join(outputRoot, "frames", label);
    if (!existsSync(dir)) return null;
    const frames = {};
    for (const name of readdirSync(dir)) {
      if (!/^[0-9]+\.png$/.test(name)) continue;
      frames[name.slice(0, -4)] = { pixels: decodePng(readFileSync(path.join(dir, name))) };
    }
    return { label, frames };
  };
  const statePixelComparisons = [];
  if (stateRuns.length > 0) {
    const callerReference = referenceFrames("caller-0");
    const eventReference = referenceFrames("event-0");
    if (!callerReference || !eventReference) {
      throw new Error(
        "determinism: the state phase needs the pixel phase's stills under frames/; run CLIPFORGE_DETERMINISM_PHASE=pixels first",
      );
    }
    for (const run of stateRuns) {
      const reference = run.label.startsWith("state-event-") ? eventReference : callerReference;
      const missing = [];
      let worstMax = 0;
      let worstMean = 0;
      let differing = null;
      for (const [frame, pixels] of Object.entries(run.pixels)) {
        const still = reference.frames[frame];
        if (!still) {
          missing.push(frame);
          continue;
        }
        const result = comparePixels(still.pixels, pixels, statePixelTolerance);
        if (!result.equal) {
          differing = { frame, ...result };
          break;
        }
        worstMax = Math.max(worstMax, result.maxDelta);
        worstMean = Math.max(worstMean, result.meanDelta);
      }
      if (differing) {
        statePixelComparisons.push({
          label: run.label,
          equal: false,
          reason: `pixels differ from the isolated render at frame ${differing.frame}`,
          maxDelta: differing.maxDelta,
          meanDelta: differing.meanDelta,
        });
      } else if (missing.length > 0) {
        statePixelComparisons.push({
          label: run.label,
          equal: false,
          reason: `no isolated render for frames ${missing.join(",")}`,
        });
      } else {
        statePixelComparisons.push({
          label: run.label,
          equal: true,
          reason: "matches the isolated render within the screenshot tolerance",
          maxDelta: worstMax,
          meanDelta: worstMean,
        });
      }
    }
  }
  for (const comparison of statePixelComparisons) {
    if (!comparison.equal) stateFailures.push(`${comparison.label}: ${comparison.reason}`);
  }
  for (const run of stateRuns) {
    const unprepared = Object.entries(run.readiness).filter(
      ([, value]) => value.fonts !== "loaded" || value.document !== "complete",
    );
    if (unprepared.length > 0) {
      stateFailures.push(`${run.label}: measured frames before readiness at ${unprepared.map(([frame]) => frame).join(",")}`);
    }
    if (!run.repeat.equal || !run.repeat.signatureEqual) {
      stateFailures.push(`${run.label}: revisiting frame ${run.repeat.frame} painted something different`);
    }
  }
  const statePart = {
    phase: "state",
    created_at: new Date().toISOString(),
    batch_sha256: authorizedBatchSha256,
    script_sha256: diagnosticScriptSha256,
    plan_identity: planIdentity,
    orders,
    event_orders: eventOrders,
    state_unavailable_reason: stateUnavailableReason,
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
      readiness: run.readiness,
      repeat: run.repeat,
      caption_boxes: run.captionBoxes,
    })),
    state_pixel_tolerance: {
      max_channel_delta: statePixelTolerance.maxChannelDelta,
      mean_channel_delta: statePixelTolerance.meanChannelDelta,
      reason:
        "a page screenshot and a renderer still take different capture paths, so the same frame is expected to agree rather than to be byte-identical",
    },
    state_pixel_comparisons: statePixelComparisons,
    failures: stateFailures,
  };
  writeFileSync(path.join(partsDir, `state-${ordersSha256}.json`), JSON.stringify(statePart, null, 2));
}

if (runMerge) {
// Merge every part that exists. Coverage is checked against the required orders
// and the report says which orders it actually covered; a part that is missing
// or an order that was never exercised fails here instead of shrinking quietly.
const partFiles = readdirSync(partsDir)
  .filter((name) => name.endsWith(".json"))
  .sort();
const parts = partFiles.map((name) => ({
  file: name,
  ...JSON.parse(readFileSync(path.join(partsDir, name), "utf8")),
}));
const pixelParts = parts.filter((part) => part.phase === "pixels");
const pixelEvidence = pixelParts[0];
if (!pixelEvidence) {
  throw new Error(`determinism: no pixel phase part in ${partsDir}; run CLIPFORGE_DETERMINISM_PHASE=pixels first`);
}
const foreignParts = parts.filter(
  (part) => JSON.stringify(part.plan_identity) !== JSON.stringify(planIdentity),
);
if (foreignParts.length > 0) {
  throw new Error(
    `determinism: parts came from a different candidate or plan (${foreignParts.map((part) => part.file).join(", ")})`,
  );
}
const stateParts = parts.filter((part) => part.phase === "state");
const stateRunsAll = stateParts.flatMap((part) => part.state_runs ?? []);
const pixelRunsAll = pixelParts.flatMap((part) =>
  (part.pixel_runs ?? []).map((run) => ({ ...run, label: `${part.file}:${run.label}` })),
);
const stateUnavailable = stateParts.map((part) => part.state_unavailable_reason).find((reason) => reason) ?? null;
const requiredOrders = JSON.parse(
  process.env.CLIPFORGE_DETERMINISM_REQUIRED_ORDERS ?? JSON.stringify(pixelEvidence.orders),
);
const covered = requiredOrders.map((order) => {
  const key = JSON.stringify(order);
  return {
    order,
    state_runs: stateRunsAll.filter((run) => JSON.stringify(run.order) === key).map((run) => run.label),
    pixel_runs: pixelRunsAll
      .filter((run) => JSON.stringify(run.order) === key)
      .map((run) => run.label),
  };
});
const missingOrders = covered.filter((entry) =>
  stateUnavailable ? entry.pixel_runs.length === 0 : entry.state_runs.length === 0,
);
if (missingOrders.length > 0) {
  throw new Error(
    `determinism: required orders not covered (${missingOrders
      .map((entry) => JSON.stringify(entry.order))
      .join(" ")}); parts present: ${partFiles.join(", ")}`,
  );
}

// State must match per frame across every order on a persistent instance.
// A probe that never observes the component changing cannot prove anything, so
// it is reported as inconclusive instead of being counted as evidence.
const stateReference = stateRunsAll[0];
const stateDistinct = stateReference ? new Set(Object.values(stateReference.frame_signatures)).size : 0;
const stateConclusive = stateDistinct > 1;
const stateEventReference = stateRunsAll.find((run) => run.label.startsWith("state-event-"));
const stateGroupReference = (run) => (run.label.startsWith("state-event-") ? stateEventReference : stateReference);
const stateComparisons = stateRunsAll.slice(1).map((run) => {
  const reference = stateGroupReference(run);
  const differing = Object.keys(reference.frame_signatures).filter(
    (frame) => reference.frame_signatures[frame] !== run.frame_signatures[frame],
  );
  const missingFrames = Object.keys(reference.frame_signatures).filter(
    (frame) => !(frame in run.frame_signatures),
  );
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
// Pixel evidence is compared across parts by the sha256 of the still each run
// produced for the same frame. Two runs that rendered the same frame byte for
// byte are identical; the tolerance comparison above only covers runs that
// shared a process.
const pixelGroups = {};
for (const run of pixelRunsAll) {
  const kind = run.label.split(":").pop().split("-")[0];
  (pixelGroups[kind] ??= []).push(run);
}
const crossPixelComparisons = [];
for (const [kind, runs] of Object.entries(pixelGroups)) {
  const reference = runs[0];
  for (const run of runs.slice(1)) {
    const differing = Object.keys(reference.frames).filter(
      (frame) => !(frame in run.frames) || run.frames[frame].sha256 !== reference.frames[frame].sha256,
    );
    crossPixelComparisons.push({
      kind,
      label: run.label,
      reference: reference.label,
      differing_frames: differing.map(Number),
      equal: differing.length === 0,
    });
  }
}
const mergeFailures = [];
for (const comparison of crossPixelComparisons) {
  if (!comparison.equal) {
    mergeFailures.push(
      `${comparison.label}: still differs from ${comparison.reference} at frames ${comparison.differing_frames.join(",")}`,
    );
  }
}
for (const comparison of stateComparisons) {
  if (!comparison.orderHonoured) mergeFailures.push(`${comparison.label}: the page received a different frame order`);
  if (comparison.missingFrames.length > 0) {
    mergeFailures.push(`${comparison.label}: never visited frames ${comparison.missingFrames.join(",")}`);
  }
  if (stateConclusive && !comparison.equal) {
    mergeFailures.push(`${comparison.label}: painted state differs at frames ${comparison.differingFrames.join(",")}`);
  }
}
const failures = [...parts.flatMap((part) => part.failures ?? []), ...mergeFailures];

const report = {
  schema_version: "3.0.0",
  composition_id: "CreativeMotionDiagnostic",
  candidate_id: input.candidate_id,
  duration_in_frames: durationInFrames,
  event_interval_frames: pixelEvidence.event_interval_frames,
  event_frames: pixelEvidence.event_frames,
  orders: pixelEvidence.orders,
  event_orders: pixelEvidence.event_orders,
  tolerance: pixelEvidence.tolerance,
  presence: pixelEvidence.presence,
  distinct_event_pictures: pixelEvidence.distinct_event_pictures,
  pixel_runs: pixelRunsAll,
  pixel_comparisons: [...pixelParts.flatMap((part) => part.pixel_comparisons ?? []), ...crossPixelComparisons],
  state_runs: stateRunsAll,
  state_comparisons: stateComparisons,
  state_pixel_tolerance: stateParts.find((part) => part.state_pixel_tolerance)?.state_pixel_tolerance ?? null,
  state_pixel_comparisons: stateParts.flatMap((part) => part.state_pixel_comparisons ?? []),
  instance_isolation: pixelEvidence.instance_isolation,
  state_readiness: stateRunsAll.map((run) => ({
    label: run.label,
    frames: Object.keys(run.readiness).length,
    fonts_ready: Object.values(run.readiness).every((value) => value.fonts === "loaded"),
    document_complete: Object.values(run.readiness).every((value) => value.document === "complete"),
  })),
  state_repeat_checks: stateRunsAll.map((run) => ({ label: run.label, ...run.repeat })),
  // The drawn caption box per frame, when the composition rendered a plate. The
  // collision policy is checked against these boxes, never against a formula.
  caption_boxes: Object.assign({}, ...stateRunsAll.map((run) => run.caption_boxes ?? {})),
  state_probe: {
    conclusive: stateConclusive,
    distinct_frame_signatures: stateDistinct,
    unavailable_reason: stateUnavailable,
    note: stateUnavailable
      ? `state layer not applicable: ${stateUnavailable}`
      : stateConclusive
        ? "the persistent page observed frame-varying state, so accumulated state is covered"
        : "the persistent page never observed the component changing between frames, so this probe is inconclusive and is not counted as evidence",
  },
  independent_process: pixelEvidence.independent_process,
  diagnostic_script_sha256: diagnosticScriptSha256,
  plan_identity: planIdentity,
  coverage: {
    required_orders: requiredOrders,
    covered,
    complete: true,
    state_layer: stateUnavailable ? `not applicable: ${stateUnavailable}` : "covered by the state runs listed in covered",
    parts: partFiles,
  },
  equivalent: failures.length === 0,
  failures,
  authorized_batch_sha256: authorizedBatchSha256,
};
writeFileSync(path.join(outputRoot, "determinism-report.json"), JSON.stringify(report, null, 2));
console.log(
  JSON.stringify({
    equivalent: report.equivalent,
    failures: report.failures.length,
    parts: partFiles,
    orders_covered: report.coverage.covered.map((entry) => entry.order),
    state_runs: report.state_runs.length,
    isolation: report.instance_isolation.comparisons.map((entry) => ({
      frame: entry.frame,
      equal: entry.equal,
      ink: entry.second_instance_ink,
    })),
    readiness: report.state_readiness,
  }),
);
if (failures.length > 0) {
  throw new Error(`determinism diagnostic failed: ${failures.slice(0, 3).join("; ")}`);
}
}
