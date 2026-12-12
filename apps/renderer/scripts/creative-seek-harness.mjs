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
// A page that never settles is worse than one that throws: it burns the window silently and reports
// nothing. So the wait is bounded by a budget of its own, and when it runs out the error names the
// page, what it was drawing and the last state it reported, because "never became ready" with no page
// in it sends the next person to the wrong file.
const SETTLE_BUDGET_MS = Number(process.env.CLIPFORGE_PAGE_SETTLE_MS ?? 20_000);

async function waitForReady(page, label = "page", budgetMs = SETTLE_BUDGET_MS) {
  const deadline = Date.now() + Math.min(budgetMs, READY_TIMEOUT_MS);
  let last = { ready: false, cancelled: null, error: null };
  for (;;) {
    last = await page.evaluate(() => ({
      ready: window.remotion_renderReady === true,
      cancelled: typeof window.remotion_cancelledError === "string" ? window.remotion_cancelledError : null,
      error: typeof window.__clipforgePageError === "string" ? window.__clipforgePageError : null,
    }));
    if (last.cancelled) {
      throw new Error(`determinism: page cancelled the render (${label}): ${last.cancelled.split("\n")[0]}`);
    }
    if (last.ready) return;
    if (Date.now() > deadline) {
      throw new Error(
        `determinism: page never became render-ready within ${Math.round(Math.min(budgetMs, READY_TIMEOUT_MS) / 1000)}s (${label}); ` +
          `last state ready=${String(last.ready)} error=${last.error ?? "none"}. ` +
          "A page that hangs has told you nothing: raise CLIPFORGE_PAGE_SETTLE_MS only after finding what it is waiting for.",
      );
    }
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
  // A composition that refuses its own layout throws, and that throw used to reach the report as an
  // empty scene with no reason attached: "the composition reported no drawn scene to measure" tells an
  // operator nothing about which number broke. Every page error and every error-level console message
  // is kept here and handed to the measure, which reports the text as the refusal. A round whose whole
  // argument is that a measurement has to be able to fail usefully cannot leave its loudest failure
  // silent.
  const errors = [];
  try {
    page.on?.("pageerror", (error) => errors.push(String(error?.message ?? error)));
    page.on?.("console", (message) => {
      const type = typeof message?.type === "function" ? message.type() : message?.type;
      if (type === "error") errors.push(String(message?.text?.() ?? message?.text ?? message));
    });
  } catch {
    // The seek still works without the handlers; the report simply has no refusal text to carry.
  }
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
  await waitForReady(page, `${composition.id} ${JSON.stringify(inputProps ?? {})}`.slice(0, 160));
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
      // The widest empty strip the language itself allows between two of its elements, published by the
      // composition (MAX_EMPTY_STRIP in tokens.ts). Read here, not inferred: a share of the band is a
      // number about the frame, and it fired on iso's staircase step while never firing on a frame that
      // was 60 percent empty at the foot. A language that publishes nothing comes back as null and is
      // reported as a violation by the measure, never defaulted to a guess.
      // A composition that refuses its own layout publishes the reason it refused, so a film that draws
      // nothing reports why instead of only that it drew nothing.
      const refusalText = document.querySelector("[data-refusal]")?.getAttribute("data-refusal") ?? null;
      const maxEmptyStrip = (() => {
        const element = document.querySelector("[data-max-empty-strip]");
        const value = element ? Number(element.getAttribute("data-max-empty-strip")) : Number.NaN;
        return Number.isFinite(value) ? value : null;
      })();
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
      const captionElements = [];
      const captionFit = Array.from(document.querySelectorAll("[data-caption-text]")).map((element) => {
        captionElements.push(element);
        const text = element.getBoundingClientRect();
        const id = element.getAttribute("data-caption-text") ?? "";
        const declared = declaredRegions.find((entry) => entry.id === id) ?? null;
        const region = declared
          ? { left: declared.left, top: declared.top, width: declared.width, height: declared.height,
              right: declared.left + declared.width, bottom: declared.top + declared.height }
          : null;
        const style = getComputedStyle(element);
        const lineHeight = Number.parseFloat(style.lineHeight) || 0;
        // A box is not its ink: the span that carries a caption is display:block, so its rect is the
        // full column width whatever the words do, and a short line reads as a full row. The line
        // rects of a range over the element's contents are the ink, so a measure that claims to
        // judge text (row width, row baseline) has the drawn thing to judge.
        const inkRange = document.createRange();
        inkRange.selectNodeContents(element);
        const inkLines = Array.from(inkRange.getClientRects())
          .filter((rect) => rect.width > 0 && rect.height > 0)
          .map((rect) => ({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }));
        const ink = inkLines.reduce(
          (box, rect) => ({ left: Math.min(box.left, rect.left), top: Math.min(box.top, rect.top), right: Math.max(box.right, rect.right), bottom: Math.max(box.bottom, rect.bottom) }),
          { left: Number.POSITIVE_INFINITY, top: Number.POSITIVE_INFINITY, right: Number.NEGATIVE_INFINITY, bottom: Number.NEGATIVE_INFINITY },
        );
        // Cap height, measured from the type this element actually draws: the ascent of a capital
        // (or of alif in Arabic, which has no capitals) at the computed font. The separation floor
        // between two elements is the cap height of the smaller of the two, so it is read per
        // language from the type rather than inherited from the frame margin.
        const capHeight = (() => {
          try {
            const canvas = document.createElement("canvas");
            const context = canvas.getContext("2d");
            if (!context) return null;
            context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
            const latin = context.measureText("H").actualBoundingBoxAscent || 0;
            const arabic = context.measureText("\u0627").actualBoundingBoxAscent || 0;
            const tallest = Math.max(latin, arabic);
            return tallest > 0 ? Math.round(tallest * 10) / 10 : null;
          } catch {
            return null;
          }
        })();
        return {
          id,
          cap_height: capHeight,
          // Which sentence is painted, not only where the box is. A reading-time check needs the
          // text itself, and four of the six languages paint all their sentences through one
          // caption element, so the box alone cannot say which sentence a frame is showing.
          text: (element.innerText ?? element.textContent ?? "").trim(),
          text_rect: { left: text.left, top: text.top, width: text.width, height: text.height },
          ink_rect: inkLines.length > 0
            ? { left: ink.left, top: ink.top, right: ink.right, bottom: ink.bottom, width: ink.right - ink.left, height: ink.bottom - ink.top }
            : null,
          ink_lines: inkLines.length,
          // The rects themselves, not only how many: a caption's last line is judged against the
          // lane it wraps in, and that needs the drawn width of the line, not a count of fragments.
          line_rects: inkLines.map((rect) => ({
            left: Math.round(rect.left * 10) / 10,
            top: Math.round(rect.top * 10) / 10,
            right: Math.round(rect.right * 10) / 10,
            bottom: Math.round(rect.bottom * 10) / 10,
          })),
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
      // An element that is not drawn is neither an obstacle nor part of the scene: opacity, visibility
      // and display all decide that, and they can be set on an ancestor. Measuring the DOM instead
      // of the frame is how a bare title frame reported a box 1558 px down the page.
      const isDrawn = (element) => {
        if (element.getClientRects().length === 0) return false;
        for (let node = element; node && node !== document.body; node = node.parentElement) {
          const style = getComputedStyle(node);
          if (style.display === "none") return false;
          if (style.visibility === "hidden" || style.visibility === "collapse") return false;
          if (Number.parseFloat(style.opacity) < 0.01) return false;
        }
        return true;
      };
      // A polyline's bounding box is not the line. An L-shaped run from x 675 down to y 714 and
      // back left has a box that covers the whole corner it never draws, so a label sitting in that
      // corner read as a collision on 121 frames while the drawn segments were clear of it. Drawn
      // SVG geometry is sampled along its own length instead, and the sample points are what the
      // collision test uses. Coordinates are mapped through the element's screen matrix, so a
      // scaled or offset viewBox cannot quietly move the samples.
      const pathSamples = (element) => {
        try {
          if (typeof element.getTotalLength !== "function" || typeof element.getPointAtLength !== "function") return null;
          const total = element.getTotalLength();
          if (!Number.isFinite(total) || total <= 0) return null;
          const matrix = element.getScreenCTM();
          if (!matrix) return null;
          const step = 2;
          const points = [];
          for (let distance = 0; distance <= total; distance += step) {
            const point = element.getPointAtLength(distance);
            points.push([point.x * matrix.a + point.y * matrix.c + matrix.e, point.x * matrix.b + point.y * matrix.d + matrix.f]);
          }
          const last = element.getPointAtLength(total);
          points.push([last.x * matrix.a + last.y * matrix.c + matrix.e, last.x * matrix.b + last.y * matrix.d + matrix.f]);
          return points;
        } catch {
          return null;
        }
      };
      // An obstacle's footprint is the ink it paints, not the box that holds it. A drawing can paint
      // outside its own element: whiteboard's glyph was fitted to its zone by shrinking the div while the
      // svg inside kept its unscaled height, so the bar's ink ran 44 px below its box and the card's
      // label was drawn across it - and every box-based check passed, because the boxes touched at an
      // edge and the ink did not. The svg's own bounding box, mapped through its screen matrix, is
      // unioned with the element's rect so the check sees what a reader sees.
      const svgInk = (element) => {
        const svg = element.querySelector ? element.querySelector("svg") : null;
        if (!svg) return null;
        try {
          const box = svg.getBBox();
          const matrix = svg.getScreenCTM();
          if (!matrix || !(box.width > 0) || !(box.height > 0)) return null;
          const corners = [
            [box.x, box.y],
            [box.x + box.width, box.y],
            [box.x, box.y + box.height],
            [box.x + box.width, box.y + box.height],
          ].map(([x, y]) => [x * matrix.a + y * matrix.c + matrix.e, x * matrix.b + y * matrix.d + matrix.f]);
          return {
            left: Math.min(...corners.map(([x]) => x)),
            right: Math.max(...corners.map(([x]) => x)),
            top: Math.min(...corners.map(([, y]) => y)),
            bottom: Math.max(...corners.map(([, y]) => y)),
          };
        } catch {
          return null;
        }
      };
      const obstacles = Array.from(document.querySelectorAll("[data-obstacle]"))
        .filter(isDrawn)
        .map((element) => {
          const rect = element.getBoundingClientRect();
          const ink = svgInk(element);
          const box = ink
            ? {
                left: Math.min(rect.left, ink.left),
                top: Math.min(rect.top, ink.top),
                right: Math.max(rect.right, ink.right),
                bottom: Math.max(rect.bottom, ink.bottom),
              }
            : rect;
          // The obstacle ancestors of this element. A row that publishes an id and the number inside
          // it are both obstacles, and one is drawn inside the other: without this, every pair of a
          // row and its own child reads as an overlap. The overlap check compares objects that are
          // drawn beside each other, not the boxes a layout nests.
          const ancestorIds = [];
          for (let node = element.parentElement; node; node = node.parentElement) {
            const ancestorId = node.getAttribute && node.getAttribute("data-obstacle");
            if (ancestorId) ancestorIds.push(ancestorId);
          }
          return {
            id: element.getAttribute("data-obstacle") || "",
            ancestors: ancestorIds,
            element,
            left: box.left,
            top: box.top,
            right: box.right,
            bottom: box.bottom,
            element_rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
            points: pathSamples(element),
          };
        })
        .filter((entry) => entry.right > entry.left && entry.bottom > entry.top);
      // Labels are obstacles too, and they are subjects of their own: a label that lands on a block
      // face, a leader, the spine or another label is the same defect a caption on the artwork is.
      // A label's footprint is its ink, not its container. A short centred word in a plate-wide box
      // carries a box the width of the plate, so a line entering the plate reads as "inside the
      // label" without touching a glyph. The Range over the label's contents gives the text's own
      // rects, and their union is what the label occupies.
      const inkRect = (element) => {
        const box = element.getBoundingClientRect();
        try {
          const range = document.createRange();
          range.selectNodeContents(element);
          const rects = Array.from(range.getClientRects()).filter((rect) => rect.width > 0 && rect.height > 0);
          if (rects.length === 0) return box;
          return rects.reduce(
            (union, rect) => ({
              left: Math.min(union.left, rect.left),
              top: Math.min(union.top, rect.top),
              right: Math.max(union.right, rect.right),
              bottom: Math.max(union.bottom, rect.bottom),
            }),
            { left: Number.POSITIVE_INFINITY, top: Number.POSITIVE_INFINITY, right: Number.NEGATIVE_INFINITY, bottom: Number.NEGATIVE_INFINITY },
          );
        } catch {
          return box;
        }
      };
      // A frame that shows one fact twice must derive both renderings from one value, so the harness
      // reads both texts and the measure compares their numerals instead of trusting either alone.
      const glyphs = Array.from(document.querySelectorAll("[data-obstacle^='glyph-']")).filter(isDrawn).map((element) => {
        const svg = element.querySelector("svg");
        const viewBox = svg ? (svg.getAttribute("viewBox") || "").trim().split(/\s+/).map(Number) : [];
        // The box as it was given, not as it was drawn: whiteboard tilts its glyph 1.2 degrees, and a
        // rotated bounding box reads about 3 percent larger than the box the layout handed out, which
        // is enough to make a correct glyph look like it reserves height it does not.
        return {
          id: element.getAttribute("data-obstacle") || "",
          width: Math.round(element.offsetWidth * 10) / 10,
          height: Math.round(element.offsetHeight * 10) / 10,
          // Two boxes, two questions. The allocation is what the layout handed out, untransformed,
          // and it is what the ink band's height is derived from, so the reserve gate compares that.
          // The footprint is what the eye sees and what can cross into a neighbour, so containment
          // and collision compare that. Mixing them was how a 1.2 degree tilt manufactured 2.2 px of
          // phantom reserve on a glyph whose height is exact.
          // The ink band is what the glyph's own units say it draws; the box is what it was given.
          footprint: (() => {
            const rect = element.getBoundingClientRect();
            return { width: Math.round(rect.width * 10) / 10, height: Math.round(rect.height * 10) / 10 };
          })(),
          bandHeight: viewBox.length === 4 && Number.isFinite(viewBox[3]) ? viewBox[3] : null,
          viewBox: svg ? svg.getAttribute("viewBox") : null,
        };
      });
      const dimensions = Array.from(document.querySelectorAll("[data-dimension]")).filter(isDrawn).map((element) => ({
        id: element.getAttribute("data-dimension") || "",
        text: (element.textContent || "").trim(),
      }));
      const labels = Array.from(document.querySelectorAll("[data-label]")).filter(isDrawn).map((element) => {
        const rect = inkRect(element);
        const elementRect = element.getBoundingClientRect();
        // The box a label was given, where its language declares one. Without a declaration there is
        // nothing for an ink check to compare against, and the honest answer is null rather than the
        // rendered rect: a rect that grew to hold its ink agrees with it by construction.
        const declaredWidth = Number(element.getAttribute("data-label-box-width") ?? NaN);
        const declaredHeight = Number(element.getAttribute("data-label-box-height") ?? NaN);
        return {
          id: element.getAttribute("data-label") || "",
          text: (element.textContent || "").trim(),
          box: {
            left: Math.round(elementRect.left * 10) / 10,
            top: Math.round(elementRect.top * 10) / 10,
            right: Math.round(elementRect.right * 10) / 10,
            bottom: Math.round(elementRect.bottom * 10) / 10,
          },
          declared: Number.isFinite(declaredWidth) && Number.isFinite(declaredHeight)
            ? { width: declaredWidth, height: declaredHeight }
            : null,
          // A label that belongs inside a drawn frame names it, so the frame it lives in is not a
          // collision. The rule is general: the owner is declared, not inferred from geometry.
          owners: (element.getAttribute("data-label-owner") || "").split(",").map((entry) => entry.trim()).filter(Boolean),
          element,
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
        };
      });
      // Leaders must all be the same length: a diagram whose leaders vary from 40 to 400 px is
      // reading as a legend. Measured here so the claim is checked, not assumed from a constant.
      // Read from the same obstacle sweep that the collision check uses, so a leader that is an
      // obstacle is a leader that gets measured. A separate query returned nothing while the
      // obstacle list held the same ids, which is the kind of split a gate must not have.
      const leaderLengths = obstacles
        .filter((entry) => entry.id.startsWith("leader-"))
        .map((entry) => Math.round(Math.hypot(entry.right - entry.left, entry.bottom - entry.top) * 10) / 10);
      const labelCollisions = [];
      // Boxes that touch at an edge are adjacent, not overlapping: a line that ends exactly where
      // the ink begins is the composition working, so the test needs more than a boundary contact.
      const TOUCH = 2;
      const intersects = (a, b) =>
        a.left < b.right - TOUCH && b.left < a.right - TOUCH && a.top < b.bottom - TOUCH && b.top < a.bottom - TOUCH;
      // The same test against what an element actually draws: any sample of the path inside the box.
      const pathHits = (obstacle, box) => {
        if (!obstacle.points) return null;
        for (const [x, y] of obstacle.points) {
          if (x > box.left + TOUCH && x < box.right - TOUCH && y > box.top + TOUCH && y < box.bottom - TOUCH) {
            return { x: Math.round(x), y: Math.round(y) };
          }
        }
        return null;
      };
      for (const label of labels) {
        for (const obstacle of obstacles) {
          if (obstacle.id === label.id) continue;
          // The same rule the captions get: a label inside a marked box is not colliding with it.
          if (label.owners && label.owners.includes(obstacle.id)) continue;
          // Collision is between two things, so a box and its own content are never a pair: an
          // element that contains the label, or one the label contains, is the label's own inside.
          // Whether a container's content fits the box it was given is the ink gate's question.
          if (label.element && obstacle.element && (obstacle.element === label.element || obstacle.element.contains(label.element) || label.element.contains(obstacle.element))) continue;
          const drawnHit = pathHits(obstacle, label);
          if (drawnHit || (obstacle.points ? false : intersects(label, obstacle))) {
            labelCollisions.push({
              label: label.id,
              against: obstacle.id,
              kind: "obstacle",
              label_rect: { left: Math.round(label.left), top: Math.round(label.top), right: Math.round(label.right), bottom: Math.round(label.bottom) },
              obstacle_rect: { left: Math.round(obstacle.left), top: Math.round(obstacle.top), right: Math.round(obstacle.right), bottom: Math.round(obstacle.bottom) },
              hit: drawnHit,
            });
          }
        }
        for (const other of labels) {
          if (other.id === label.id) continue;
          // Same rule between two labels: whiteboard's lettering box holds its own value line's
          // number, unit and side phrase, so every one of those pairs was reported as a collision
          // while the box was doing exactly what it was laid out to do.
          if (label.element && other.element && (label.element.contains(other.element) || other.element.contains(label.element))) continue;
          if (intersects(label, other)) {
            labelCollisions.push({ label: label.id, against: other.id, kind: "label" });
          }
        }
      }
      // The headline is drawn content, not furniture. It used to be invisible to every check: not a
      // caption, not a label, and only ever an obstacle, so a title that wrapped to two lines and
      // landed on the first row of cards measured clean. Its own ink is a subject here, against
      // every other obstacle and every label.
      const headlineZones = Array.from(document.querySelectorAll("[data-headline-zone]"))
        .filter(isDrawn)
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return { id: element.getAttribute("data-headline-zone") || "headline", left: Math.round(rect.left), top: Math.round(rect.top), right: Math.round(rect.right), bottom: Math.round(rect.bottom) };
        });
      const headlineCollisions = [];
      // A clip reveal is how a masthead is drawn in at least one of these languages: the title
      // slides up behind a mask sized to its own box. The painted letters are then the part inside
      // the mask, and the unmasked ink rect describes a title the frame does not show. Swiss frame 5
      // is that case: the letters are cut at the mask edge and the rect still crossed the statement
      // rule. The headline subject is therefore measured as painted, intersected with every ancestor
      // that clips. Labels and captions keep the unclipped ink, because for them a clip is a defect.
      const visibleRect = (element) => {
        let box = inkRect(element);
        for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) {
          const style = getComputedStyle(node);
          const clips = style.overflow !== "visible" || style.overflowX !== "visible" || style.overflowY !== "visible";
          if (!clips) continue;
          const rect = node.getBoundingClientRect();
          box = {
            left: Math.max(box.left, rect.left),
            top: Math.max(box.top, rect.top),
            right: Math.min(box.right, rect.right),
            bottom: Math.min(box.bottom, rect.bottom),
          };
          if (box.right <= box.left || box.bottom <= box.top) return null;
        }
        return box;
      };
      const headlineSubjects = Array.from(document.querySelectorAll("[data-headline]"))
        .filter(isDrawn)
        .map((element) => {
          const rect = visibleRect(element);
          if (!rect) return null;
          return { id: element.getAttribute("data-headline") || "headline", element, left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
        })
        .filter(Boolean);
      for (const headline of headlineSubjects) {
        const rect = { left: Math.round(headline.left), top: Math.round(headline.top), right: Math.round(headline.right), bottom: Math.round(headline.bottom) };
        for (const obstacle of obstacles) {
          if (obstacle.element && (obstacle.element === headline.element || obstacle.element.contains(headline.element) || headline.element.contains(obstacle.element))) continue;
          if (intersects(headline, obstacle)) {
            headlineCollisions.push({
              id: headline.id,
              against: obstacle.id,
              kind: "obstacle",
              headline_rect: rect,
              obstacle_rect: { left: Math.round(obstacle.left), top: Math.round(obstacle.top), right: Math.round(obstacle.right), bottom: Math.round(obstacle.bottom) },
            });
          }
        }
        for (const label of labels) {
          if (intersects(headline, label)) {
            headlineCollisions.push({ id: headline.id, against: label.id, kind: "label", headline_rect: rect, label_rect: { left: Math.round(label.left), top: Math.round(label.top), right: Math.round(label.right), bottom: Math.round(label.bottom) } });
          }
        }
      }
      for (const [captionIndex, caption] of captionFit.entries()) {
        const rect = caption.text_rect;
        const right = rect.left + rect.width;
        const bottom = rect.top + rect.height;
        let hit = null;
        let nearest = "";
        let clearance = Number.POSITIVE_INFINITY;
        for (const obstacle of obstacles) {
          // An element is never an obstacle to itself: a caption that lives inside a marked box
          // would otherwise collide with the box it sits in, which is not a defect in the frame.
          const own = captionElements[captionIndex];
          if (own && obstacle.element && (obstacle.element === own || obstacle.element.contains(own))) continue;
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
        // The smaller of the two types sets the floor. An obstacle that draws no type (a hairline,
        // a glyph box) has no cap height of its own, so the caption's own type is what the pair is
        // held to: there is nothing smaller to read.
        const nearestObstacle = obstacles.find((obstacle) => obstacle.id === nearest) ?? null;
        const obstacleCap = (() => {
          const element = nearestObstacle?.element;
          if (!element) return null;
          // A hairline or a glyph box draws no type: an inherited font-size on a div with no text is
          // not a cap height, and reading it as one put a 12 px floor on a 32 px caption.
          if (!(element.textContent ?? "").trim()) return null;
          const style = getComputedStyle(element);
          const size = Number.parseFloat(style.fontSize) || 0;
          if (!size) return null;
          try {
            const canvas = document.createElement("canvas");
            const context = canvas.getContext("2d");
            if (!context) return null;
            context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
            const latin = context.measureText("H").actualBoundingBoxAscent || 0;
            const arabic = context.measureText("\u0627").actualBoundingBoxAscent || 0;
            const tallest = Math.max(latin, arabic);
            return tallest > 0 ? Math.round(tallest * 10) / 10 : null;
          } catch {
            return null;
          }
        })();
        caption.obstacle_cap_height = obstacleCap;
        caption.obstacle_hit = hit;
        caption.obstacle_clearance = Number.isFinite(clearance) ? Math.round(clearance * 10) / 10 : null;
        caption.obstacles_measured = obstacles.length;
      }
      // Numerals. Comparing the source string's digits with the painted element's textContent
      // proves nothing about bidi: the DOM keeps logical order, so a caption that paints "40-20%"
      // still reads "20-40%" to textContent, and a planted reversal measured clean. What a reader
      // sees is where the glyphs are, so the check is geometric: a range written A-B must paint A
      // to the left of B. Only dash-joined pairs are compared, because two numbers in separate
      // Arabic clauses are legitimately laid out right to left and that is not a defect.
      const foldDigits = (value) => String(value ?? "").replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x660));
      const propsScene = (() => {
        try {
          return JSON.parse(window.remotion_inputProps ?? "{}").scene ?? {};
        } catch {
          return {};
        }
      })();
      const numeralChecks = [];
      for (const [captionIndex, caption] of captionFit.entries()) {
        const element = captionElements[captionIndex];
        if (!element) continue;
        const runs = [];
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode();
        while (node) {
          const text = node.textContent ?? "";
          const pattern = /[0-9\u0660-\u0669]+/g;
          let match = pattern.exec(text);
          while (match) {
            const range = document.createRange();
            range.setStart(node, match.index);
            range.setEnd(node, match.index + match[0].length);
            const rect = range.getBoundingClientRect();
            runs.push({ value: foldDigits(match[0]), index: match.index, length: match[0].length, text, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom });
            match = pattern.exec(text);
          }
          node = walker.nextNode();
        }
        for (let index = 0; index + 1 < runs.length; index += 1) {
          const before = runs[index];
          const after = runs[index + 1];
          if (before.text !== after.text) continue;
          const between = before.text.slice(before.index + before.length, after.index);
          if (!/^\s*[-\u2013\u2014]\s*$/.test(between)) continue;
          const paintedLeftToRight = before.left < after.left - 1;
          numeralChecks.push({
            id: caption.id,
            pair: `${before.value}-${after.value}`,
            painted: `${paintedLeftToRight ? before.value : after.value}-${paintedLeftToRight ? after.value : before.value}`,
            before_left: Math.round(before.left),
            after_left: Math.round(after.left),
            matches: paintedLeftToRight,
          });
        }
      }
      // The union of everything drawn, labels included, so the gate can ask how much of the band
      // the composition actually fills instead of only whether it stayed inside it.
      // The headline is the frame's own masthead, not part of the drawn scene: it defines the band's
      // top edge, so counting it in the union would measure the band against itself.
      const sceneObstacles = obstacles.filter((entry) => entry.id !== "headline");
      const unionBox = [...sceneObstacles, ...labels].reduce(
        (box, entry) => ({
          left: Math.min(box.left, entry.left),
          top: Math.min(box.top, entry.top),
          right: Math.max(box.right, entry.right),
          bottom: Math.max(box.bottom, entry.bottom),
        }),
        { left: Number.POSITIVE_INFINITY, top: Number.POSITIVE_INFINITY, right: Number.NEGATIVE_INFINITY, bottom: Number.NEGATIVE_INFINITY },
      );
      // A box that wraps the content and has content at its edges always looks full, so the fill
      // ratio cannot see a hole in the middle of the picture. The void is the largest empty
      // horizontal band between consecutive content rows inside the union.
      const rows = [...sceneObstacles, ...labels]
        .filter((entry) => entry.bottom > entry.top)
        .sort((a, b) => a.top - b.top);
      let covered = rows.length > 0 ? rows[0].bottom : 0;
      let voidBand = { gap: 0, top: 0, bottom: 0 };
      // A lane the layout declares as reserved is margin until it is written into: the strip above it
      // is the board's bottom margin, not a hole between two drawn rows. The strip is recorded with
      // the layout's own reason rather than dropped, so a declared margin is a measurement and not a
      // silence.
      let reservedMargin = null;
      for (const entry of rows.slice(1)) {
        const gap = entry.top - covered;
        const reserved = entry.element && entry.element.getAttribute && entry.element.getAttribute("data-reserved-lane");
        if (reserved) {
          if (!reservedMargin || gap > reservedMargin.gap) {
            reservedMargin = { gap: Math.round(gap), top: Math.round(covered), bottom: Math.round(entry.top), reason: reserved };
          }
        } else if (gap > voidBand.gap) {
          voidBand = { gap: Math.round(gap), top: Math.round(covered), bottom: Math.round(entry.top) };
        }
        covered = Math.max(covered, entry.bottom);
      }
      // Text-box edge margins: how close the drawn text sits to the frame edge. The pixel probe reads
      // ground and panels as ink (dark-keynote and whiteboard read 0-1 px on three edges, iso 0 on
      // the left), so the frame margin is read from the text boxes instead, with declared margin
      // furniture excluded: a folio column in the margin is furniture by intent, not a violation.
      const frameWidth = document.documentElement.clientWidth;
      const frameHeight = document.documentElement.clientHeight;
      const textEdgeMargins = { left: null, top: null, right: null, bottom: null, frame: { width: frameWidth, height: frameHeight } };
      const considerEdge = (rect, element) => {
        if (!rect) return;
        const width = rect.width ?? (rect.right - rect.left);
        const height = rect.height ?? (rect.bottom - rect.top);
        if (!(width > 0) || !(height > 0)) return;
        if (element && element.closest && element.closest("[data-margin-furniture]")) return;
        const edges = {
          left: rect.left,
          top: rect.top,
          right: frameWidth - (rect.left + width),
          bottom: frameHeight - (rect.top + height),
        };
        for (const [edge, value] of Object.entries(edges)) {
          if (textEdgeMargins[edge] === null || value < textEdgeMargins[edge]) textEdgeMargins[edge] = Math.round(value * 10) / 10;
        }
      };
      captionFit.forEach((caption, index) => considerEdge(caption.ink_rect ?? caption.text_rect, captionElements[index]));
      for (const label of labels) considerEdge(label, label.element ?? null);
      // The value line, read the way the anchoring judgement needs it: the ink of the block, the rect
      // of the row it sits in, and the anchor the language declares. The container spans its row, so
      // its own rect says nothing about where the block sits; the ink is the union of the children
      // that carry data-obstacle, which since 18b29b9 is the number, the unit and the side.
      const valueLines = Array.from(document.querySelectorAll("[data-value-line]")).filter(isDrawn).map((element) => {
        const container = element.getBoundingClientRect();
        const childBoxes = Array.from(element.querySelectorAll("[data-obstacle]")).filter(isDrawn).map((child) => {
          const rect = child.getBoundingClientRect();
          return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
        });
        const inkBox = childBoxes.length > 0
          ? childBoxes.reduce((union, rect) => ({
            left: Math.min(union.left, rect.left),
            top: Math.min(union.top, rect.top),
            right: Math.max(union.right, rect.right),
            bottom: Math.max(union.bottom, rect.bottom),
          }), { left: Number.POSITIVE_INFINITY, top: Number.POSITIVE_INFINITY, right: Number.NEGATIVE_INFINITY, bottom: Number.NEGATIVE_INFINITY })
          : { left: container.left, top: container.top, right: container.right, bottom: container.bottom };
        const row = element.parentElement;
        const rowRect = row ? row.getBoundingClientRect() : null;
        return {
          id: element.getAttribute("data-value-line") || "",
          anchor: element.getAttribute("data-value-anchor") || "frame",
          side: element.getAttribute("data-value-side") || "right",
          margin: Number(element.getAttribute("data-value-margin") || 0),
          placement: element.getAttribute("data-value-placement") || "band",
          ink: { left: Math.round(inkBox.left * 10) / 10, top: Math.round(inkBox.top * 10) / 10, right: Math.round(inkBox.right * 10) / 10, bottom: Math.round(inkBox.bottom * 10) / 10 },
          row: rowRect ? { left: Math.round(rowRect.left * 10) / 10, top: Math.round(rowRect.top * 10) / 10, right: Math.round(rowRect.right * 10) / 10, bottom: Math.round(rowRect.bottom * 10) / 10 } : null,
        };
      });
      const measuredScene = {
        caption_fit: captionFit,
        value_lines: valueLines,
        text_edge_margins: textEdgeMargins,
        label_collisions: labelCollisions,
        headline_collisions: headlineCollisions,
        headline_boxes: headlineSubjects.map((entry) => ({ id: entry.id, left: Math.round(entry.left), top: Math.round(entry.top), right: Math.round(entry.right), bottom: Math.round(entry.bottom) })),
        headline_zones: headlineZones,
        // The inline top and transform of every card, so a box that sits where the layout does not
        // put it can be traced to the style that moved it rather than guessed at from the rect.
        card_styles: obstacles.filter((entry) => entry.id.startsWith("card-")).map((entry) => ({ id: entry.id, top: entry.element.style.top, transform: entry.element.style.transform })),
        numerals: numeralChecks,
        leader_lengths: leaderLengths,
        obstacle_ids: Array.from(new Set(obstacles.map((entry) => entry.id))).slice(0, 40),
        // The ids the direction declares, published by the component on the object it draws. The
        // obstacle ids above are the DOM's own names for the same elements; rule E reads these,
        // because an id the direction does not own cannot be checked against the direction.
        drawn_ids: Array.from(
          new Set(Array.from(document.querySelectorAll("[data-drawn-id]")).map((element) => element.getAttribute("data-drawn-id"))),
        ).filter(Boolean).sort(),
        // Rects, not only ids: a collision report names two boxes and leaves the question of where
        // the third thing is. These are the drawn footprints the checks actually used.
        label_boxes: labels.map((entry) => ({ id: entry.id, text: entry.text, left: Math.round(entry.left), top: Math.round(entry.top), right: Math.round(entry.right), bottom: Math.round(entry.bottom), owners: entry.owners, box: entry.box, declared: entry.declared })),
        glyphs,
        dimensions,
        obstacle_boxes: obstacles.map((entry) => ({ id: entry.id, ancestors: entry.ancestors ?? [], left: Math.round(entry.left), top: Math.round(entry.top), right: Math.round(entry.right), bottom: Math.round(entry.bottom) })),
        union_box: Number.isFinite(unionBox.left) ? unionBox : null,
        void_band: voidBand,
        reserved_margin: reservedMargin,
        max_empty_strip: maxEmptyStrip,
        refusal_text: refusalText,
        union_bottom_id: [...sceneObstacles, ...labels].reduce(
          (lowest, entry) => (entry.bottom > lowest.bottom ? { bottom: entry.bottom, id: entry.id } : lowest),
          { bottom: Number.NEGATIVE_INFINITY, id: "" },
        ),
        diagnostic_root: Boolean(root),
      };
      if (!root) {
        // A composition without a diagnostic root still has captions and a drawn scene to measure.
        return { present: false, ...measuredScene };
      }
      return {
        present: true,
        ...measuredScene,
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

  const evaluate = (fn, arg) => page.evaluate(fn, arg);

  return { seek, executedOrder, capture, evaluate, close, browser, errors };
}
