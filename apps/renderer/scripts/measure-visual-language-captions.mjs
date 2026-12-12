/**
 * Measure a visual-language film's captions against the regions its layout declares.
 *
 * usage: node measure-visual-language-captions.mjs PROPS_JSON OUT_JSON [BROWSER_EXECUTABLE]
 *
 * The numbers come from the mounted composition in the browser: each caption text element's
 * drawn rect against the region named in the props. A caption that draws outside its region is a
 * violation with pixels attached, and the receipt path refuses a film without a clean report.
 */

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { frameMarginViolations } from "./frame-margin.mjs";
import { anchoringViolations, observedSide } from "./value-anchoring.mjs";
import { inkOverflowViolations, glyphBoxViolations } from "./text-ink.mjs";
import { openSeekPage } from "./creative-seek-harness.mjs";

const args = process.argv.slice(2);
// The optional browser is the only argument that is not a JSON path.
const browserExecutable = args.length % 2 === 1 ? args.pop() : "/opt/google/chrome/google-chrome";
// Each pair is PROPS_JSON OUT_JSON; several languages share one bundle.
const pairs = [];
for (let i = 0; i < args.length; i += 2) pairs.push([args[i], args[i + 1]]);
if (pairs.length === 0 || pairs.some(([, out]) => !out)) {
  throw new Error("usage: measure-visual-language-captions.mjs PROPS OUT [PROPS OUT ...] [BROWSER]");
}

const here = path.dirname(fileURLToPath(import.meta.url));
const entryPoint = path.resolve(here, "../src/hero/index.tsx");
const [{ bundle }, { selectComposition, openBrowser }] = await Promise.all([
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
// One browser for the whole run, closed before the process exits. Every page reopen used to
// create its own browser and nothing closed them: the report was written, then the process sat on
// live Chrome children until it was killed, leaving orphans that starved the next run.
const browser = await openBrowser("chrome", { browserExecutable });
let exiting = false;
const shutdown = async (code) => {
  if (exiting) return;
  exiting = true;
  try { await browser.close({ silent: true }); } catch { /* the report is already on disk */ }
  process.exit(code);
};

let pageErrors = [];
for (const [propsPath, outPath] of pairs) {
  const inputProps = JSON.parse(readFileSync(propsPath, "utf8"));
  const composition = await selectComposition({ serveUrl, id: "VisualLanguage", inputProps, browserExecutable });
  // One long-lived page is cheapest, but a heavy composition can kill it mid-film, and then the
  // whole measurement dies with no numbers at all. CLIPFORGE_MEASURE_CHUNK reopens the page every N
  // frames, and a frame whose page died is retried once on a fresh page, so a crash costs one frame
  // instead of the film.
  const chunkSize = Number(process.env.CLIPFORGE_MEASURE_CHUNK ?? 0);
  let page = await openSeekPage({ serveUrl, composition, inputProps, browserExecutable, browserInstance: browser });
  // Every frame, not a sample. Two frames (the middle and the last) passed a caption that left its
  // region on every frame in between, and an empty violations array then read as clean evidence.
  const frames = Array.from({ length: composition.durationInFrames }, (_, index) => index);
  const measured = [];
  try {
    for (const frame of frames) {
      if (chunkSize > 0 && frame > 0 && frame % chunkSize === 0) {
        await page.close?.();
        page = await openSeekPage({ serveUrl, composition, inputProps, browserExecutable, browserInstance: browser });
      }
      let state;
      try {
        state = await page.seek(frame);
      } catch (error) {
        console.warn(`frame ${frame}: ${error.message}; reopening the page once`);
        await page.close?.();
        page = await openSeekPage({ serveUrl, composition, inputProps, browserExecutable, browserInstance: browser });
        state = await page.seek(frame);
      }
      measured.push({
        frame,
        captions: state.caption_fit ?? [],
        text_edge_margins: state.text_edge_margins ?? null,
        labels: state.label_collisions ?? [],
        value_lines: state.value_lines ?? [],
        headlines: state.headline_collisions ?? [],
        headline_boxes: state.headline_boxes ?? [],
        headline_zones: state.headline_zones ?? [],
        card_styles: state.card_styles ?? [],
        numerals: state.numerals ?? [],
        label_boxes: state.label_boxes ?? [],
        glyphs: state.glyphs ?? [],
        obstacle_boxes: state.obstacle_boxes ?? [],
        reserved_margin: state.reserved_margin ?? null,
        leaders: state.leader_lengths ?? [],
        union: state.union_box ?? null,
        union_bottom_id: state.union_bottom_id ?? null,
        void_band: state.void_band ?? null,
        max_empty_strip: state.max_empty_strip ?? null,
        refusal_text: state.refusal_text ?? null,
        obstacle_ids: state.obstacle_ids ?? [],
        drawn_ids: state.drawn_ids ?? [],
        obstacle_boxes: state.obstacle_boxes ?? [],
        dimensions: state.dimensions ?? [],
      });
    }

    pageErrors = [...(page.errors ?? [])];
  } finally {
    await page.close?.();
  }
  // The box-union figure below cannot fail: a drawing fitted to a band fills that band by
  // construction, and it is blind to empty paper inside the union and to everything below the band.
  // This probe asks the picture instead. One screenshot, on a frame that carries a caption, decoded
  // in the page: the lowest inked row, and how much of the bottom third carries ink at all.
  const captionFrames = measured.filter((entry) =>
    (entry.captions ?? []).some((caption) => String(caption.text ?? "").trim().length > 0),
  );
  let frameInk = null;
  if (captionFrames.length > 0) {
    const probeFrame = captionFrames[Math.floor(captionFrames.length / 2)];
    const probePage = await openSeekPage({ serveUrl, composition, inputProps, browserExecutable, browserInstance: browser });
    try {
      await probePage.seek(probeFrame.frame);
      const declaredBand = (inputProps.captionRegions ?? [])[0] ?? null;
      if (declaredBand) {
        await probePage.evaluate((band) => {
          window.__captionBand = band;
        }, { top: declaredBand.top, height: declaredBand.height });
      }
      const png = await probePage.capture();
      frameInk = await probePage.evaluate(async (base64) => {
        const image = new Image();
        image.src = `data:image/png;base64,${base64}`;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext("2d");
        context.drawImage(image, 0, 0);
        const { data } = context.getImageData(0, 0, image.width, image.height);
        // The frame's own ground colour, sampled from its top-left corner.
        const ground = [data[0], data[1], data[2]];
        const third = Math.floor(image.height * 2 / 3);
        const band = window.__captionBand ?? null;
        let lowest = -1;
        let inkLeft = Number.POSITIVE_INFINITY;
        let inkRight = -1;
        let inkTop = Number.POSITIVE_INFINITY;
        let thirdInk = 0;
        let thirdAll = 0;
        let bandInk = 0;
        let bandAll = 0;
        for (let y = 0; y < image.height; y += 1) {
          for (let x = 0; x < image.width; x += 2) {
            const index = (y * image.width + x) * 4;
            const delta = Math.abs(data[index] - ground[0]) + Math.abs(data[index + 1] - ground[1]) + Math.abs(data[index + 2] - ground[2]);
            if (delta <= 24) continue;
            if (y > lowest) lowest = y;
            if (y < inkTop) inkTop = y;
            if (x < inkLeft) inkLeft = x;
            if (x > inkRight) inkRight = x;
            if (y >= third) thirdInk += 1;
            if (band && y >= band.top && y < band.top + band.height) bandInk += 1;
          }
          if (y >= third) thirdAll += Math.ceil(image.width / 2);
          if (band && y >= band.top && y < band.top + band.height) bandAll += Math.ceil(image.width / 2);
        }
        return {
          frame: null,
          width: image.width,
          height: image.height,
          lowest_ink_row: lowest,
          ink_box: { left: Number.isFinite(inkLeft) ? inkLeft : -1, top: Number.isFinite(inkTop) ? inkTop : -1, right: inkRight, bottom: lowest },
          // Diagnostic only for now: the distance from the frame's edge to the outermost ink on each
          // side. The 72 px frame margin is structural, but the judgement is not wired until these
          // readings have been seen on all six films: a texture or a shadow reads as ink at the edge.
          edge_margins: {
            left: Number.isFinite(inkLeft) ? inkLeft : null,
            top: Number.isFinite(inkTop) ? inkTop : null,
            right: inkRight >= 0 ? image.width - 1 - inkRight : null,
            bottom: lowest >= 0 ? image.height - 1 - lowest : null,
          },
          bottom_third_top: third,
          bottom_third_share: thirdAll > 0 ? Math.round((thirdInk / thirdAll) * 1000) / 1000 : 0,
          caption_band: band,
          caption_band_share: bandAll > 0 ? Math.round((bandInk / bandAll) * 1000) / 1000 : null,
        };
      }, png.toString("base64"));
      if (frameInk) frameInk.frame = probeFrame.frame;
    } finally {
      await probePage.close?.();
    }
  }
  const violations = [];

  // A frame that shows one fact twice must derive both renderings from one value. The label and the
  // dimension callout for the same node are compared on their numerals, not their prose: the
  // heat-pump efficiency card said "3-5" in its label and "3 times a gas boiler" underneath it,
  // because the annotation read a single value while the label was authored as a range.
  const numeralsOf = (text) =>
    (String(text ?? "").match(/[0-9\u0660-\u0669]+(?:[.,][0-9\u0660-\u0669]+)?/g) ?? [])
      .map((run) => run.replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660)).replace(",", "."));
  // Narrow on purpose: when a node's label states the quantity's own number, the dimension callout
  // must state the same numbers. A label that talks about something else - 839 assessments beside a
  // 47.3% recall figure - is not a second rendering of the same fact and is not compared.
  const quantityOf = new Map(
    (inputProps.scene?.nodes ?? []).filter((node) => node.quantity).map((node) => [node.id, node.quantity]),
  );
  for (const entry of measured) {
    for (const dimension of entry.dimensions ?? []) {
      const quantity = quantityOf.get(dimension.id);
      const label = (entry.label_boxes ?? []).find((box) => box.id === `label-${dimension.id}`);
      if (!quantity || !label) continue;
      const own = [quantity.value, quantity.value_max]
        .filter((value) => value !== undefined && value !== null)
        .map((value) => String(value));
      const labelNums = numeralsOf(label.text);
      const mentioned = labelNums.filter((run) => own.includes(run));
      if (mentioned.length === 0) continue;
      const callout = numeralsOf(dimension.text);
      // Equality, not containment: the label is what a viewer reads as the fact, and a callout that
      // shows part of it (3 under a label that says 3-5) contradicts the label rather than repeating
      // it. The plant for this rule is the efficiency card with its range flattened.
      if (labelNums.slice().sort().join("|") !== callout.slice().sort().join("|")) {
        violations.push({
          frame: entry.frame,
          id: dimension.id,
          kind: "numeral_disagreement",
          detail: `the label for ${dimension.id} shows ${labelNums.join(" and ")} and its dimension callout shows ${callout.join(" and ") || "no numerals"}: one fact, two renderings, disagreeing`,
        });
        break;
      }
    }
  }
  // A leader check that measures nothing must fail, not pass: the empty-measurement defect again.
  // Containment is not fill: a drawing can sit at 60% of its band with zero violations, which the
  // gate could not tell from a frame that uses the space. The floor is 85% of the band between the
  // top margin and the caption's declared region.
  // The band ends where the caption text actually begins, not where its declared region begins: a
  // region can start well above the words, and then a card that sits above the words reads as an
  // overflow. The drawn text is the thing the artwork must clear.
  const drawnCaptionTop = measured.reduce((top, entry) => {
    // The headline is a subject too: a title that lands on the first row of cards is a collision
    // whether or not anything declared the title to be a caption.
    for (const collision of entry.headlines ?? []) {
      violations.push({ frame: entry.frame, id: collision.id, kind: "headline_collision", against: collision.against, against_kind: collision.kind, headline_rect: collision.headline_rect, obstacle_rect: collision.obstacle_rect ?? collision.label_rect });
    }
    for (const check of entry.numerals ?? []) {
      if (!check.matches) {
        violations.push({ frame: entry.frame, id: check.id, kind: "numeral_order", pair: check.pair, painted: check.painted, before_left: check.before_left, after_left: check.after_left, detail: `the range is written ${check.pair} and paints ${check.painted}: the first number sits at x ${check.before_left}, the second at x ${check.after_left}` });
      }
    }
    for (const caption of entry.captions) {
      const captionTop = caption.text_rect?.top;
      if (Number.isFinite(captionTop)) top = Math.min(top, captionTop);
    }
    return top;
  }, Number.POSITIVE_INFINITY);
  // The band ends at the top of the caption zone, not at the ink top of whichever sentence is being
  // painted. The zone is declared per language and its height is fixed, so a three-line caption and
  // a one-line caption leave the artwork the same band and the same card geometry can serve both
  // stems. Empty zone space above a short caption is breathing room inside the caption, not a void
  // in the composition, and the void measure works inside the band so it never counts it.
  const declaredZoneTop = (inputProps.captionRegions ?? []).reduce((top, region) => Math.min(top, region.top), composition.height);
  const fallbackBandBottom = Number.isFinite(declaredZoneTop) && declaredZoneTop < composition.height
    ? Math.round(declaredZoneTop)
    : (Number.isFinite(drawnCaptionTop) ? Math.round(drawnCaptionTop) : composition.height);
  // The band is defined by what is drawn around it, read per frame: its top is the headline's ink
  // bottom and its bottom is the caption's ink top. A headline that wraps to two lines therefore
  // lowers the band on exactly the frames where it is taller, and the artwork is judged against the
  // space it actually has rather than against a fixed margin.
  let missingZone = null;
  const frameBands = measured.map((entry) => {
    const headlineBottom = (entry.headline_boxes ?? []).reduce((bottom, box) => Math.max(bottom, box.bottom), Number.NEGATIVE_INFINITY);
    const captionTop = entry.captions.reduce((top, caption) => {
      const value = caption.text_rect?.top;
      return Number.isFinite(value) ? Math.min(top, value) : top;
    }, Number.POSITIVE_INFINITY);
    // A masthead defines the band's top; a title block that sits inside the drawing does not. The
    // test is geometric: a headline whose ink starts above the drawn scene is a masthead, and one
    // that sits within it is part of the artwork. Blueprint's title block lives at the bottom of
    // its sheet, and treating it as a masthead collapsed the band to nothing (fill 0.0).
    const headlineTop = (entry.headline_boxes ?? []).reduce((top, box) => Math.min(top, box.top), Number.POSITIVE_INFINITY);
    const sceneTop = entry.union ? entry.union.top : Number.POSITIVE_INFINITY;
    const isMasthead = Number.isFinite(headlineBottom) && headlineTop < sceneTop;
    // A declared headline zone is the language's own statement of how much room its masthead needs,
    // so the band starts below the zone and is the same on both stems.
    const zoneBottom = (entry.headline_zones ?? []).reduce((bottom, zone) => Math.max(bottom, zone.bottom), Number.NEGATIVE_INFINITY);
    // A masthead must declare its zone. Otherwise a new language passes by omitting the attribute
    // and being measured against a default it never chose. A title that sits inside the drawing is
    // artwork, not a masthead, and needs no zone.
    const declaredMasthead = (entry.headline_boxes ?? []).some((box) => box.id === "masthead");
    if (declaredMasthead && !Number.isFinite(zoneBottom) && !missingZone) {
      missingZone = { frame: entry.frame, id: (entry.headline_boxes ?? [])[0]?.id ?? "headline" };
      violations.push({ frame: entry.frame, id: missingZone.id, kind: "no_headline_zone", detail: "the language paints a masthead above the scene but declares no headline zone, so its band top is a default it did not choose" });
    }
    const top = Number.isFinite(zoneBottom)
      ? Math.round(zoneBottom)
      : isMasthead ? Math.round(headlineBottom) : Math.round(composition.height * 0.1);
    const bottom = fallbackBandBottom;
    return { frame: entry.frame, top, bottom, height: Math.max(1, bottom - top) };
  });
  const bandFor = (frame) => frameBands.find((band) => band.frame === frame) ?? { top: Math.round(composition.height * 0.1), bottom: fallbackBandBottom, height: Math.max(1, fallbackBandBottom - Math.round(composition.height * 0.1)) };
  const bandBottom = fallbackBandBottom;
  const bandTop = Math.round(composition.height * 0.1);
  const bandHeight = Math.max(1, bandBottom - bandTop);
  // Measured on the composed frame, not on the first one: the scene builds in over the film, so the
  // earliest frames legitimately hold a fraction of it and would fail any floor.
  // The fill and containment gates apply where the scene is drawn artwork. In swiss-motion the
  // statements are the scene and they live inside the caption region, so measuring its union
  // against that region would compare the band with itself.
  const sceneIsArtwork = inputProps.language !== "swiss-motion";
  // THE BAND BELONGS TO A CARD COMPOSITION. A card scene is fitted inside the caption band its layout
  // declares, so the union of what it draws can be compared with that band. The direction's board is
  // not that: its beats are the composition, drawn as rows from the sentence at the top to the caption
  // under the last one, and the union of those rows is the band. Measuring it against a band would be
  // measuring the band against itself - and with no caption regions declared the band would be a
  // default the board never chose, which is the defect this file already refuses for headline zones.
  // The board is judged by the checks that do apply to it: each caption inside the region it declares,
  // the air between its rows against the limit the board publishes, and the collision clearance of
  // every caption against the rows it shares the frame with. The non-applicability is recorded with
  // its reason rather than left as a silent zero.
  const boardComposition = Array.isArray(inputProps.board) && inputProps.board.length > 0;
  const bandApplicability = boardComposition
    ? {
        applies: false,
        reason:
          "the board's beats are the composition, drawn as rows from the sentence to the caption under the last one: " +
          "its union is the band, so a union-against-band comparison would compare the band with itself. " +
          "Its rows are judged by caption containment, the air between them against the limit the board publishes, " +
          "and caption-to-row clearance.",
      }
    : { applies: true, reason: "a card scene fitted inside the band its layout declares" };
  // Leaders belong to the annotated diagram languages; a language that draws none is not failing
  // a leader gate, it simply has none to check, and the table reports the count.
  const leaderLanguages = new Set(["iso-infographic", "blueprint"]);
  // Fill is measured on the settled frame, not on the fullest transient one. An entrance is not a
  // composition: a card flying into place can cross the whole band and say nothing about how much
  // of it the drawing uses. The settled frame is the last one measured, with the headline and the
  // caption excluded from the union because they are what defines the band in the first place.
  // The settled frame is the last frame in which no scene element's geometry changes between it and
  // the frame before. Not "the last frame": a film that ends mid-motion has no settled frame at all,
  // and the honest answer then is the last frame where the picture stopped moving, not a frame
  // picked because it happens to be last.
  const geometryOf = (entry) => JSON.stringify({
    obstacles: (entry.obstacle_boxes ?? []).map((box) => [box.id, Math.round(box.left), Math.round(box.top), Math.round(box.right), Math.round(box.bottom)]),
    labels: (entry.label_boxes ?? []).map((box) => [box.id, Math.round(box.left), Math.round(box.top), Math.round(box.right), Math.round(box.bottom)]),
    captions: (entry.captions ?? []).map((caption) => [caption.id, Math.round(caption.text_rect?.left ?? 0), Math.round(caption.text_rect?.top ?? 0), Math.round(caption.text_rect?.width ?? 0), Math.round(caption.text_rect?.height ?? 0)]),
  });
  const settledIndex = (() => {
    for (let index = measured.length - 1; index >= 1; index -= 1) {
      if (geometryOf(measured[index]) === geometryOf(measured[index - 1])) return index;
    }
    return measured.length - 1;
  })();
  const settled = measured.length > 0 ? measured[settledIndex] : null;
  const settledBand = settled ? bandFor(settled.frame) : { top: bandTop, bottom: bandBottom, height: bandHeight };
  const unionFill = (() => {
    if (!settled || !settled.union) return { ratio: Number.NEGATIVE_INFINITY, frame: -1, height: 0 };
    const height = Math.min(settled.union.bottom, settledBand.bottom) - Math.max(settled.union.top, settledBand.top);
    const ratio = Math.round((Math.max(0, height) / settledBand.height) * 1000) / 1000;
    return { ratio, frame: settled.frame, height: Math.round(Math.max(0, height)), band: settledBand.height };
  })();
  // Swiss: the statements are the scene, so its union is the statement block's ink and its band is
  // the region those rows were laid out in, headline zone bottom to the last row's declared bottom.
  // Reading its union from the drawn rules instead made a full-width hairline look like a filled
  // band: 100% of a 40 px sliver between the headline zone and the first rule, a number that could
  // not move whatever the page did.
  const swissRegions = (inputProps.captionRegions ?? []).filter((region) => String(region.id ?? "").startsWith("statement"));
  const swissZoneBottom = (settled?.headline_zones ?? []).find((zone) => zone.id === "headline")?.bottom;
  const swissBand = (() => {
    const top = Number.isFinite(swissZoneBottom) ? Math.round(swissZoneBottom) : null;
    const bottom = swissRegions.length > 0 ? Math.round(Math.max(...swissRegions.map((region) => region.top + region.height))) : null;
    if (top === null || bottom === null || bottom <= top) return null;
    return { top, bottom, height: bottom - top };
  })();
  const swissUnion = (() => {
    const inks = (settled?.captions ?? []).map((caption) => caption.ink_rect).filter((rect) => rect && rect.height > 0);
    if (inks.length === 0) return null;
    return inks.reduce(
      (box, rect) => ({ left: Math.min(box.left, rect.left), top: Math.min(box.top, rect.top), right: Math.max(box.right, rect.right), bottom: Math.max(box.bottom, rect.bottom) }),
      { left: Number.POSITIVE_INFINITY, top: Number.POSITIVE_INFINITY, right: Number.NEGATIVE_INFINITY, bottom: Number.NEGATIVE_INFINITY },
    );
  })();
  let swissFill = null;
  // The generic 85% fill floor is a diagnostic for swiss, not a judgment. Swiss is judged by its
  // four checks below (one column on painted rects, no row crossing a rule, numeral block clear of
  // zone and first rule, per-row text fill), and that was set deliberately: an ink-to-band ratio
  // measures type size in a typographic language, not composition. The number stays in the report
  // so a reader can see it; the verdict does not depend on it.
  let swissFillDiagnostic = null;
  if (!sceneIsArtwork) {
    if (!swissBand) {
      violations.push({ frame: -1, id: "band", kind: "no_swiss_band", detail: "swiss declares no headline zone or no statement rows, so its band cannot be read" });
    } else if (!swissUnion) {
      violations.push({ frame: settled?.frame ?? -1, id: "union", kind: "no_swiss_union", detail: "no statement ink was measured on the settled frame" });
    } else {
      const height = Math.min(swissUnion.bottom, swissBand.bottom) - Math.max(swissUnion.top, swissBand.top);
      swissFill = { ratio: Math.round((Math.max(0, height) / swissBand.height) * 1000) / 1000, height: Math.round(Math.max(0, height)), band: swissBand.height, frame: settled.frame, band_top: swissBand.top, band_bottom: swissBand.bottom };
      swissFillDiagnostic = {
        floor: 0.85,
        under_floor: swissFill.ratio < 0.85,
        judged_by: "the four swiss checks, not this ratio",
        detail: `the statement block's ink fills ${Math.round(swissFill.ratio * 100)}% of its band (${swissFill.height} of ${swissFill.band} px, band ${swissBand.top}-${swissBand.bottom})`,
      };
    }
    // 1. Statements in one column: the same left edge and the same width, as an equality. A second
    // column is a different composition, not a rounding difference. Read on what was painted, not
    // on the props: a statement shifted 40 px to the right leaves its declared region untouched, and
    // a check that reads the declaration passes the frame that shows the defect. Planted and
    // confirmed on 8 December (rep170: the declared-only version reported no column violation).
    const paintedRows = (settled?.captions ?? []).filter((caption) => caption.text_rect);
    const lefts = new Set((paintedRows.length > 0 ? paintedRows.map((caption) => Math.round(caption.text_rect.left)) : swissRegions.map((region) => Math.round(region.left))));
    const widths = new Set((paintedRows.length > 0 ? paintedRows.map((caption) => Math.round(caption.text_rect.width)) : swissRegions.map((region) => Math.round(region.width))));
    if (swissRegions.length === 0) {
      violations.push({ frame: -1, id: "column", kind: "swiss_no_column", detail: "swiss declares no statement rows, so its column cannot be read" });
    } else if (lefts.size > 1 || widths.size > 1) {
      violations.push({ frame: settled?.frame ?? -1, id: "column", kind: "swiss_column", detail: `statement rows do not share one column: lefts ${[...lefts].join(", ")}, widths ${[...widths].join(", ")}` });
    }
    // 2. No row crossing a rule hairline: each statement's ink starts below its own rule and ends
    // above the next one. Checked on the ink, every frame, because a caption sliding through a rule
    // during its reveal is visible on the frame it happens.
    for (const entry of measured) {
      const rules = (entry.obstacle_boxes ?? []).filter((box) => /^rule-\d+$/.test(box.id));
      for (const caption of entry.captions ?? []) {
        const index = Number(String(caption.id).replace("statement-", ""));
        if (!Number.isInteger(index)) continue;
        const ink = caption.ink_rect;
        if (!ink) continue;
        const own = rules.find((rule) => rule.id === `rule-${index}`);
        const next = rules.find((rule) => rule.id === `rule-${index + 1}`);
        const overOwn = own ? Math.round(own.bottom - ink.top) : 0;
        const overNext = next ? Math.round(ink.bottom - next.top) : 0;
        if (overOwn > 0 || overNext > 0) {
          violations.push({ frame: entry.frame, id: caption.id, kind: "swiss_row_crossing", detail: `${caption.id} ink ${Math.round(ink.top)}-${Math.round(ink.bottom)} crosses ${overOwn > 0 ? `its rule (bottom ${Math.round(own.bottom)})` : `the next rule (top ${Math.round(next.top)})`}` });
        }
      }
    }
    // 3. Numerals on row baselines. Swiss paints no numeral per row: its one numeral block is
    // `rule-number` at the top of the frame. The check is therefore that the numeral block clears
    // the headline zone and the first rule, which is the same question (a numeral that sits on no
    // row at all) in the shape this language draws it.
    const numeralBlock = (settled?.obstacle_boxes ?? []).find((box) => box.id === "rule-number");
    if (!numeralBlock) {
      violations.push({ frame: settled?.frame ?? -1, id: "rule-number", kind: "swiss_no_numeral", detail: "swiss painted no numeral block, so its numeral placement cannot be read" });
    } else {
      const firstRule = (settled?.obstacle_boxes ?? []).find((box) => box.id === "rule-0");
      const zoneBottom = swissZoneBottom;
      const crossesZone = Number.isFinite(zoneBottom) ? Math.round(numeralBlock.bottom - zoneBottom) : 0;
      const crossesRule = firstRule ? Math.round(numeralBlock.bottom - firstRule.top) : 0;
      if (crossesZone > 0 || crossesRule > 0) {
        violations.push({ frame: settled?.frame ?? -1, id: "rule-number", kind: "swiss_numeral_baseline", detail: `the numeral block ends at ${Math.round(numeralBlock.bottom)}, ${crossesZone > 0 ? `${crossesZone} px into the headline zone` : `${crossesRule} px into the first rule`}` });
      }
    }
    // 4. Text-block fill per row: the share of the column its ink occupies. The band fill above
    // cannot see inside a row, and a row holding one short line is a layout that gave up the row.
    for (const caption of settled?.captions ?? []) {
      const ink = caption.ink_rect;
      const region = caption.declared_region;
      if (!ink || !region || region.width <= 0) continue;
      const share = Math.round((ink.width / region.width) * 1000) / 1000;
      if (share < 0.5) {
        violations.push({ frame: settled.frame, id: caption.id, kind: "swiss_text_fill", detail: `${caption.id} ink covers ${Math.round(share * 100)}% of its ${Math.round(region.width)} px column` });
      }
    }
  } else if (!Number.isFinite(unionFill.ratio)) {
    violations.push({ frame: -1, id: "union", kind: "no_union", detail: "the composition reported no drawn scene to measure" });
  }
  // The refusal's numbers, when the composition refused to lay itself out. A film that dies here used to
  // report an empty scene and nothing else; the reason the layout gave is the one thing an operator needs.
  const refusal =
    measured.find((entry) => entry.refusal_text)?.refusal_text ??
    pageErrors.find((text) => /refus|minimum|layout|Error/i.test(text)) ??
    pageErrors[0] ??
    null;
  if (!Number.isFinite(unionFill.ratio) && refusal) {
    violations.push({ frame: -1, id: "refusal", kind: "refused_layout", detail: refusal });
  }
  // Fill is not the only thing: a drawing that fills the band by spilling over the headline or into
  // the caption is not composed, so containment is checked on the same box.
  // Containment is every frame, entrance included, and it is checked on what is drawn rather than on
  // the union box: the band is read per frame, and a card that dips below the caption zone during
  // the entrance is an element colliding with the caption even though the settled frame is clean.
  // The allowed region is the band plus the declared caption region, not the band alone. A language
  // may place a value line inside the caption region on purpose (iso does, above the statement), and
  // a check that stops at the band's bottom calls that placement an overflow: it reported iso's line
  // 174 px outside the band on every one of its frames. Extending the region keeps the check live
  // where it matters - an element below the caption region is still an overflow - instead of
  // exempting the placements the check was blind to.
  const captionRegionBottom = (inputProps.captionRegions ?? []).reduce(
    (bottom, region) => Math.max(bottom, region.top + region.height),
    Number.NEGATIVE_INFINITY,
  );
  let unionOverflow = { over: 0, frame: -1, top: 0, bottom: 0, id: "", band: "" };
  for (const entry of measured) {
    const band = bandFor(entry.frame);
    const allowedBottom = Number.isFinite(captionRegionBottom) ? Math.max(band.bottom, Math.round(captionRegionBottom)) : band.bottom;
    for (const box of [...(entry.obstacle_boxes ?? []).filter((item) => item.id !== "headline"), ...(entry.label_boxes ?? [])]) {
      const over = Math.max(0, Math.round(band.top - box.top), Math.round(box.bottom - allowedBottom));
      if (over > unionOverflow.over) unionOverflow = { over, frame: entry.frame, top: box.top, bottom: box.bottom, id: box.id, band: `${band.top}-${allowedBottom}` };
    }
  }
  // A frame that carries a caption must put ink in the bottom third. This is the measure the box
  // union could not be: it reads the picture, not the boxes the layout declared.
  // The question that can fail: on a frame that carries a caption, does the region the layout declared
  // for it actually carry ink? A bottom-third threshold cannot: the artwork itself reaches into that
  // third, so every frame passes it. The declared band is the layout's own claim, and the picture
  // either backs it or it does not.
  if (frameInk && frameInk.caption_band && (frameInk.caption_band_share ?? 0) < 0.002) {
    violations.push({
      frame: frameInk.frame,
      id: "frame",
      kind: "caption_band_empty",
      detail: `the caption band ${frameInk.caption_band.top}-${frameInk.caption_band.top + frameInk.caption_band.height} carries ${Math.round((frameInk.caption_band_share ?? 0) * 1000) / 10}% ink on a caption-bearing frame (frame ${frameInk.frame})`,
    });
  }
  if (sceneIsArtwork && bandApplicability.applies && unionOverflow.over > 0) {
    violations.push({ frame: unionOverflow.frame, id: unionOverflow.id || "union", kind: "union_overflow", detail: `${unionOverflow.id} runs ${unionOverflow.over} px outside the band (${unionOverflow.top}-${unionOverflow.bottom} against band ${unionOverflow.band})` });
  }
  // Ink against the box that declares it. A label given a height and drawing past it is the defect
  // that passed every gate in round 39 because no gate read the two numbers together: the box was
  // published, the ink was drawn, and nothing compared them. Read every frame, because a wrap is
  // something that happens to a frame, not a property of the settled composition.
  let inkWorst = { over: 0, frame: -1, id: "", detail: "" };
  for (const entry of measured) {
    for (const label of entry.label_boxes ?? []) {
      if (!label.declared || !label.box) continue;
      // The box compared is the one the language declared, anchored at the box's own top. Reading
      // the element's rendered rect instead made the gate agree with itself: the rect's height is
      // whatever the style sets, so a language that declared a height and then let the ink run past
      // it passed, and a plant that declared 20 px less changed nothing at all. That is exactly the
      // self-agreeing comparison the label's `declared` field exists to avoid.
      const found = inkOverflowViolations({
        name: label.id,
        boxTop: label.box.top,
        boxBottom: label.box.top + label.declared.height,
        inkTop: label.top,
        inkBottom: label.bottom,
      });
      for (const detail of found) {
        const over = Math.max(label.top - label.box.top, label.bottom - label.box.bottom);
        if (over > inkWorst.over) inkWorst = { over, frame: entry.frame, id: label.id, detail };
      }
    }
  }
  if (inkWorst.over > 0) {
    violations.push({ frame: inkWorst.frame, id: inkWorst.id, kind: "ink_overflow", detail: inkWorst.detail });
  }
  // A glyph box taller than the band its ink draws reserves height that encodes nothing. Read on
  // every frame for the same reason as the ink: the box is what the frame was given.
  let glyphWorst = { spare: 0, frame: -1, id: "", detail: "" };
  for (const entry of measured) {
    for (const glyph of entry.glyphs ?? []) {
      if (!Number.isFinite(glyph.bandHeight) || glyph.width <= 0) continue;
      const found = glyphBoxViolations({ name: glyph.id, boxWidth: glyph.width, boxHeight: glyph.height, bandHeight: glyph.bandHeight });
      for (const detail of found) {
        const spare = Math.abs(glyph.height - (glyph.width * glyph.bandHeight) / 100);
        if (spare > glyphWorst.spare) glyphWorst = { spare, frame: entry.frame, id: glyph.id, detail };
      }
    }
  }
  if (glyphWorst.spare > 0) {
    violations.push({ frame: glyphWorst.frame, id: glyphWorst.id, kind: "glyph_box", detail: glyphWorst.detail });
  }
  // A hole in the picture is a defect a fill ratio cannot see, and the first rule for it was a share of
  // the band (10 percent), which is a number about the frame rather than about the composition. It never
  // fired on a frame holding a 60 percent empty bottom third, and on 9 December it fired on iso's
  // staircase step: 147 px between two stations, identical between every pair of stations, because four
  // stations in a 1248 px band leave more air than five do. A share of the band cannot tell that apart
  // from a missing station. The limit belongs to the language, with a number attached: each composition
  // publishes the widest empty strip its own construction may leave (MAX_EMPTY_STRIP in tokens.ts, read
  // off the render as data-max-empty-strip), and this reads the drawn rows against that number.
  const worstVoid = measured.reduce((worst, entry) => {
    if (!entry.void_band) return worst;
    return entry.void_band.gap > worst.gap ? { ...entry.void_band, frame: entry.frame } : worst;
  }, { gap: 0, top: 0, bottom: 0, frame: -1 });
  // A void is a property of the composition, and there is no composition while elements are in
  // transit, so it is read on the settled frame exactly as fill is. Containment stays every frame:
  // a collision mid-entrance is still a collision.
  const settledVoid = settled?.void_band ?? { gap: 0, top: 0, bottom: 0 };
  // The declared limit, read from the settled frame's own render. Absent is a violation: a composition
  // that does not say how much air it may leave has no rule for a hole to break, and defaulting to a
  // share of the band here is how the proxy survived the last round.
  const settledVoidLimit = settled?.max_empty_strip ?? null;
  if (sceneIsArtwork) {
    if (settledVoidLimit === null) {
      violations.push({ frame: settled?.frame ?? -1, id: "void", kind: "no_void_limit", detail: "the composition publishes no limit on the air between its own elements (data-max-empty-strip), so a hole in the picture has nothing to be measured against" });
    } else if (settledVoid.gap > settledVoidLimit) {
      violations.push({ frame: settled.frame, id: "void", kind: "void_band", detail: `an empty band ${settledVoid.gap} px tall between y ${settledVoid.top} and ${settledVoid.bottom}, over the ${settledVoidLimit} px the language declares between its own elements` });
    }
  }
  const leaderSpread = measured.reduce((widest, entry) => {
    const lengths = entry.leaders ?? [];
    if (lengths.length === 0) return widest;
    const spread = Math.max(...lengths) - Math.min(...lengths);
    return spread > widest.spread
      ? { spread, frame: entry.frame, lengths: [Math.min(...lengths), Math.max(...lengths)], count: lengths.length }
      : { ...widest, count: Math.max(widest.count, lengths.length) };
  }, { spread: 0, frame: -1, lengths: [], count: 0 });
  if (leaderSpread.count === 0 && leaderLanguages.has(inputProps.language)) {
    violations.push({ frame: -1, id: "leaders", kind: "no_leaders", detail: "the composition reported no leader elements to measure" });
  }
  if (leaderSpread.spread > 2) {
    violations.push({ frame: leaderSpread.frame, id: "leaders", kind: "unequal_leaders", detail: `leader lengths ${leaderSpread.lengths[0]} to ${leaderSpread.lengths[1]} px` });
  }
  // Clearance between a caption and the artwork is a rule here, not a number the report prints. The
  // floor is the frame's own margin: SAFE is 72 px in every language's layout, and the project already
  // treats 72 px as the least space between two things on a 1080-wide frame (6.7 percent of its
  // width). A caption closer than that to a block, a leader or a glyph reads as part of it. It is a
  // layout standard inherited from the frame's margin, not a measured typographic minimum, and it is
  // applied to every language so the figure cannot stay decorative.
  const CLEARANCE_FLOOR_PX = 72;
  const worstClearance = new Map();
  for (const entry of measured) {
    for (const caption of entry.captions) {
      const clearance = caption.obstacle_clearance;
      if (clearance === null || clearance === undefined) continue;
      const id = caption.id ?? "caption";
      const held = worstClearance.get(id);
      if (!held || clearance < held.clearance) {
        worstClearance.set(id, {
          clearance,
          frame: entry.frame,
          against: caption.obstacle_nearest ?? "",
          caption_cap: caption.cap_height ?? null,
          obstacle_cap: caption.obstacle_cap_height ?? null,
        });
      }
    }
  }
  // The frame margin: 72 px from the frame edge, every language, structural. Read from the text
  // boxes (captions and labels) with declared margin furniture excluded, per frame, worst value per
  // edge. The pixel probe cannot do this: it reads ground and panels as ink. The judgement itself
  // lives in frame-margin.mjs so its logic is proved by a test that needs no browser.
  violations.push(...frameMarginViolations(measured));
  // Where each language's value line hangs from, checked every frame it is drawn. The anchor comes
  // from the language's own declaration on the element, so a row-anchored line is judged against its
  // row and a frame-anchored one against the page margin; the row checks run in both modes.
  const frameWidth = composition.width;
  let worstAnchor = { frame: -1, id: "", detail: "" };
  for (const entry of measured) {
    for (const line of entry.value_lines ?? []) {
      if (!line.row) continue;
      // The declaration against the drawing: what the component says it drew with, and which edge
      // the ink actually meets. "both" is a block that fills its row, which is consistent with
      // either declaration.
      if (line.ink) {
        const observed = observedSide({ blockLeft: line.ink.left, blockRight: line.ink.right, rowLeft: line.row.left, rowRight: line.row.right });
        const declared = line.side ?? "right";
        const agrees = observed === "both" || observed === declared || (declared === "centre" && observed === "centre");
        if (!agrees) {
          violations.push({
            frame: entry.frame,
            id: line.id || "value-line",
            kind: "value_anchor",
            detail: `the component declares ${declared} and the ink meets ${observed} (ink ${line.ink.left.toFixed(1)} to ${line.ink.right.toFixed(1)} in a row ${line.row.left.toFixed(1)} to ${line.row.right.toFixed(1)})`,
          });
          break;
        }
      }
      const found = anchoringViolations({
        side: line.side,
        anchor: line.anchor,
        margin: line.margin,
        frameWidth,
        blockLeft: line.ink.left,
        blockRight: line.ink.right,
        rowLeft: line.row.left,
        rowRight: line.row.right,
      });
      if (found.length > 0) {
        worstAnchor = { frame: entry.frame, id: line.id || "value-line", detail: found.join(" | ") };
        break;
      }
    }
    if (worstAnchor.frame >= 0) break;
  }
  if (worstAnchor.frame >= 0) {
    violations.push({ frame: worstAnchor.frame, id: worstAnchor.id, kind: "value_anchor", detail: worstAnchor.detail });
  }
  // Block fit: the lowest and highest label ink of the block have to sit inside the band. The rows
  // are placed from the drawn label ink, and a block that does not fit used to be clamped to the
  // band's top so that every px of the overflow landed at the foot, where the caption zone begins:
  // pictogram spacing drew 6 px past the top and 31 px past the foot and nothing compared the two.
  for (const entry of measured) {
    // The block is not just its labels: the glyph boxes above them and the value line beside them
    // are part of the same block, and on pictogram spacing the labels stayed inside the band while
    // the block that held them did not. Measured from the boxes the frame actually painted.
    // Scoped to the boxes that start inside the band: a film also paints footers, footnotes and its
    // caption below the band, and counting those as part of the block made iso report 209 px past
    // the foot on elements that are not the block at all. A box that starts inside the band and
    // runs past its foot is the defect this asks about.
    const startsInside = (box) => box && box.top >= bandTop - 0.5 && box.top <= bandBottom;
    const boxes = [
      ...(entry.label_boxes ?? []).map((label) => label.box).filter(startsInside),
      ...(entry.obstacle_boxes ?? []).filter((box) => /^glyph-/.test(box.id ?? "")).map((box) => ({ left: box.left, top: box.top, right: box.right, bottom: box.bottom })).filter(startsInside),
      ...(entry.value_lines ?? []).map((line) => line.ink).filter(startsInside),
    ];
    if (boxes.length === 0) continue;
    const highest = Math.min(...boxes.map((box) => box.top));
    const lowest = Math.max(...boxes.map((box) => box.bottom));
    const overTop = bandTop - highest;
    const overFoot = lowest - bandBottom;
    if (overTop > 0.5 || overFoot > 0.5) {
      violations.push({
        frame: entry.frame,
        id: "block",
        kind: "block_fit",
        detail: `the block's ink spans ${highest.toFixed(1)} to ${lowest.toFixed(1)} in a band of ${bandTop} to ${bandBottom}: ${Math.max(0, overTop).toFixed(1)} px past the top, ${Math.max(0, overFoot).toFixed(1)} px past the foot`,
      });
      break;
    }
  }
  // Containment: the row that carries the label and the value line has to sit inside the band, since
  // the band is derived from that row's own predicted height. A row past the band means the
  // derivation and the drawing disagree. That is how blueprint spacing drew its value line from
  // 1458 to 1591.6 below a band ending at 1440, straight through the statement caption: the label
  // was given the whole row band, so the line started where the band ended.
  // Containment, stated in ink against the placement the language declares. The first version of
  // this compared the value line's ROW to the band, and a row box is not its ink: iso's row ran to
  // 1760 while its ink ended at 1649.2, swiss's row ran to the frame's bottom margin at 1848 while
  // its ink ended at 1740.8. Each mode is a claim with numbers attached, so it can be contradicted:
  //
  //   band          - the ink sits inside the band;
  //   caption-slack - the ink sits at least the floor below the band's foot and at least the floor
  //                   above the caption's ink top (iso draws its line there on purpose);
  //   row           - the ink sits inside its own row's ink bounds with the floor on both sides.
  const PLACEMENT_FLOOR = 20;
  let containmentEscapes = null;
  for (const entry of measured) {
    const captionInkTop = (entry.captions ?? [])
      .map((caption) => caption.ink_rect?.top ?? caption.text_rect?.top)
      .filter((value) => typeof value === "number")
      .reduce((lowest, value) => Math.min(lowest, value), Number.POSITIVE_INFINITY);
    for (const line of entry.value_lines ?? []) {
      const ink = line.ink;
      if (!ink) continue;
      const placement = line.placement ?? "band";
      const escapes = [];
      if (placement === "band") {
        if (ink.top < bandTop - 0.5) escapes.push(`the value line's ink starts ${(bandTop - ink.top).toFixed(1)} px above the band's top (${ink.top.toFixed(1)} against ${bandTop})`);
        if (ink.bottom > bandBottom + 0.5) escapes.push(`the value line's ink ends ${(ink.bottom - bandBottom).toFixed(1)} px below the band's foot (${ink.bottom.toFixed(1)} against ${bandBottom})`);
      } else if (placement === "caption-slack") {
        if (ink.top < bandBottom + PLACEMENT_FLOOR) {
          escapes.push(`the value line's ink sits ${(ink.top - bandBottom).toFixed(1)} px below the band's foot, under the ${PLACEMENT_FLOOR} px floor (${ink.top.toFixed(1)} against ${bandBottom})`);
        }
        if (Number.isFinite(captionInkTop) && ink.bottom > captionInkTop - PLACEMENT_FLOOR) {
          escapes.push(`the value line's ink comes within ${(captionInkTop - ink.bottom).toFixed(1)} px of the caption's ink, under the ${PLACEMENT_FLOOR} px floor (${ink.bottom.toFixed(1)} against ${captionInkTop.toFixed(1)})`);
        }
      } else if (placement === "row" && line.row) {
        const row = line.row;
        if (ink.left < row.left - 0.5) escapes.push(`the block's ink starts ${(row.left - ink.left).toFixed(1)} px left of its row`);
        if (ink.right > row.right + 0.5) escapes.push(`the block's ink ends ${(ink.right - row.right).toFixed(1)} px past its row's right edge`);
        if (ink.top < row.top + PLACEMENT_FLOOR - 0.5) escapes.push(`the block's ink starts within ${(ink.top - row.top).toFixed(1)} px of its row's top, under the ${PLACEMENT_FLOOR} px floor`);
        if (ink.bottom > row.bottom - PLACEMENT_FLOOR + 0.5) escapes.push(`the block's ink ends within ${(row.bottom - ink.bottom).toFixed(1)} px of its row's bottom, under the ${PLACEMENT_FLOOR} px floor`);
      }
      if (escapes.length > 0) {
        containmentEscapes = { frame: entry.frame, id: line.id || "value-line", detail: escapes.join(" | "), frames: (containmentEscapes?.frames ?? 0) + 1 };
      }
    }
  }
  // The same applicability as the union band, for the same reason: a value line inside a card sits in
  // a tall card and the band is the space around it, so a floor of 20 px on each side of its row is a
  // statement about a card. The board's value lines are table rows whose lane and air are declared and
  // measured (the air between rows against the limit the board publishes, the caption against its own
  // declared lane), and its block meets the edge of its own row, which the anchor check reads.
  if (containmentEscapes && bandApplicability.applies) {
    violations.push({ frame: containmentEscapes.frame, id: containmentEscapes.id, kind: "containment", detail: `${containmentEscapes.detail} (on ${containmentEscapes.frames} frames)` });
  }
  // Two tiers, both derived rather than chosen. The frame margin (CLEARANCE_FLOOR_PX) belongs to the
  // frame edge and is not a separation standard: applying a page margin to the gap between two
  // elements inside the page was a category error, and it made a 306 px row impossible to compose.
  // The separation floor between two distinct elements is the cap height of the smaller of the two,
  // read from the type the language actually draws, with a hard minimum so a language with tiny
  // type cannot argue its way to zero. Below a cap height apart, two objects read as one.
  const SEPARATION_FLOOR_MIN_PX = 20;
  const separationFloors = [];
  for (const [id, held] of worstClearance) {
    const caps = [held.caption_cap, held.obstacle_cap].filter((value) => typeof value === "number" && value > 0);
    const floor = caps.length > 0 ? Math.max(SEPARATION_FLOOR_MIN_PX, Math.min(...caps)) : SEPARATION_FLOOR_MIN_PX;
    separationFloors.push({ id, floor: Math.round(floor * 10) / 10, caption_cap: held.caption_cap, obstacle_cap: held.obstacle_cap, clearance: held.clearance, against: held.against });
    if (held.clearance < floor) {
      violations.push({
        frame: held.frame,
        id,
        kind: "obstacle_clearance",
        detail: `${id} clears ${held.against || "an obstacle"} by ${held.clearance} px, under its ${Math.round(floor * 10) / 10} px separation floor (cap height of the smaller type: caption ${held.caption_cap ?? "unmeasured"}, obstacle ${held.obstacle_cap ?? "no type"})`,
      });
    }
  }
  for (const entry of measured) {
    for (const collision of entry.labels ?? []) {
      violations.push({ frame: entry.frame, id: collision.label, kind: "label_collision", against: collision.against, against_kind: collision.kind, label_rect: collision.label_rect, obstacle_rect: collision.obstacle_rect });
    }
    for (const caption of entry.captions) {
      const overflow = caption.overflow ?? {};
      const worst = Math.max(overflow.left ?? 0, overflow.right ?? 0, overflow.top ?? 0, overflow.bottom ?? 0);
      const clips = (caption.overflow_style ?? "visible") !== "visible";
      const selfOverflow = clips && ((caption.scroll_overflow_x ?? 0) > 0 || (caption.scroll_overflow_y ?? 0) > 0);
      if (worst > 0.5 || selfOverflow) {
        violations.push({ frame: entry.frame, id: caption.id, kind: "region", overflow, scroll_x: caption.scroll_overflow_x, scroll_y: caption.scroll_overflow_y });
      }
      // The drawn scene is an obstacle too: a caption that lands on a block, a leader or a glyph is
      // a defect even when it sits inside the region its layout declared.
      if (caption.obstacle_hit) {
        violations.push({ frame: entry.frame, id: caption.id, kind: "obstacle", obstacle: caption.obstacle_hit });
      }
    }
  }
  const captionsMeasured = measured.reduce((total, entry) => total + entry.captions.length, 0);
  // A composition that fails to mount reports no captions and no violations, which used to read as
  // clean. A film with nothing measured is a failure of the measurement, not a pass.
  if (captionsMeasured === 0) {
    violations.push({ frame: -1, id: "none", kind: "no_captions", detail: "the composition reported no caption text elements" });
  }
  const report = {
    language: inputProps.language,
    composition: { width: composition.width, height: composition.height, fps: composition.fps, durationInFrames: composition.durationInFrames },
    declared_regions: inputProps.captionRegions ?? [],
    frame_stride: 1,
    frames_total: composition.durationInFrames,
    frames_measured: measured.length,
    captions_measured: captionsMeasured,
    obstacles_measured: measured.reduce((total, entry) => Math.max(total, entry.captions[0]?.obstacles_measured ?? 0), 0),
    min_obstacle_clearance: measured.reduce((lowest, entry) => {
      for (const caption of entry.captions) {
        if (caption.obstacle_clearance !== null && caption.obstacle_clearance !== undefined) {
          lowest = Math.min(lowest, caption.obstacle_clearance);
        }
      }
      return lowest;
    }, Number.POSITIVE_INFINITY),
    min_obstacle_clearance_against: measured.reduce((closest, entry) => {
      for (const caption of entry.captions) {
        if (caption.obstacle_clearance !== null && caption.obstacle_clearance !== undefined && caption.obstacle_clearance <= closest.clearance) {
          closest = { clearance: caption.obstacle_clearance, id: caption.obstacle_nearest ?? "", frame: entry.frame };
        }
      }
      return closest;
    }, { clearance: Number.POSITIVE_INFINITY, id: "", frame: -1 }),
    leader_length_spread: leaderSpread,
    // Named for what it measures: the artwork's box against the band it was fitted to. It cannot
    // fail while the layout is derived from that band, so it is not the coverage claim; frame_ink is.
    band_box_fill: { ...unionFill, band_top: bandTop, band_bottom: bandBottom },
    separation_floors: separationFloors,
    // The tightest text-box edge margin over the whole film, per edge, with margin furniture
    // excluded. A single frame would read whatever that frame happens to paint.
    text_edge_margins: measured.reduce((worst, entry) => {
      const edges = entry.text_edge_margins;
      if (!edges) return worst;
      for (const edge of ["left", "top", "right", "bottom"]) {
        const value = edges[edge];
        if (typeof value !== "number") continue;
        if (worst[edge] === null || value < worst[edge]) {
          worst[edge] = value;
          worst[`${edge}_frame`] = entry.frame;
        }
      }
      return worst;
    }, { left: null, top: null, right: null, bottom: null }),
    frame_ink: frameInk,
    union_overflow: unionOverflow,
    band_applicability: bandApplicability,
    // The worst frame's strip is kept as a diagnostic; the judgment above uses the settled one.
    void_band: worstVoid,
    void_limit: settledVoidLimit,
    refusal,
    settled_void: settled?.void_band ?? null,
    settled: { frame: settled?.frame ?? -1, index: settledIndex },
    swiss_fill: swissFill,
    swiss_fill_diagnostic: swissFillDiagnostic,
    obstacle_ids: measured[measured.length - 1]?.obstacle_ids ?? [],
    complete: measured.length === composition.durationInFrames,
    measured,
    violations,
    clean: violations.length === 0,
  };
  // A metric with no evidence behind it prints as a zero, and a zero reads as a measurement. Name
  // the vacuous ones per film instead, so a pass cannot report "0 px clearance" for a film where no
  // clearance was ever measured. The rulings that made this necessary: a vacuous case must be named
  // as vacuous rather than reported as a zero.
  // PAIRWISE OBSTACLE OVERLAP, every drawn obstacle against every other, on every frame. Two
  // sentences sat on top of each other for 149 frames while this report read zero violations: the
  // checks that existed measured each object against its lane and its neighbour in the same column,
  // and neither of them compares two objects that share a column. The overlap is named with both
  // ids, both rects and the overlapping area, so the defect cannot be read as a rounding.
  const overlaps = [];
  for (const entry of measured) {
    const boxes = (entry.obstacle_boxes ?? []).filter((box) => box && box.id);
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i];
        const b = boxes[j];
        // A box drawn inside another is one object, not two: the row and the number it carries are
        // the same drawing, and their nesting is the layout's, not an overlap.
        if ((a.ancestors ?? []).includes(b.id) || (b.ancestors ?? []).includes(a.id)) continue;
        const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (width >= 1 && height >= 1) {
          overlaps.push({ frame: entry.frame, a: a.id, b: b.id, width: Math.round(width), height: Math.round(height), a_rect: a, b_rect: b });
        }
      }
    }
  }
  if (overlaps.length > 0) {
    const first = overlaps[0];
    violations.push({
      frame: first.frame,
      id: first.a,
      kind: "obstacle_overlap",
      detail: `${overlaps.length} overlapping obstacle pairs over ${new Set(overlaps.map((entry) => entry.frame)).size} frames; first at frame ${first.frame}: ${first.a} and ${first.b} share ${first.width} x ${first.height} px`,
      overlaps: overlaps.slice(0, 20),
    });
  }
  // A CAPTION'S LINES ARE BALANCED. A last line shorter than a third of the lane it wraps in is a
  // violation named with both numbers: a one-word last line is a caption the layout did not lay out,
  // and the fix is the text or the lane, never dropping a word to make the count fit.
  const unbalanced = [];
  for (const entry of measured) {
    for (const caption of entry.captions ?? []) {
      const rects = caption.line_rects ?? [];
      if (rects.length === 0 || (caption.lines ?? 0) < 2) continue;
      const rows = [];
      for (const rect of rects.slice().sort((a, b) => a.top - b.top)) {
        const row = rows.find((candidate) => Math.abs(candidate.top - rect.top) <= 14);
        if (row) {
          row.left = Math.min(row.left, rect.left);
          row.right = Math.max(row.right, rect.right);
          row.bottom = Math.max(row.bottom, rect.bottom);
        } else {
          rows.push({ ...rect });
        }
      }
      if (rows.length < 2) continue;
      const lane = caption.declared_region?.width ?? caption.text_rect?.width ?? 0;
      const last = rows[rows.length - 1];
      const lastWidth = Math.round(last.right - last.left);
      if (lane > 0 && lastWidth < lane / 3) {
        unbalanced.push({ frame: entry.frame, id: caption.id, lane: Math.round(lane), last_line: lastWidth, floor: Math.round(lane / 3), lines: rows.length });
      }
    }
  }
  if (unbalanced.length > 0) {
    const first = unbalanced[0];
    violations.push({
      frame: first.frame,
      id: first.id,
      kind: "caption_last_line",
      detail: `a caption's last line is ${first.last_line} px in a ${first.lane} px lane, under the ${first.floor} px floor (one third): ${unbalanced.length} caption frames`,
      unbalanced: unbalanced.slice(0, 20),
    });
  }

  const vacuous = [];
  if (!Number.isFinite(report.min_obstacle_clearance)) vacuous.push("min_obstacle_clearance: no caption measured an obstacle clearance");
  if (report.leader_length_spread === null || report.leader_length_spread === undefined) vacuous.push("leader_length_spread: the film draws no leaders");
  if (!report.settled_void) vacuous.push("settled_void: no settled void band was measured");
  if (bandApplicability.applies && (!report.union_overflow || !report.union_overflow.band)) vacuous.push("union_overflow: no union band to compare");
  if (!bandApplicability.applies) vacuous.push(`union_overflow: not applicable - ${bandApplicability.reason}`);
  if (!(report.band_box_fill?.band > 0)) vacuous.push("band_box_fill: no band was measured");
  if (report.swiss_fill === null || report.swiss_fill === undefined) vacuous.push("swiss_fill: not a swiss composition");
  if (report.frame_ink === null || report.frame_ink === undefined) vacuous.push("frame_ink: no ink was sampled");
  report.vacuous = vacuous;
  // The rules above are evaluated after the report object is built, so its own clean flag was read
  // before they ran. Recompute it from the violations that actually exist.
  report.clean = violations.length === 0;
  writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ language: report.language, frames: measured.length, captions: captionsMeasured, violations: violations.length, clean: report.clean, vacuous }));
}

await shutdown(0);
