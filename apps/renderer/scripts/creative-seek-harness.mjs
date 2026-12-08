/**
 * Persistent-page frame-seeking harness.
 *
 * `renderFrames({frames})` sorts its frame list inside `validateSelectedFrames`,
 * so it can never exercise an out-of-order request. This harness keeps one
 * browser page and one mounted component instance alive and seeks it frame by
 * frame in whatever order the caller asks for, which is the only way to catch
 * state accumulated between frame requests.
 *
 * It records the geometry and visibility the component actually paints for each
 * requested frame (from `[data-creative-diagnostic]`), plus the frame requests
 * the page really received. Pixel evidence comes from `renderStill`, which
 * returns a real decoded image per requested frame.
 */

import { openBrowser } from "@remotion/renderer";

const READY_TIMEOUT_MS = 90_000;

async function waitForReady(page) {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  for (;;) {
    const state = await page.evaluate(() => ({
      ready: window.remotion_renderReady === true,
      cancelled: typeof window.remotion_cancelledError === "string" ? window.remotion_cancelledError : null,
    }));
    if (state.cancelled) {
      throw new Error(`determinism: page cancelled the render: ${state.cancelled.split("\n")[0]}`);
    }
    if (state.ready) return;
    if (Date.now() > deadline) throw new Error("determinism: page never became render-ready");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

export async function openSeekPage({
  serveUrl,
  composition,
  inputProps,
  browserExecutable,
  chromiumOptions = { gl: "swangle" },
  browserInstance,
}) {
  const browser = browserInstance ?? (await openBrowser("chrome", { browserExecutable, chromiumOptions }));
  const page = await browser.newPage({
    context: null,
    logLevel: "error",
    indent: false,
    pageIndex: 0,
    onBrowserLog: () => undefined,
    onLog: () => undefined,
  });
  await page.setViewport({ width: composition.width, height: composition.height, deviceScaleFactor: 1 });
  const serializedProps = JSON.stringify(inputProps ?? {});
  await page.evaluateOnNewDocument(
    (props, timeout) => {
      window.remotion_puppeteerTimeout = timeout;
      window.remotion_isMainTab = true;
      window.remotion_mediaCacheSizeInBytes = null;
      window.remotion_initialMemoryAvailable = null;
      window.remotion_sampleRate = null;
      if (window.process === undefined) window.process = {};
      if (window.process.env === undefined) window.process.env = {};
      window.process.env.NODE_ENV = "production";
      window.remotion_broadcastChannel = new BroadcastChannel("remotion-video-frame-extraction");
      window.remotion_inputProps = props;
      window.remotion_initialFrame = 0;
      window.remotion_attempt = 1;
      window.remotion_proxyPort = null;
      window.remotion_audioEnabled = false;
      window.remotion_videoEnabled = true;
      window.remotion_logLevel = "error";
      window.remotion_envVariables = "{}";
    },
    serializedProps,
    READY_TIMEOUT_MS,
  );
  // `bundle()` returns a directory; the page needs a navigable URL.
  const target =
    serveUrl.startsWith("http://") || serveUrl.startsWith("https://") || serveUrl.startsWith("file://")
      ? serveUrl
      : serveUrl.endsWith(".html")
        ? `file://${serveUrl}`
        : `file://${serveUrl.replace(/\/+$/, "")}/index.html`;
  await page.goto({ url: target, timeout: READY_TIMEOUT_MS });
  await page.evaluate(
    (config, props) => {
      window.remotion_setBundleMode({
        type: "composition",
        compositionName: config.id,
        serializedResolvedPropsWithSchema: props,
        compositionDurationInFrames: config.durationInFrames,
        compositionFps: config.fps,
        compositionHeight: config.height,
        compositionWidth: config.width,
        compositionDefaultCodec: config.defaultCodec,
        compositionDefaultOutName: config.defaultOutName,
        compositionDefaultVideoImageFormat: config.defaultVideoImageFormat,
        compositionDefaultPixelFormat: config.defaultPixelFormat,
        compositionDefaultProResProfile: config.defaultProResProfile,
        compositionDefaultSampleRate: config.defaultSampleRate,
      });
    },
    composition,
    serializedProps,
  );
  await waitForReady(page);
  // The composition installs `window.remotion_setFrame` when it mounts, so the
  // request log is installed after the first ready state, not before it.
  await page.evaluate(() => {
    window.__creativeSeekLog = [];
    const original = window.remotion_setFrame;
    if (typeof original !== "function") throw new Error("determinism: the page exposes no frame-seeking API");
    window.remotion_setFrame = (...args) => {
      window.__creativeSeekLog.push(args[0]);
      return original(...args);
    };
  });

  const seek = async (frame) => {
    await waitForReady(page);
    // The page keys its frame state by composition id. Remotion's own
    // renderer passes `composition.id` here (see @remotion/renderer
    // render-still.js and render-frame-with-option-to-reject.js); passing the
    // composition object keys the state under "[object Object]" and the
    // mounted composition never changes frame.
    await page.evaluate(
      (target, compositionId, attempt) => window.remotion_setFrame(target, compositionId, attempt),
      frame,
      composition.id,
      1,
    );
    await waitForReady(page);
    await page.evaluateHandle(() => document.fonts.ready);
    // Let React commit the new frame before the DOM is measured.
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(null)))),
    );
    return page.evaluate(() => {
      const root = document.querySelector('[data-creative-diagnostic="root"]');
      const describe = (element) => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return [
          element.tagName,
          Math.round(rect.x * 100) / 100,
          Math.round(rect.y * 100) / 100,
          Math.round(rect.width * 100) / 100,
          Math.round(rect.height * 100) / 100,
          style.opacity,
          style.transform === "none" ? "" : style.transform,
        ].join("|");
      };
      // The plate publishes the box it actually drew, because a body caption is
      // bottom-pinned and its font is shrunk to fit: the declared caption y and
      // any formula over fontSize are estimates, the drawn rect is not.
      const captionBoxes = Array.from(document.querySelectorAll("[data-caption-box]")).flatMap(
        (element) => {
          try {
            const parsed = JSON.parse(element.getAttribute("data-caption-box") ?? "null");
            return parsed && Number.isFinite(parsed.top) ? [parsed] : [];
          } catch {
            return [];
          }
        },
      );
      // Caption fit: every caption text element is measured against the region its layout
      // declares for it. A layout that draws its caption outside that region, or that lets the
      // text overflow its own box, shows up here as numbers rather than as a reviewer's glance.
      const declaredRegions = (window.remotion_inputProps && JSON.parse(window.remotion_inputProps).captionRegions) || [];
      const captionFit = Array.from(document.querySelectorAll("[data-caption-text]")).map((element) => {
        const text = element.getBoundingClientRect();
        const id = element.getAttribute("data-caption-text") ?? "";
        const declared = declaredRegions.find((entry) => entry.id === id) ?? null;
        const region = declared
          ? { left: declared.left, top: declared.top, width: declared.width, height: declared.height,
              right: declared.left + declared.width, bottom: declared.top + declared.height }
          : null;
        const style = getComputedStyle(element);
        const lineHeight = Number.parseFloat(style.lineHeight) || 0;
        return {
          id,
          text_rect: { left: text.left, top: text.top, width: text.width, height: text.height },
          region_rect: region ? { left: region.left, top: region.top, width: region.width, height: region.height } : null,
          declared_region: declared,
          overflow: region
            ? {
                left: Math.max(0, region.left - text.left),
                right: Math.max(0, text.right - region.right),
                top: Math.max(0, region.top - text.top),
                bottom: Math.max(0, text.bottom - region.bottom),
              }
            : null,
          lines: lineHeight > 0 ? Math.round(text.height / lineHeight) : null,
          overflow_style: style.overflow,
          scroll_overflow_x: Math.max(0, element.scrollWidth - element.clientWidth),
          scroll_overflow_y: Math.max(0, element.scrollHeight - element.clientHeight),
          font_size: style.fontSize,
        };
      });
      // Obstacles: everything the layout marks as drawn scene - a block face, a leader, a glyph, a
      // node label. A caption that lands on one is a defect whether or not it stays inside its
      // declared region, which is what the region check alone could not see.
      const obstacles = Array.from(document.querySelectorAll("[data-obstacle]"))
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return {
            id: element.getAttribute("data-obstacle") || "",
            left: rect.left,
            top: rect.top,
            right: rect.right,
            bottom: rect.bottom,
          };
        })
        .filter((entry) => entry.right > entry.left && entry.bottom > entry.top);
      // Labels are obstacles too, and they are subjects of their own: a label that lands on a block
      // face, a leader, the spine or another label is the same defect a caption on the artwork is.
      const labels = Array.from(document.querySelectorAll("[data-label]")).map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          id: element.getAttribute("data-label") || "",
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
        };
      });
      // Leaders must all be the same length: a diagram whose leaders vary from 40 to 400 px is
      // reading as a legend. Measured here so the claim is checked, not assumed from a constant.
      const leaderLengths = Array.from(document.querySelectorAll("[data-obstacle]"))
        .filter((element) => (element.getAttribute("data-obstacle") || "").startsWith("leader-"))
        .map((element) => {
          const box = element.getBoundingClientRect();
          return Math.round(Math.hypot(box.width, box.height) * 10) / 10;
        });
      const labelCollisions = [];
      const intersects = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      for (const label of labels) {
        for (const obstacle of obstacles) {
          if (obstacle.id === label.id) continue;
          if (intersects(label, obstacle)) {
            labelCollisions.push({ label: label.id, against: obstacle.id, kind: "obstacle" });
          }
        }
        for (const other of labels) {
          if (other.id === label.id) continue;
          if (intersects(label, other)) {
            labelCollisions.push({ label: label.id, against: other.id, kind: "label" });
          }
        }
      }
      for (const caption of captionFit) {
        const rect = caption.text_rect;
        const right = rect.left + rect.width;
        const bottom = rect.top + rect.height;
        let hit = null;
        let nearest = "";
        let clearance = Number.POSITIVE_INFINITY;
        for (const obstacle of obstacles) {
          const dx = Math.max(obstacle.left - right, rect.left - obstacle.right, 0);
          const dy = Math.max(obstacle.top - bottom, rect.top - obstacle.bottom, 0);
          if (dx === 0 && dy === 0) {
            hit = { id: obstacle.id, obstacle: { left: obstacle.left, top: obstacle.top, right: obstacle.right, bottom: obstacle.bottom } };
            break;
          }
          const distance = Math.max(dx, dy);
          if (distance < clearance) {
            clearance = distance;
            nearest = obstacle.id;
          }
        }
        caption.obstacle_nearest = nearest;
        caption.obstacle_hit = hit;
        caption.obstacle_clearance = Number.isFinite(clearance) ? Math.round(clearance * 10) / 10 : null;
        caption.obstacles_measured = obstacles.length;
      }
      if (!root) {
        // A composition without a diagnostic root still has captions to measure.
        return { present: false, caption_fit: captionFit, label_collisions: labelCollisions };
      }
      return {
        present: true,
        caption_fit: captionFit,
        label_collisions: labelCollisions,
        leader_lengths: leaderLengths,
        signature: [root, ...Array.from(root.querySelectorAll("*"))].map(describe).join("\n"),
        text: (root.innerText ?? "").slice(0, 200),
        caption_boxes: captionBoxes,
        // Readiness is recorded, not only awaited: a frame measured before the document and its
        // faces settled is not evidence about the frame the renderer paints.
        readiness: {
          fonts: typeof document.fonts === "undefined" ? "unsupported" : document.fonts.status,
          document: document.readyState,
        },
      };
    });
  };

  const executedOrder = () => page.evaluate(() => [...(window.__creativeSeekLog ?? [])]);

  // Pixels are the evidence a procedural Canvas or WebGL component leaves; a DOM
  // signature cannot see them. The capture happens on the same mounted instance
  // the seeks drive, so accumulated state shows up in the picture itself. The
  // page object has no screenshot method of its own, so this goes through the
  // CDP session the page already holds.
  const capture = async () => {
    // Mirrors @remotion/renderer's own screenshot task: the CDP command answers with
    // `{ value: { data } }`, and the clip is what makes the capture the composition size
    // rather than whatever the viewport happens to be.
    const client = page._client();
    const { value } = await client.send("Page.captureScreenshot", {
      format: "png",
      clip: { x: 0, y: 0, width: composition.width, height: composition.height, scale: 1 },
      captureBeyondViewport: true,
      optimizeForSpeed: true,
      fromSurface: true,
    });
    return Buffer.from(value.data, "base64");
  };

  const close = async () => {
    await page.close();
    if (!browserInstance) await browser.close({ silent: true });
  };

  return { seek, executedOrder, capture, close, browser };
}
