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
for (const [propsPath, outPath] of pairs) {
  const inputProps = JSON.parse(readFileSync(propsPath, "utf8"));
  const composition = await selectComposition({ serveUrl, id: "VisualLanguage", inputProps, browserExecutable });
  // One long-lived page is cheapest, but a heavy composition can kill it mid-film, and then the
  // whole measurement dies with no numbers at all. CLIPFORGE_MEASURE_CHUNK reopens the page every N
  // frames, and a frame whose page died is retried once on a fresh page, so a crash costs one frame
  // instead of the film.
  const chunkSize = Number(process.env.CLIPFORGE_MEASURE_CHUNK ?? 0);
  let page = await openSeekPage({ serveUrl, composition, inputProps, browserExecutable });
  // Every frame, not a sample. Two frames (the middle and the last) passed a caption that left its
  // region on every frame in between, and an empty violations array then read as clean evidence.
  const frames = Array.from({ length: composition.durationInFrames }, (_, index) => index);
  const measured = [];
  try {
    for (const frame of frames) {
      if (chunkSize > 0 && frame > 0 && frame % chunkSize === 0) {
        await page.close?.();
        page = await openSeekPage({ serveUrl, composition, inputProps, browserExecutable });
      }
      let state;
      try {
        state = await page.seek(frame);
      } catch (error) {
        console.warn(`frame ${frame}: ${error.message}; reopening the page once`);
        await page.close?.();
        page = await openSeekPage({ serveUrl, composition, inputProps, browserExecutable });
        state = await page.seek(frame);
      }
      measured.push({
        frame,
        captions: state.caption_fit ?? [],
        labels: state.label_collisions ?? [],
        headlines: state.headline_collisions ?? [],
        headline_boxes: state.headline_boxes ?? [],
        headline_zones: state.headline_zones ?? [],
        card_styles: state.card_styles ?? [],
        numerals: state.numerals ?? [],
        label_boxes: state.label_boxes ?? [],
        obstacle_boxes: state.obstacle_boxes ?? [],
        leaders: state.leader_lengths ?? [],
        union: state.union_box ?? null,
        union_bottom_id: state.union_bottom_id ?? null,
        void_band: state.void_band ?? null,
        obstacle_ids: state.obstacle_ids ?? [],
      });
    }
  } finally {
    await page.close?.();
  }
  const violations = [];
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
  // Leaders belong to the annotated diagram languages; a language that draws none is not failing
  // a leader gate, it simply has none to check, and the table reports the count.
  const leaderLanguages = new Set(["iso-infographic", "blueprint"]);
  // Fill is measured on the settled frame, not on the fullest transient one. An entrance is not a
  // composition: a card flying into place can cross the whole band and say nothing about how much
  // of it the drawing uses. The settled frame is the last one measured, with the headline and the
  // caption excluded from the union because they are what defines the band in the first place.
  const settled = measured.length > 0 ? measured[measured.length - 1] : null;
  const settledBand = settled ? bandFor(settled.frame) : { top: bandTop, bottom: bandBottom, height: bandHeight };
  const unionFill = (() => {
    if (!settled || !settled.union) return { ratio: Number.NEGATIVE_INFINITY, frame: -1, height: 0 };
    const height = Math.min(settled.union.bottom, settledBand.bottom) - Math.max(settled.union.top, settledBand.top);
    const ratio = Math.round((Math.max(0, height) / settledBand.height) * 1000) / 1000;
    return { ratio, frame: settled.frame, height: Math.round(Math.max(0, height)), band: settledBand.height };
  })();
  if (!sceneIsArtwork) {
    // nothing to check: the statements are the scene here
  } else if (!Number.isFinite(unionFill.ratio)) {
    violations.push({ frame: -1, id: "union", kind: "no_union", detail: "the composition reported no drawn scene to measure" });
  } else if (unionFill.ratio < 0.85) {
    violations.push({ frame: unionFill.frame, id: "union", kind: "union_fill", detail: `the drawn scene fills ${Math.round(unionFill.ratio * 100)}% of the settled band (${unionFill.height} of ${unionFill.band} px)` });
  }
  // Fill is not the only thing: a drawing that fills the band by spilling over the headline or into
  // the caption is not composed, so containment is checked on the same box.
  // Containment is every frame, entrance included, and it is checked on what is drawn rather than on
  // the union box: the band is read per frame, and a card that dips below the caption zone during
  // the entrance is an element colliding with the caption even though the settled frame is clean.
  let unionOverflow = { over: 0, frame: -1, top: 0, bottom: 0, id: "" };
  for (const entry of measured) {
    const band = bandFor(entry.frame);
    for (const box of [...(entry.obstacle_boxes ?? []).filter((item) => item.id !== "headline"), ...(entry.label_boxes ?? [])]) {
      const over = Math.max(0, Math.round(band.top - box.top), Math.round(box.bottom - band.bottom));
      if (over > unionOverflow.over) unionOverflow = { over, frame: entry.frame, top: box.top, bottom: box.bottom, id: box.id, band: `${band.top}-${band.bottom}` };
    }
  }
  if (sceneIsArtwork && unionOverflow.over > 0) {
    violations.push({ frame: unionOverflow.frame, id: unionOverflow.id || "union", kind: "union_overflow", detail: `${unionOverflow.id} runs ${unionOverflow.over} px outside the band (${unionOverflow.top}-${unionOverflow.bottom} against band ${unionOverflow.band})` });
  }
  // A hole in the picture is a defect a fill ratio cannot see. The floor is a share of the band: an
  // empty horizontal strip taller than this is the composition giving up its middle.
  const VOID_FLOOR = 0.1;
  const worstVoid = measured.reduce((worst, entry) => {
    if (!entry.void_band) return worst;
    return entry.void_band.gap > worst.gap ? { ...entry.void_band, frame: entry.frame } : worst;
  }, { gap: 0, top: 0, bottom: 0, frame: -1 });
  if (sceneIsArtwork && worstVoid.gap > Math.round(bandHeight * VOID_FLOOR)) {
    violations.push({ frame: worstVoid.frame, id: "void", kind: "void_band", detail: `an empty band ${worstVoid.gap} px tall between y ${worstVoid.top} and ${worstVoid.bottom}, over the ${Math.round(bandHeight * VOID_FLOOR)} px floor` });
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
    union_fill: { ...unionFill, band_top: bandTop, band_bottom: bandBottom },
    union_overflow: unionOverflow,
    void_band: worstVoid,
    obstacle_ids: measured[measured.length - 1]?.obstacle_ids ?? [],
    complete: measured.length === composition.durationInFrames,
    measured,
    violations,
    clean: violations.length === 0,
  };
  writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ language: report.language, frames: measured.length, captions: captionsMeasured, violations: violations.length, clean: report.clean }));
}
