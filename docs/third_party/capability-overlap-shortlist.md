# Capability overlap: shortlist review (Round 39, section 6, first pass)

The generated map (`capability-overlap.json`) records twelve mechanisms and marks nine judgement fields unset. This
page fills those fields for the three mechanisms that block the most Lemo styles and have no ClipForge module named
for them: `three_spatial` (96 of 99 styles), `geospatial_data` (81) and `canvas_drawing` (77).

Everything below comes from reading the named file at the pinned revision. Where a field would need a render to
settle, it says so instead of guessing.

## three_spatial

### Opus Motion Library `src/motions/3d/globe-3d.tsx` at `7bde15aa904671fb0a1a06c2d88e7012dbab2069`

408 lines. A shaded three.js globe with a day/night terminator, atmosphere rim, great-circle arcs and camera moves.

- License: library root MIT; the file carries no third-party credit header, so nothing in it points at Lemo docs or
  prompts. Recorded as MIT with the library's own caveat that a header would say otherwise.
- Dependency closure: `react`, `remotion`, `three`, and seven internal kits — `core/ease`, `core/fonts`,
  `core/random`, `core/r2-pr2-kit`, `core/stage`, `core/three-kit`, `core/types`. No other third-party package.
- Actual parameterization: a typed props object with points (`{name, lat, lon, color}`), arcs
  (`{from, to, at, color}`), a `focus` (`{lat, lon, at, label, zoom}`), `textureSrc`, and six colour props.
- Semantic input compatibility: needs geographic points and arcs, or an equirectangular texture. ClipForge's render
  inputs carry no geo entities, so adopting it means a new input type in the plan, not a mapping of existing fields.
- Timing semantics: `useCurrentFrame` only, `durationInFrames: 240` at 30 fps (8 s). No wall-clock, no
  `Math.random()` without a seed in the drawing path.
- Portrait behaviour: `core/three-kit` builds its camera from `useVideoConfig()` and sets
  `camera.aspect = size.width / size.height`, so a 9:16 stage is geometrically correct, but the arc and label
  placement is tuned for the 16:9 framing and has not been rendered at 9:16. Unverified, not "works".
- Language behaviour: labels are drawn with the library's `fonts` stack; Arabic shaping and bidi are unverified.
- Determinism: frame-driven with seeded `scatter`/`random` helpers, so it is expected to be deterministic; not
  measured here, and the project's own determinism diagnostic would have to run on it.
- Resource requirements: a three.js scene rendered per frame — GPU-bound, and the heaviest kind of component in the
  library.
- Existing ClipForge overlap: none. ClipForge's creative path is 2D today.
- Adaptation cost: high — new input type, a GPU dependency, and a re-framing pass for 9:16.
- Reason: rejected for the V3 tranche because section 11 of the amendment forbids GPU effects, and retained as the
  reference implementation for whatever later tranche reopens 3D.

### Lemo-Opuscar, the 96 styles that declare `three_spatial`

Not read per style. Their code is MIT and their Markdown is CC BY-NC 4.0 at the pinned revision, so any reuse of the
technique as described in a style document carries the non-commercial condition. No candidate recorded until a
specific style's engine file is read.

## geospatial_data

### Opus Motion Library `src/motions/map/choropleth-fill.tsx` — rejected for this mechanism

271 lines, SVG only, no three.js and no projection code: it draws a grid of rounded `rect` cells with a legend and a
gradient scale. It is a data-grid visual that happens to live in the `map` category, so the keyword match is a false
positive at the motion level. Recording it as geospatial capability would be exactly the mistake the amendment warns
about, importing an implementation because it has the right name.

### Opus Motion Library `src/core/r2-pr2-kit` — the real geo capability

403 lines, and the whole module imports only `react` (`useEffect`, `useState`). No three.js, no map library, no
geodata package.

- License: MIT, no third-party header.
- Dependency closure: `react` only. `globe-3d` supplies the three.js side and this kit supplies the geography.
- Actual parameterization: functions rather than props — `llToVec(lat, lon)` returns a unit-sphere vector;
  `arcPoint(a, b, t, rise, radius)` interpolates a great circle with a lift; `earthMask()` returns a 1024x512 RGBA
  raster where R is land coverage, G is coast and terrain noise, B is city-light intensity and A is elevation noise,
  built from polygon fill; `EARTH_W`/`EARTH_H` are its dimensions and `CITY_LIGHTS` is a baked point list.
- Semantic input compatibility: latitude and longitude in degrees. That is a small, explicit input type, and it is
  the only geo vocabulary in the kit.
- Timing semantics: none. The geography is time-independent; the mask is built once per module load from pure maths
  and cached in a module-level variable.
- Portrait behaviour: not applicable to the maths. The raster is equirectangular and aspect-independent; framing is
  the consumer's problem.
- Language behaviour: none, there is no text in the module.
- Determinism: pure arithmetic plus seeded `hash01`/`vnoise`/`fbmN`; the cached mask makes repeat calls identical.
- Resource requirements: a 1024x512 `Uint8Array` (about 0.5 MB) built once, CPU only, no GPU.
- Existing ClipForge overlap: none.
- Adaptation cost: moderate and bounded. It is self-contained arithmetic with one dependency, so it could be vendored
  with attribution if a later tranche needs geography; the tranche does not.
- Reason: recorded as the real geospatial candidate. Not adopted, because nothing in the V3 scope renders geography.

### ClipForge — none

Nothing in `apps/renderer/src/hero` or `src/clipforge/hero` is named for maps or geography. `caption_geometry.py`
matched only because it contains the letters "geo" inside "geometry", which is why the generator's rule no longer
accepts bare `geo`.

## canvas_drawing

### Opus Motion Library `src/motions/text/handwrite-on.tsx` — partial fit

184 lines. Canvas appears only for text measurement (`ctx.measureText`), deliberately re-measured every frame so a
width taken before the web font loaded cannot stick. The visible drawing is SVG `<text>` with per-glyph reveal,
wobble and an optional halo, over `PaperTexture`. So it is a handwriting reveal, not a canvas paint pipeline, and it
covers the whiteboard end of `canvas_drawing` rather than brush, ink or paint work.

- License: MIT, no third-party header.
- Dependency closure: `react`, `remotion`, `core/ease`, `core/fonts`, `core/random`, `core/stage`, `core/types`.
- Parameterization: text, font choice, glyph timing (`framesPerGlyph`, "video4 ≈ 1.75 f @30fps"), halo, paper.
- Semantic input: a string and timing; maps directly onto ClipForge's motion-graphic text input.
- Timing: `useCurrentFrame`, `durationInFrames: 120`.
- Portrait: stage-relative units (`u`) throughout; not rendered at 9:16 here.
- Language: per-glyph reveal assumes a glyph order; Arabic joining and RTL order are unverified and likely wrong
  without shaping.
- Determinism: seeded `rng`/`wobble`, frame-driven; expected deterministic, unmeasured.
- Resources: light, SVG plus canvas measurement.
- Existing ClipForge overlap: the text stack and glyph work is adjacent but not the same mechanism.
- Adaptation cost: low for Latin handwriting, higher for Arabic.
- Reason: kept as a candidate for the handwriting case; it does not cover painting.

### Opus Motion Library as a whole — the drawing is SVG, not canvas

Counted over the tree at the pinned revision: 232 of 617 motion files draw with `<svg>`, 5 use a 2D canvas context,
and 3 use `THREE.CanvasTexture`. Reading the five: `woodcut-carve`, `chart-to-installation` and `last-object-drop`
build canvas textures for image and 3D effects, while `iso-ground-title` and `handwrite-on` use canvas only to measure
text. In the core kits, `image-kit` (899 lines, `buildPlate(W, H, opts)` returning a procedural `PlateScene`) and
`r2-x14-kit` reach for a canvas at the same two purposes: measuring text and reading pixels with
`{willReadFrequently: true}`.

So the library has no canvas paint pipeline. Its drawing language is SVG, with three.js for the 3D work and canvas as
an auxiliary for measurement and texture generation. That means `canvas_drawing` as Lemo means it — paint, brush, ink
— has no candidate in the Opus library either, and the honest conclusion for the mechanism is that it is absent from
both sources rather than hidden under a different name.

## What this pass did not settle

Nothing here has been rendered, and no candidate has had its determinism measured. The three mechanisms still count
as unreviewed in the generated map; this page records a first read, not an adoption decision, and it changes no
production binding.
