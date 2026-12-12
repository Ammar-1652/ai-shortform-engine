# Round 38 V3.0 tranche 1 ledger

Baseline: `round-38-v3.0-lemo-opuscar`, stacked on the reviewed round-37 head
`1289ae3d8cd21547647e9f74e65b4b0fd5c7e570`. PR #39 is untouched. Nothing is pushed or merged.

## Environment facts (this checkout)

- Python 3.11.18 through `uv sync --python 3.11`; the system interpreter is 3.10.
- `pnpm install --frozen-lockfile` failed on pnpm 12 with `ERR_PNPM_IGNORED_BUILDS`
  (esbuild) because pnpm 12 no longer reads `pnpm.onlyBuiltDependencies` from
  `apps/renderer/package.json`. Fixed in 3.5: the reviewed approval now lives in
  `apps/renderer/pnpm-workspace.yaml`, and the frozen install passes with no flag.
  A durable fix is still owed.
- Chrome is present at `/usr/bin/google-chrome`; Remotion's headless shell downloads
  on demand, so browser tests can run here.
- The full pytest suite does not fit in one 120s command on this box; it must be run in
  chunks. Vitest, ruff, mypy and `clipforge schema check` are fast.

## Done

### 2.C Shared sticky-grid layout and geometry (commit 4bacae4)

The defect was real and in the place the amendment named. `StickyGrid` clamped card
size with `Math.max(120, ...)` / `Math.max(100, ...)`, so a four-card grid in a 420px box
painted 480px of cards, while `motion_graphic_occupied_bounds` assumed the grid stayed
inside the declared box.

- `src/clipforge/hero/creative_layout.py` is the single resolver: cards, gap, entry
  travel, border, shadow, content extent and occupied extent, or a rejection.
- `apps/renderer/src/hero/creative-layout.ts` mirrors it exactly.
- `apps/renderer/src/hero/creative-layout.fixtures.json` is read by both the pytest and
  the Vitest test, so the two implementations cannot drift silently.
- `advanced.py` rejects a grid that cannot hold its cards before authorization, and
  computes occupied bounds from the resolver.
- `CreativeMotion.tsx` renders cards from the resolved layout and no longer clamps.
- `configs/editorial/motion-recipes.json` reference digest updated, and the new module
  added to `REFERENCE_SOURCE_PATHS`, because `CreativeMotion.tsx` is fingerprinted.

The parameter gate in `MotionGraphicParameters.validate_for_template` already rejects
fields a component ignores; no advertised-but-ignored parameter was found among the
admitted sets.

### 2.B Looping video source-frame semantics (commit 4bacae4)

`GraphicAssetPlayback` passed `startFrom = sourceStart + (localFrame % availableFrames)`
to `OffthreadVideo`, which advances on its own frame context, so the source clock advanced
twice. Now `startFrom` is a fixed source offset:

- looping: Remotion `Loop` with `durationInFrames = availableFrames`, which yields exactly
  `sourceStart + (localFrame % availableFrames)`;
- non-looping: trimmed to the probed window, so end-of-asset is an explicit absence
  instead of a held last frame;
- `creativeAssetPlaybackFrame` / `creativeAssetAvailableFrames` document the single
  progression and are unit-tested.


### 2.A Genuine out-of-order frame determinism (in progress)

The old diagnostic was confirmed hollow: `renderFrames({frames: order})` sorts its
list inside `validateSelectedFrames`, so every "order" ran sequentially.

Replaced with two layers:

1. Pixel layer (`render-creative-determinism.mjs` + `png-pixels.mjs`). Every frame in
   every order is requested as its own `renderStill` call, so the request order is the
   order the renderer receives. Frames are chosen from the authorized event interval
   (entrance, progression, hold, exit), decoded with a dependency-free PNG reader, and
   compared with a stated tolerance (max channel delta 2, mean 0.5, justified by
   `swangle` anti-aliasing on an otherwise lossless path). Blank frames, missing frames
   and an all-identical frame set fail the run. One order is replayed by a browser that
   Remotion launches for itself, which is the independent-process comparison.
2. Accumulated-state layer (`creative-seek-harness.mjs`). One persistent page and one
   mounted component instance are seeked through each order via
   `window.remotion_setFrame`, recording the frame requests the page actually received
   and the geometry, opacity and transform the component paints per frame.

Validated so far, with real runs on this box:

- Primitive smoke over frames 33/40/45/52 of a kinetic-typography event: ink 0.0206,
  0.0324, 0.0528, 0.0465; reordered requests and an independently launched browser
  both compared equal with max channel delta 0; the page's recorded request order was
  exactly the order issued.
- `png-pixels` unit tests: 4 passed, including a real encoded PNG, a 3-level channel
  change rejected by tolerance, ink measurement and a non-PNG rejection.

Open and not claimed: the accumulated-state layer is **inconclusive** in this
environment. The persistent page accepted every seek and recorded the right order, but
the painted signature was identical for every frame, even after waiting two animation
frames for React to commit. Until that is understood, the report marks
`state_probe.conclusive = false` and the run does not count that layer as evidence.
The authorized end-to-end path (the chrome test that builds a real batch) has not been
run yet, so no full-suite or browser-suite result is claimed for 2.A.

## Not started

Nothing from the amendment or sections 3-4 at the time this line was written. That was true then and is
stale now: all of it was built later in this tranche. Read the "Tranche closeout" section at the end of
this file for what is done, what is proven and what is still open.

## Validation run in this tranche (actual commands)

- `uv run pytest -q tests/test_creative_motion_engine.py` -> 17 passed.
- `uv run pytest -q tests/test_advanced_hero.py tests/test_direction.py tests/test_treatment.py tests/test_treatment_assets.py tests/test_treatment_observations.py tests/test_treatment_revisions.py` -> 110 passed.
- `pnpm vitest run` -> 74 passed, 14 files (65 before this tranche).
- `pnpm typecheck` -> clean. `uv run ruff check .` -> clean. `uv run ruff format --check .` -> clean.
- `uv run mypy` -> clean, 306 files. `uv run clipforge schema check` -> schemas match.
- No full-suite or browser run has been claimed; none was completed.

## Accumulated-state layer (2.A) — root cause and fix

`window.remotion_setFrame(frame, composition, attempt)` keys its frame state by the
**composition id string**, not the composition object. Remotion's own renderer passes
`composition.id` (`@remotion/renderer` `render-still.js`, `render-frame-with-option-to-reject.js`);
`remotion/dist/cjs/TimelineContext.js` writes `setFrame((s) => ({...s, [composition]: f}))`.
The harness passed the whole `VideoConfig` object, so the state was written under the key
`"[object Object]"` and the mounted composition kept reading frame 0. Every seek returned the
same painted DOM.

After passing `composition.id`, the same persistent page paints distinct frames: at frames
10/45/60 of the kinetic-typography smoke the first word span reports
`opacity 0 / 1 / 0` and `translateY 72px / 0px / 0px`, with root markup lengths 1012/1014/1008.

## Environment blocker: pinned caption fonts are not present in this sandbox

`tests/test_advanced_hero_chrome.py` cannot render here. The render stops in
`apps/renderer/scripts/caption-fonts.mjs` before any frame is produced:

    Error: caption font hash changed: clipforge-dejavu-bold.ttf; use a new reviewed font recipe

Checked facts:
- `/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf` hashes `d1c3ff99f1e1ce18…`,
  the recipe pins `b5d64817b6331723…`.
- `/usr/share/fonts/noto-cjk/NotoSansCJK-Bold.ttc` and
  `/usr/share/fonts/noto/NotoSansArabic-Bold.ttf` are absent entirely.
- Downloaded `dejavu-fonts-ttf-2.37` (`e6476c1b80502924…`) and upstream
  `NotoSansArabic-Bold.ttf` (`0797be53027e43c8…`) also do not match the pinned hashes.

The guard refuses unreviewed font substitution by design, so bypassing it would invalidate every
visual proof it protects. The chrome suite (13 render tests plus the review page test) and the
end-to-end `render-creative-determinism.mjs` run stay unverified in this sandbox until the pinned
fonts are installed or `CLIPFORGE_CAPTION_FONT_DIR` is pointed at them.

## 2.D first measurement: the text stack paints outside both its rectangle and the canvas

`apps/renderer/scripts/measure-text-stack-bounds.mjs` mounts the diagnostic composition in real
Chrome, seeks frames through `window.remotion_setFrame(frame, composition.id, attempt)`, and unions the
client rectangles of every visible painted element inside the diagnostic root.

Configuration: `text_stack_3d` at the admitted maxima `depth_px 80`, `layer_count 8`,
`perspective_permille 500`, `rotation_x_deg 20`, `rotation_y_deg 20`, text
"Dimensional typography evidence for the whole run text stack", declared rectangle
x 80, y 620, width 920, height 420 (right 1000, bottom 1040) on a 1080x1920 canvas.

Measured painted bounds:

| frame | left | top | right | bottom | width | height |
|---|---|---|---|---|---|---|
| 30 | 149.6 | 486.5 | 1378.1 | 1211.7 | 1228.5 | 725.3 |
| 40 | 80.0 | 508.6 | 1126.9 | 1145.0 | 1046.9 | 636.4 |
| 50 | 57.5 | 554.4 | 1000.0 | 1231.6 | 942.5 | 677.2 |
| 58 | 57.5 | 554.4 | 1000.0 | 1231.6 | 942.5 | 677.2 |

The declared rectangle is not a bound on the transformed text: at frame 30 the painted right edge is
1378.1, 378 px past the declared right edge and 298 px past the 1080 px canvas edge, and the painted
top is 486.5, 133 px above the declared top. Frames 40-58 still exceed the declared bottom by 105-192 px.
So at the admitted maxima the stack is clipped by the frame edge and its declared geometry is wrong by
hundreds of pixels. This is the exact failure 2.D warns about, and it needs either a resolved bounds
contract or rejection of configurations that cannot fit.

## 2.D fix: one resolver for the transformed text stack, and what it still misses

Added `resolveTextStackLayout` to `apps/renderer/src/hero/creative-layout.ts` and made `TextStack3D`
render through it, the same way 2.C made the grid render through `resolveStickyGridLayout`. The
resolver rejects depth that reaches the perspective plane (`layer_count * depth_px` may occupy at most
half the perspective distance), rejects an inset that leaves no content box, and returns the content
box plus the occupied extent. `TextStack3D` additionally rejects an occupied extent that leaves the
1080x1920 frame. Chosen over silently clamping because the declared geometry stays honest: a
configuration either fits with a known extent or is refused before it renders.

Re-run of `scripts/measure-text-stack-bounds.mjs` after the fix:

- Maxima (depth 80, 8 layers, perspective 500, rotation 20/20): the composition no longer paints at
  all; the resolver refuses it, so the diagnostic root is absent. Previously this painted to x 1378.1
  and y 1211.7 on a 1080x1920 frame.
- Admitted (depth 10, 4 layers, perspective 900, no rotation), declared rect x80 y620 w920 h420:
  frame 30 -> left 102.4, top 668.9, right 957.0, bottom 1121.3
  frame 40 -> left 80.0, top 620.0, right 1000.0, bottom 1106.4
  frame 50 -> left 80.0, top 620.0, right 1000.0, bottom 1094.5
  frame 58 -> same as 50
  Horizontally the painted text now stays inside the declared box. Vertically it still paints up to
  81 px below the declared bottom (1121.3 against 1040), because wrapped text can grow taller than the
  content box: the resolver bounds the depth and rotation contribution, not the line count.

So 2.D is partially done, not done. Still open: bounding the wrapped text height (the remaining 81 px),
long-text wrapping at the extremes, Arabic and mixed-direction rendering, font readiness, readable
hold duration. Those need the same harness plus the pinned fonts for the Arabic part.

Verification run: `npx vitest run` -> 15 files, 78 tests passed. `pytest tests/test_creative_motion_engine.py`
-> 17 passed after regenerating the `motion-ref-native` reference digest (now
`3046cefc74e96d6ee0204cebba66c4f1ab8f4222deb9ddfab8df618b738b47e8`).

## 2.D wrapped-height bound: partial, measured, still short

The resolver now resolves a font size against both content-box dimensions (iterating down from the
declared size until the estimated wrapped line count fits the content height) and adds whatever
vertical overflow remains to the occupied extent.

Re-measured, admitted configuration (depth 10, 4 layers, perspective 900, no rotation), declared
rect x80 y620 w920 h420:

| frame | left | top | right | bottom |
|---|---|---|---|---|
| 30 | 102.4 | 679.0 | 957.0 | 1108.7 |
| 40 | 80.0 | 620.0 | 1000.0 | 1093.8 |
| 50 | 80.0 | 620.0 | 1000.0 | 1081.9 |
| 58 | 80.0 | 620.0 | 1000.0 | 1081.9 |

Declared bottom is 1040 and the predicted occupied bottom is 1082, so the paint is 68.7 px past the
declared rectangle and 26.7 px past the predicted extent. The model still under-counts: it estimates
the wrapped block's height from a glyph-advance ratio, and the real layout also carries the per-layer
y offsets (up to layer_count * depth_px) and the 18 px text shadow, which the estimate does not
include.

So the wrapped-height bound is improved but not proven. Next step is to stop estimating and measure:
render the stack once offscreen at the resolved font size, read the actual block height, and use that
as the occupied extent (or reject). Until then 2.D stays open.

## Branch of record and commit ids

From this point `round-38-v3-lemo-handoff` is the branch of record; `round-38-v3.0-lemo-opuscar` is kept
untouched as an archive and is not built on.

The handoff reconciliation replayed this work onto the imported lemo-opuscar worktree state, so the commit
ids quoted earlier in this file belong to the archived branch. On the branch of record the same work is:

| Work | Archived branch | Branch of record |
|---|---|---|
| Sticky grid layout contract and asset clock | 4bacae4 | bc8e185 |
| Ledger state | 50fedca | 5656cb4 |
| Per-frame determinism diagnostic | 9d6dd32 | 59570e4 |
| Seek by composition id | f9868c1 | 09e646c |
| Text stack bounds measurement | b3e09f8 | 117dc40 |
| Text stack occupied extent | 9656a9c | f7c9ffe |
| Text stack font size against both dimensions | 034ee84 | 490a5e2 |
| Arch caption font provenance | ef1db76 | 31d7a23 |

The imported state itself is 4f68271, and the digest refresh after reconciliation is e7b37f7.

## 2.D measured fit: tried, broke the shipped configuration, reverted

I implemented the measured-fit design: `TextStack3D` lays the text out in a hidden block at the resolved
size, reads the real layout height, feeds it back into `resolveTextStackLayout`, and shrinks the font until
the measured block fits the content box, with a 12 px projection margin and the entrance translate folded
into the vertical extent.

It worked on the probe configuration (depth 10, 4 layers, perspective 900, no rotation): painted bounds
came inside the declared rectangle at every frame, bottom 1033.2 / 1040.0 / 1040.0 / 1040.0 against a
declared bottom of 1040, where before the change the same configuration painted to 1121.3.

It broke the configuration the suite actually renders. `tests/test_advanced_hero_chrome.py -k
text-stack-3d` failed in the determinism presence check with "event frame 12 is visually empty (ink 0);
event frame 18 (ink 0.001209); event frame 26 (ink 0.002626)" - the text had been shrunk to near-invisible.
The cause is that the inset is `ceil((projected - declared) / 2) + 12` on each axis: for the suite's box
that leaves a small content box, the fit loop then shrinks the font until it fits, and there is no
legibility floor stopping it.

Reverted to 9e3b01f. `-k text-stack-3d` passes again on that state, so the chrome suite is back to 14/14.

What the next attempt needs, in order: a margin bounded by the box (for example `min(12, floor(height *
0.05))`), a minimum legible font size that rejects the configuration instead of shrinking past it, and a
fit loop that only runs when the measured block actually exceeds the content box. Verify it against both
the probe configurations and the suite's own configuration before claiming anything.

## 2.D next attempt: the design, written down before it is built

The suite's own text-stack-3d configuration (x200 y900 w420 h260, depth 18, 4 layers, rotation_y 8,
perspective 900) already paints inside its declared rectangle: measured left 200.0, top 900.0, right 620.0,
bottom 1160.0 against a declared right 620 and bottom 1160. The overflow that 2.D found is the long-text
case (x80 y620 w920 h420, 60 characters), which paints to bottom 1121.3 against a declared 1040.

So the fix must leave the suite's configuration untouched and only act when the measured block genuinely
does not fit:

1. The content box stays the declared box; no inset from the analytic projection.
2. Measure the text block at the current font size (hidden block, same font, width and direction).
3. Project the measured block: width and height through the rotation, plus the depth offsets and the
   entrance translate, scaled by the perspective factor.
4. If the projection exceeds the declared box, shrink the font by the measured ratio, re-measure, repeat.
   Stop at `STACK_MIN_FONT_PX` (24) and throw a `CreativeLayoutError` naming the projected size and the box
   instead of shrinking past legibility.
5. Report the occupied extent as the measured projection, so the frame check stays honest.

A partial implementation of this was started and reverted before commit rather than left half-applied: the
working tree is clean at 1e2928e, tsc is clean and the hero vitest files pass (35 tests). The next attempt
starts from step 1.

### 2.D depth reserve and measured extents (commit 90b5258)

The depth allowance was being split evenly across both sides of the declared rectangle
(`insetY = (projected - declared) / 2`). The stack translates every layer behind the first left and
down, so the bottom reserve was half of what the deepest layer uses; the measured-block branch added
earlier was never reached because the component never passed `measuredBlock` into the resolver. The
content box now sits inside the declared rectangle with the full depth reserve taken off the left and
bottom edges plus the 28 px entry translate, and the text fits against the box that is left.

Measured with `apps/renderer/scripts/measure-text-stack-bounds.mjs` on 90b5258:

| case | declared | painted | verdict |
| --- | --- | --- | --- |
| long text, 80,620 920x420, depth 10, 4 layers, p900, rot 0, frames 50 and 58 | 80,620 to 1000,1040 | 80,620 to 1000,1040 | holds exactly |
| same case, frame 40 | 80,620 to 1000,1040 | bottom 1042.7 | 2.7 px below |
| same case, frame 30 (entrance) | 80,620 to 1000,1040 | bottom 1057.6 | 17.6 px below |
| shipped suite config, 200,900 420x260, depth 18, 4 layers, p900, rot_y 8, frames 40/50/58 | 200,900 to 620,1160 | 200,900 to 620,1160 | holds exactly |

Refusals from the resolver on the same commit: rotation extreme (920x420, depth 10, 4 layers, p900,
rot 20/20, long text) is refused because 58 characters need 2 lines at the 24 px floor, taller than the
26 px the declared rectangle leaves once depth and rotation are paid for; depth extreme (depth 80,
8 layers, p500) is refused because 640 px of offset reaches past the 250 px the perspective admits.

Open: the entrance frame still paints 17.6 px below the declared bottom with no rotation in play, so the
residual is the 0.58 average-glyph ratio (the real wrap needs more lines than the heuristic assumes), not
a missing rotation reserve. The fix is to calibrate that ratio from the measured block.

The Chrome suite has not been run against 90b5258. Only `-k text-stack-3d` was attempted, and it did not
finish: the run reaches the creative-determinism stage at about 100 s and the single test needs roughly
150 s, while a shell call here is capped at 120 s, so every attempt was killed mid-render. The suite is
therefore unverified on this commit; the geometry evidence above is from the bounds probe and the
resolver, not from the suite.

### 2.D entrance fit from the measured block

The residual below the declared bottom at the entrance frame came from the font fit, not from a
missing rotation reserve: at rotation 0 there is no unwind to reserve. The fit used an average glyph
advance of 0.58 em, and the rendered DejaVu face wraps the long phrase into more lines than that
predicts, so the block was taller than the content box the fit believed in.

The component now measures the real block in the browser and shrinks the font until that block fits the
content box, then hands the measurement to `resolveTextStackLayout`. The number of lines does not scale
linearly with the font size, so the shrink is measured at each step rather than derived from one ratio.

Measured with `apps/renderer/scripts/measure-text-stack-bounds.mjs`, declared rect 80,620 to 1000,1040:

| frame | before (90b5258) | after |
| --- | --- | --- |
| 30 (entrance) | bottom 1057.6 (17.6 px past) | 658 to 1011.9, inside the rect |
| 40 | bottom 1042.7 (2.7 px past) | 80,620 to 1000,1040, exact |
| 50 | 80,620 to 1000,1040 | 80,620 to 1000,1040, exact |
| 58 | 80,620 to 1000,1040 | 80,620 to 1000,1040, exact |

Font size for that case is 70 px (the heuristic picked 78, which overflowed). The shipped suite
configuration (200,900 420x260, depth 18, 4 layers, p900, rot_y 8, "A credit card costs $12.50,
Café 説明.") still holds its declared rect exactly at frames 40/50/58 and paints inside it at frame 30,
at 29 px instead of the previous 26 px.

A first attempt derived the advance ratio from one measurement and shrank by that ratio once: it dropped
the shipped configuration to font 10 and refused it, because at 65 px the phrase needs six lines and at
26 px it needs two. A second attempt iterated on a stored measurement and over-shrank the long case to
37 px. Both were reverted; the measured-per-step version is what is committed.

### Suite status and the official command

The Chrome suite verdicts on record, stated precisely: twelve came from pytest sessions that printed
their own summary line, and two (image_reveal and mask_reveal, /tmp/chrome-b5.log at 17:36:50) came from
a session that was cut while a later test was still running, so their evidence is the two pass dots
pytest printed for those tests, not a session summary. The count of fourteen is right; the evidence is
not uniform.

The suite has not been run against the current commit. A single `-k text-stack-3d` run needs about
105 s of pipeline plus a 90 s determinism stage, which is more than a shell call here allows. What was
verified on this commit instead, in separate calls and against the pipeline's own artifacts, is every
assertion that test makes about its outputs: advanced.mp4 is h264 1080x1920 at 30/1 with aac audio and
yuv420p, render-input reframing_strategy is "contain", render.log carries bundleSeconds, render-stage
events, workerRssBytes and a finished render stage, and determinism-report.json reports equivalent true,
the four requested orders, six pixel comparisons all equal, independent_process "independent", presence
0.006454/0.007857/0.007857, distinct_event_pictures 2, event_frames [26,28,30] and a state probe. That is
not a pytest verdict and is not recorded as one.

Official command, to be run wherever a process can outlive a 120 s call:

    cd <repo> && CLIPFORGE_CAPTION_FONT_DIR=<dir with the three pinned fonts> \
      .venv/bin/python -m pytest tests/test_advanced_hero_chrome.py -x -q

Preserved evidence copy of the run used above:
`/home/sandbox/cf-evidence/stack-ts3d` (source run dir:
`/tmp/pytest-of-sandbox/pytest-32/test_chrome_advanced_render_sh0/stack/work/projects/project-1/sources/source-1/advanced-hero/runs/f5dc6895-5c01-42b4-91f7-eac25d60bfda`).

Run directories, logs and pytest artifacts are evidence and are never deleted.

### Arabic and mixed direction: geometry verified, face measured, hold pending

The diagnostic composition used to hardcode the Latin stack, so a probe of Arabic text said nothing
about which face painted it. It now takes `font_family` from its input props, and the probe can load a
face with `STACK_FONT` / `STACK_FONT_FILE` and print the same string's advance in that face and in the
Latin stack.

Measured, Arabic phrase "هل يستطيع الطفل إكمال الآية؟" at 100 px: 1339.4 px in
`clipforge-noto-arabic-bold.ttf` against 1563.7 px in the Latin stack, a 224.3 px (14%) difference. The
two faces render this string differently, so a probe without the Arabic face was not measuring what the
pipeline paints.

Geometry with the real Arabic face, shipped configuration (200,900 420x260, depth 18, 4 layers, p900,
rot_y 8): font 30, frames 40/50/58 paint exactly 200,900 to 620,1160, entrance frame 30 paints inside
the rectangle (254,970.6 to 606.2,1103.1).

Mixed direction, long-text box (80,620 920x420, depth 10, 4 layers, p900, rot 0, "Café 説明 مرحبا بالعالم
12.50 USD"): font 98, frames 40/50/58 paint exactly 80,620 to 1000,1040, entrance frame 30 inside
(122.6,658 to 978,1011.9).

In the shipped pipeline the family comes from `captionFontFamily(font_identity, "typography")`
(`apps/renderer/src/hero/AdvancedHeroDraft.tsx:1080`), which resolves to
`CAPTION_FONT_FAMILY = "'Clipforge DejaVu', 'Clipforge Noto CJK', 'Clipforge Noto Arabic'"`
(`apps/renderer/src/captions/fonts.ts:9`); the Arabic glyphs come through that chain, and the pinned file
is loaded by `loadPinnedFonts` (`fonts.ts:35`). That is the code path, not a rendered result.

Still pending: the readable hold through the pipeline for Arabic, which needs a rendered Arabic advanced
run and a legibility measurement on the output, not on the diagnostic page.

### Section 3: multi-asset cards, status and one real gap

The bounded typed card list exists (`MotionGraphicAssetCard`, `src/clipforge/schemas/motion_catalog.py:160`)
and the renderer consumes it. Field by field against the brief:

| brief field | where |
| --- | --- |
| stable identity | `card_id`, unique across cards (`advanced.py:310`) |
| asset binding | `asset_id`, unique across cards (`advanced.py:312`), staged in `asset_names` (`advanced.py:915`) |
| content hash | `content_sha256`, required on resolved cards (`advanced.py:314`) |
| rights evidence | `license_record_id`, `license_status`, required on resolved cards |
| media type | `media_type` |
| optional source-in | `source_in_us`, passed to the renderer |
| probed duration | `duration_us`, required for video (`motion_catalog.py:190`) |
| playback and loop | `loop`, rejected for images (`motion_catalog.py:194`), consumed by `GraphicAsset` |
| fit and crop | `fit`, consumed by `GraphicAsset` |
| source evidence | `source_evidence_ids` |
| semantic role | `semantic_role` |
| geometry | resolved by the shared sticky-grid contract for all cards, not declared per card |
| event-local timing | `local_start_frame`, `local_end_frame_exclusive` - carried and validated, but **not read by the renderer** (`CreativeMotion.tsx` has no reference to either) |

Backward compatibility holds: a graphic without `asset_cards` falls back to `asset_id` and the repeated
single asset (`advanced.py:317`). Card contract tests: `pytest tests/test_creative_motion_engine.py -k
"card or sticky"` -> 4 passed in 1.6s on 3a27a51.

The gap to close: event-local timing is advertised on the card and ignored by the renderer, which is the
same class of defect the brief forbids in 2.C ("do not advertise parameter behavior that the renderer
ignores"). Either the renderer honours the window per card, or the gate rejects non-default values until
it does.

### Section 3: event-local card windows, honoured and measured

`StickyGrid` now gates each card's opacity to its own window: a card whose `local_start_frame` /
`local_end_frame_exclusive` do not contain the event-local frame is absent from the frame rather than
faded. The interim rejection the brief would otherwise need is not required.

Two defects surfaced while wiring the evidence, both fixed:
- `CreativeMotionGraphic` called `safeAssetName(assetName)` before dispatching sticky-grid, so a card
  list with no single staged asset threw "creative motion asset must be a staged local filename". The
  sticky branch now treats the single asset as the backward-compatible fallback only.
- the diagnostic entry passed only `assetName`, never `assetNames`, so per-card bindings could not
  resolve there.

Evidence by render, `apps/renderer/scripts/measure-sticky-window.mjs` plus a pixel measurement of the
stills (cards 448x420 at x 80 and 552, y 620, gap 24, two cards, card A window [0,6), card B [8,inf)):

| frame | event-local frame | mean red, card A region | mean red, card B region |
| --- | --- | --- | --- |
| 32 | 2 | 25.72 | 16.27 |
| 34 | 4 | 35.92 | 16.37 |
| 39 | 9 | 16.0 | 49.36 |
| 44 | 14 | 16.0 | 78.23 |

Background red level is 16. Card A is present at frames 32 and 34 and exactly background at 39 and 44;
card B is background at 32 and 34 and present at 39 and 44. So a card outside its window is absent, not
merely faded, and a card inside it is present.

Stills kept at `/tmp/sticky-frames/frame-{32,34,39,44}.png`. `pytest tests/test_creative_motion_engine.py`
-> 17 passed on the same tree.

### Arabic readable hold and section 4: the route, not yet the evidence

The readable hold needs a rendered Arabic advanced run, and the pipeline is resumable by design:
`clipforge advanced render <source_asset_id> --db <db> --work-dir <work> --resume <advanced_set_id>`
(`src/clipforge/cli/hero_advanced_cmd.py:512`). The plan is to drive it in separate calls against a
copy of the preserved stack, keeping the artifacts, then measure legibility on the output rather than on
the diagnostic page: decode a frame inside the hold interval, crop the graphic rectangle, and require the
Arabic ink to be present with contrast above the background for consecutive frames, which is what a hold
means. Nothing of that has been run yet.

Section 4, from reading the brief and the code: the builder initialises an empty diagram list, so the
direction-to-diagram path is the missing integration. The existing model to extend rather than duplicate
is `DiagramPayload` / `DiagramEvent` plus `AdvancedHeroPlanDocument.diagrams` and
`AdvancedHeroRenderInput.diagrams`, with the render side in `AdvancedHeroDraft.tsx`. The required
demonstration is a selected semantic representation reaching the builder, surviving authorization, and
appearing in rendered output. Not started.

### Arabic readable hold, measured on a rendered pipeline run

Built an Arabic stack through the normal services (Arabic transcript, alignment locale ar, approved hero,
text_stack_3d direction) and rendered it with the resumable CLI:

    clipforge hero advanced render source-1 --db <stack>/clipforge.sqlite3 --work-dir <stack>/work

Result: status rendered, advanced_set_id 9466f873-cc76-4d95-9146-01027d073089, cache_hit false,
reframing contain, blocker none, 95.7 s. The plan carried the graphic as
text_stack_3d / ar / "هل يستطيع الطفل إكمال الآية؟" at (200, 900, 420, 260), interval 0.4-1.2 s,
read_hold_frames 2.

Measured on the output, not on the diagnostic page: cropped the graphic rectangle out of every frame of
advanced.mp4 (36 frames) and measured text ink (luminance more than 40 above the region median) and the
frame-to-frame difference.

- text ink rises from 0.0001 at frame 20 to 0.0172 at frames 28-30, then falls to 0 at frame 34
- frames 29 and 30 differ by 0.02 and 0.01 in mean luminance, i.e. the same picture: the hold
- read_hold_frames is 2 and the measured hold is exactly 2 frames

Visual confirmation: the frame is real Arabic shaping, not tofu boxes - "هل يستطيع الطفل إكمال الآية؟" in
the accent colour with the darker depth layers behind it. Stills kept at /home/sandbox/cf-ar/frames/
f-{000..035}.png and /downloads/ar-hold-frame29.png; the run directory is
/home/sandbox/cf-ar/ar-stack/work/projects/project-1/sources/source-1/advanced-hero/runs/9466f873-cc76-4d95-9146-01027d073089.

One limit worth recording: the direction document's motion graphic does not accept a language field (it is
extra-forbidden), so the graphic's language comes from the alignment locale at plan time. An Arabic
graphic over an English alignment is refused by the evidence binding ("display text must equal its bound
evidence"), which is the correct guard but means the Arabic path has to start from Arabic source.

### Section 4: the direction-to-diagram path, wired at plan level

The builder used to hard-code `diagrams: list[DiagramEvent] = []`, so no direction could ever produce a
diagram. The selected option now carries typed `diagram_instructions` (`DirectionDiagramInstruction`,
`src/clipforge/schemas/direction.py`), and the builder turns each one into a `DiagramEvent` with a
`number_comparison` payload (`_diagrams`, `src/clipforge/hero/advanced_build.py`). An instruction that
cites evidence the direction does not carry is refused, so a diagram cannot introduce a number the source
does not support. No new registry and no second diagram model: it extends the existing
`DirectionOption` -> `DiagramEvent` -> `AdvancedHeroPlanDocument.diagrams` path the brief named.

Evidence at plan level, on the Arabic stack: a direction with one instruction produced
`diagrams in plan: [('diagram-comparison-1', 'number_comparison', 12, 20, 120, 1400, 840, 360)]`, i.e. the
instruction survives `save_direction_brief` and `plan_advanced_candidate` and lands in the plan.
`pytest tests/test_creative_motion_engine.py tests/test_advanced_hero.py` -> 69 passed on the same tree.

Not yet done: the rendered demonstration. The renderer side already supports `number_comparison`
(`AdvancedHeroDraft.tsx:719-734`), so the next step is `clipforge hero advanced render` on that stack and
a pixel measurement of the diagram rectangle, the same way the Arabic hold was measured.

### Section 4 rendered demonstration: the diagram reaches pixels inside the authorized rectangle

Rendered the Arabic stack, which now carries one diagram instruction in its direction document, through
the same resumable CLI route the readable hold used:

    cd <repo> && S=/home/sandbox/cf-ar/ar-stack && CLIPFORGE_CAPTION_FONT_DIR=/home/sandbox/fonts \
      .venv/bin/python -c "import sys; from clipforge.cli.main import app; \
      sys.argv=['clipforge','hero','advanced','render','source-1','--db','$S/clipforge.sqlite3','--work-dir','$S/work']; app()"

Result: status rendered, advanced_set_id 27764cf0-43d8-4224-a02c-d14ca915e391, cache_hit false, blocker
none, 101.9 s, candidate e9e4014f-8a9c-5c61-990e-f88619c260ce, 36 frames at 30/1, 1080x1920.

The chain the brief asks for, checked link by link on the artifacts rather than on the code:

- direction document -> plan: `diagrams in plan: [('diagram-comparison-1','number_comparison',12,20,120,1400,840,360)]`.
- plan -> authorized batch: `authorization.json` binds `batch_sha256` 69ffb09f62f767fc0201e1cc410c7e3b293641f95d3680a02ed47f370bc59729,
  which `sha256sum` confirms is `batch-input.json`, and that file's `items[0].input.diagrams` carries
  `diagram-comparison-1`. The authorized batch is the one containing the diagram, by hash.
- authorized batch -> candidate input: `candidates/e9e4014f-.../render-input.json` `.diagrams` carries the same event.
- candidate input -> pixels: measured below.

The event: component `number-comparison-v1`, left label "before" value 12, right label "after" value 20,
rect x 120 y 1400 w 840 h 360, interval output 400000-1200000 us, i.e. frames 12-35 of the 36-frame clip
at 30 fps.

Measurement: decoded frames from `advanced.mp4` with ffmpeg and measured the rectangle (120,1400)-(960,1760)
with PIL/numpy, the same way the Arabic hold was measured.

| frame | time | rect interior | gold border bbox | ink px inside rect |
| --- | --- | --- | --- | --- |
| 0, 6, 11 | 0-0.367 s | background green (32,125,4) | none | 53219-54675 (17.6-18.1 %), the caption line at y 1430-1527 |
| 12 | 0.400 s | panel fill (12,29,33) | (120,1400)-(959,1759) | 16903 (5.59 %) |
| 14 | 0.467 s | same | same | 16903 (5.59 %) |
| 20 | 0.667 s | same | same | 16880 (5.58 %) |
| 30 | 1.000 s | same | same | 16872 (5.58 %) |
| 35 | 1.167 s | same | same | 16947 (5.60 %) |

The rectangle is exact to the pixel. At frame 20 row y=1400 and column x=120 carry the border colour
(209,167,67) while row 1399 and column 119 are background green; row 1759 and column 959 carry the border
while row 1760 and column 960 are background. The gold border's own bounding box is (120,1400)-(959,1759),
which is 840x360 at the specified origin. The panel is absent on every frame before the interval and
present from frame 12 (the exact start, 0.400 s) to the last frame.

The two values are drawn and legible. White text bands inside the rectangle at frame 20: labels
"before" x 286-372 and "after" x 733-794 at y 1545-1571; values "12" x 315-343 and "20" x 748-778 at
y 1588-1613, 26 px cap height; the grey "vs" at x 543-566. A crop of frame 20 shows the panel with
"before 12 / vs / after 20" and the Arabic caption above it; the crop of frame 11 shows no panel.

Two limits, stated rather than smoothed over:

- the event's `output_end_us` 1200000 equals the clip's 1.2 s, so this render proves the appearance at
  frame 12 and presence through the final frame, not the exit. The exit is covered only by the interval
  gate in the component and its tests, not by pixels.
- the Arabic caption pill occupies y 1430-1509, which is inside the rectangle's top strip. It does not
  cover the comparison values (lowest caption pixel 1493, highest value pixel 1545), but diagram/caption
  collision avoidance is not implemented. Nothing in the brief asks for it; it is recorded because it is
  visible.

Stills: `/downloads/diagram-frame20.png` (crop), `/downloads/diagram-frame11-before.png` (crop),
`/downloads/diagram-full-frame20.png` (whole frame). Run directory:
`/home/sandbox/cf-ar/ar-stack/work/projects/project-1/sources/source-1/advanced-hero/runs/27764cf0-43d8-4224-a02c-d14ca915e391`.

## Tranche closeout

Branch of record `round-38-v3-lemo-handoff`, HEAD `bb67bc6efe0627c1c2a6fb22d8da8c06aa8cdd7e`, tree
clean, stacked on the reviewed round-37 head `1289ae3d8cd21547647e9f74e65b4b0fd5c7e570`. Local commits
only: nothing pushed, nothing merged, no PR retargeted, PR #39 untouched. `round-38-v3.0-lemo-opuscar`
remains an untouched archive.

| Item | State | Evidence in this file | Reproduce |
| --- | --- | --- | --- |
| Round 38 baseline reconciliation (02.4) | done | header, commit 5656cb4, digest e7b37f7 | `git log --oneline 1289ae3d..HEAD` |
| 2.A out-of-order frame determinism | done in code; verified against the pipeline's own artifacts, no pytest verdict | "2.A Genuine out-of-order frame determinism", "Suite status and the official command" | `node apps/renderer/scripts/render-creative-determinism.mjs <batch.json> <chrome> <isolation dir>`; report `determinism-report.json` in the run dir |
| 2.B looping video source-frame semantics | done, unit-tested | "2.B Looping video source-frame semantics" (commit bc8e185) | `pnpm vitest run`, `pytest tests/test_creative_motion_engine.py` |
| 2.C shared sticky-grid layout contract | done, one resolver mirrored in Python and TS, shared fixtures | "2.C Shared sticky-grid layout and geometry" (commit bc8e185) | `pytest tests/test_creative_motion_engine.py`, `pnpm vitest run` |
| 2.D dimensional typography bounds evidence | done and closed | the 2.D sections from "first measurement" to "entrance fit from the measured block" (commits 90b5258, 77b410f, 3a27a51) | `STACK_W=920 STACK_H=420 STACK_DEPTH=10 STACK_LAYERS=4 STACK_PERSPECTIVE=900 STACK_ROT_X=0 STACK_ROT_Y=0 node apps/renderer/scripts/measure-text-stack-bounds.mjs` |
| Section 3 multi-asset cards | done, per-card windows honoured and measured | "Section 3" sections (commits 139dc05, d5df333) | `node apps/renderer/scripts/measure-sticky-window.mjs` then measure the stills |
| Section 4 semantic diagram path | done: instruction -> plan -> authorization -> rendered pixels | "Section 4" sections (commit bb67bc6 and the section above) | the `hero advanced render` command in the section above, then crop (120,1400,840,360) from `advanced.mp4` |
| Arabic readable hold | done, measured | "Arabic readable hold, measured on a rendered pipeline run" | same render command on `/home/sandbox/cf-ar/ar-stack` |

What is proven, and how: every number above came from a command run on this checkout, and the pixel
claims came from decoded PNG frames rather than from reading the renderer. The two exceptions are named
where they occur: the determinism report is the pipeline's own JSON from a run driven outside pytest, and
the caption/diagram overlap is an observation, not a measurement of correctness.

What is not proven, or open:

1. No full Chrome-suite verdict on this commit. `tests/test_advanced_hero_chrome.py` has not been run
   against `bb67bc6`; the recorded fourteen passes are from earlier sessions with unequal evidence
   ("Suite status and the official command"). The official command, for a process that can outlive a
   120 s call:

        cd <repo> && CLIPFORGE_CAPTION_FONT_DIR=<dir with the three pinned fonts> \
          .venv/bin/python -m pytest tests/test_advanced_hero_chrome.py -x -q

2. The diagram's exit is not observed in pixels, only gated in code (interval end equals clip end).
3. Diagram/caption collision avoidance is not implemented (numbers in the section above).
4. An Arabic graphic cannot be drawn over an English alignment: the direction document has no language
   field (it is extra-forbidden) and the evidence binding refuses a display text that is not the bound
   evidence. Arabic work has to start from Arabic source.
5. `pnpm install --frozen-lockfile` on pnpm 12 used to fail with `ERR_PNPM_IGNORED_BUILDS`; fixed in
   3.5 by moving the reviewed build-script approval to `apps/renderer/pnpm-workspace.yaml`.
6. The pinned caption fonts are staged at `/home/sandbox/fonts` and are not committed; any run that
   measures text needs `CLIPFORGE_CAPTION_FONT_DIR` pointed at them.

Run directories, logs and pytest artifacts from this tranche are evidence and are kept:
`/home/sandbox/cf-evidence/stack-ts3d`, `/home/sandbox/cf-ar/ar-stack`, `/home/sandbox/cf-ar/frames`,
`/tmp/sticky-frames`, `/tmp/chrome-*.log`.

### One visible defect in the rendered frame: a missing emoji glyph

The top-left context line in the full frame reads with a hollow box before "What does this moment
reveal?". The character is U+2728 SPARKLES (the sparkle emoji). It is not a stray byte in the caption
text: the text itself is plain ASCII, and the box comes from the context-line typography event's `emoji`
field, which the renderer prepends unconditionally (`currentContextLine = `${line.emoji} ``,
`AdvancedHeroDraft.tsx:631`).

Coverage of the pinned faces, checked with fontTools on the staged files:

| face | U+2728 |
| --- | --- |
| DejaVu Sans Bold (`clipforge-dejavu-bold.ttf`) | absent |
| Noto Sans Arabic Bold (`clipforge-noto-arabic-bold.ttf`) | absent |
| Noto Sans CJK Bold, all ten faces (`clipforge-noto-cjk-bold.ttc`) | absent |

No font installed on this box covers it either, so the box is guaranteed for any render that carries that
emoji, not incidental to this frame.

Is the caption expected in this candidate? Yes. The direction document carries
`context_line.text = "What does this moment reveal?"` with `emoji = "✨"` at (96, 280), 48 px, for the whole
clip, and the plan carries it as a `context-line-v1` typography event. The text renders as intended; only
the emoji is undrawable.

Recorded as a named limit rather than fixed here, because the fix is a policy choice and not a geometry
one. The three options, for the next tranche to pick:

1. refuse at plan time a context-line emoji the pinned font set cannot draw (loud, keeps authored content);
2. drop it at plan time and record the drop in the plan (silent on screen, visible in the artifact);
3. add a pinned emoji face to the caption font set (draws it, changes the pinned dependency set and the
   reference digest).

### Caption and diagram sharing vertical space: an open question, not a decision

The Arabic caption pill occupies y 1430-1509 inside the diagram rectangle (120,1400,840,360). Checked
whether anything written down governs that:

- the brief names "Caption lane" and "Diagram direction" only in a list of creative controls for a visual
  language (lines 2914, 2918); it states no rule about a caption and a diagram sharing a vertical band;
- no layout contract in the code expresses one either: `StickyGrid` resolves its own box, the diagram takes
  the rectangle the direction declares, and the caption lane is resolved separately in
  `AdvancedHeroDraft.tsx`.

So the overlap is permitted by everything written and forbidden by nothing. Open question, not a decision:
should a diagram rectangle and a caption lane be mutually exclusive, and if they should, which one yields -
the diagram moves, the caption moves, or the plan refuses the combination?

### Validation note: schema export and lint had drifted on bb67bc6

Found while re-checking the tree before handing it over, and fixed in the commit that carries this
section:

- `bb67bc6` added `DirectionDiagramInstruction` and `DirectionOption.diagram_instructions` without
  re-exporting the generated schemas, so `clipforge schema check` failed on six files
  (`AdvancedHeroPlanDocument`, `AdvancedHeroRenderInput`, `DirectionDocument`, `DirectionMotionGraphic`,
  `DirectionOption`, `MotionGraphicEvent`). All six re-exported; `schema check` now matches.
- `_diagrams` annotated `"DirectionOption"` without importing it. Harmless at runtime because the module
  has `from __future__ import annotations`, wrong anyway; ruff reported F821. The name is now imported and
  the annotation unquoted.
- `ruff check src/clipforge` is clean, `ruff format --check` clean on `src/`.
  `pytest tests/test_creative_motion_engine.py tests/test_advanced_hero.py tests/test_direction.py` -> 87 passed.
- The remaining 26 ruff findings are all in `scripts/build_lemo_opuscar_inventory.py`, which came in with
  the imported worktree state (4f68271) and is untouched by this tranche. Not fixed here; recorded so the
  next reader does not think the branch introduced them.

### Correction: the Vitest suite was failing on the branch, and is fixed

Running `pnpm vitest run` on this branch before handing it over: 2 failed, 76 passed of 78, in
`src/hero/creative-layout.text-stack.test.ts`. Both failures were mine, and they were stale assertions
rather than a broken resolver: commit 90b5258 changed the contract so the depth is reserved inside the
declared rectangle (the painted result may not leave it), which makes `occupiedLeft` 0 and `occupiedBottom`
the rectangle height. The two tests still asserted the older bleeding behaviour
(`occupiedLeft < 0`, `occupiedRight > width`, `occupiedBottom > height`), which is exactly what 2.D was
fixed to stop doing.

Fixed by asserting the contract that ships: the occupied extent equals the declared rectangle
(`occupiedLeft`/`occupiedTop` 0, `occupiedRight`/`occupiedBottom` the rectangle edges) and the content box
fits inside it. The Python side already agreed - `tests/test_creative_motion_engine.py` checks
`occupied_left` against the shared fixtures and passed throughout - so only the TypeScript unit test was
behind.

`pnpm vitest run` -> 78 passed, 15 files. `pnpm typecheck` -> clean.

This also corrects the earlier "74 passed, 14 files" line in this file, which was true of an earlier tree
and was not true of this branch.

### The shared layout resolver replaced the handoff worktree's Python mirror

At the handoff, card geometry lived in two places that could disagree. `apps/renderer/src/hero/CreativeMotion.tsx`
clamped card size with `Math.max(120, ...)` / `Math.max(100, ...)` and let the cards paint outside the
declared box, while `src/clipforge/schemas/creative_layout.py` mirrored the clamp in Python
(`max(1, min(4, count))`, 80 px minimums) and reported the occupied extent as
`width + 2 * (entry_travel + border + shadow_extent)`, i.e. it assumed the bleed. Neither could refuse a
grid that did not fit, so a plan could authorize a box the renderer could not honour, which is the defect
2.C names.

`bc8e185` deleted `src/clipforge/schemas/creative_layout.py` and put one resolver in
`src/clipforge/hero/creative_layout.py`, with `apps/renderer/src/hero/creative-layout.ts` mirroring it and
both sides reading `apps/renderer/src/hero/creative-layout.fixtures.json`. The reasoning:

- a clamp cannot express "this grid does not fit". The resolver returns a layout or raises, and
  `advanced.py` refuses before authorization, so an impossible grid never reaches the renderer.
- two implementations in two languages drift silently. One fixture file read by both the pytest and the
  Vitest test turns drift into a test failure instead of a rendering bug.
- the occupied extent is computed from the same numbers that place the cards, so it cannot describe a
  layout the renderer is not drawing.

Cost, stated so it is not a surprise: the module moved and every import with it, and the old clamp's
tolerance for a four-card grid in a 420 px box is gone. Such a grid is now refused rather than drawn
overlapping, which is the behaviour the brief asks for.

## Round 39 amendment

### 3.6 Repository-wide lint: clean, scripts included

All 26 remaining Ruff findings were in `scripts/build_lemo_opuscar_inventory.py`, the file inherited from
the imported worktree. It has been rewritten (behaviour preserved, structure changed) rather than
suppressed: imports one per line, no semicolon or colon statement packing, lines within 112 characters,
no unused names.

    ruff check .            -> All checks passed!
    ruff format --check .   -> 634 files already formatted

Both run at the repository root, not restricted to `src/`, so the script defects cannot hide again.

### 7 The inventory is not an investigation: the script and the lock file now say so

Section 7 of the amendment is right about the old script: it wrote `reference_studied: True` for all 99
styles from metadata and keyword matching, and it hardcoded the upstream commit into every row without
checking what the checkout actually was. What changed, at script level:

- `docs/third_party/lemo-opuscar.lock.json` is now schema 2.0.0. Each style carries an explicit
  `maturity` object with the eleven dimensions the amendment names
  (`inventory_captured`, `source_files_inspected` as a count, `dependency_closure_reviewed`,
  `visual_grammar_understood`, `technical_reuse_strategy_decided`, `file_level_rights_cleared`,
  `shared_capability_implemented`, `production_route_implemented`, `portrait_output_rendered`,
  `creative_fidelity_evaluated`, `production_admitted`), plus `investigation.basis` and a note.
- The mechanical dimension is true and nothing else is: 99 of 99 styles have
  `inventory_captured: true`, `source_files_inspected: 0`, and every other dimension false. That is the
  honest state: the files are listed and hashed, no style has been studied.
- The old `reference_studied` flag is not deleted, it is demoted: preserved per style as
  `investigation.legacy_reference_studied` so the earlier claim is auditable without being repeated.
- Upstream identity is now a verified fact or an explicit non-fact. `build` runs
  `git -C <checkout> rev-parse HEAD` and compares it with the pinned commit; without a checkout it writes
  `identity: {verified: false, method: "no checkout supplied", reason: ...}`. The current lock file says
  `verified: false` because this environment has no upstream checkout. The pinned commit is a claim, and
  the file now says so instead of asserting it.
- `--migrate` upgrades an existing inventory without a checkout. The migration preserved the styles tree
  digest `fbb9390fb03dd8e4de049cd762efcd5112191b6f03fbde0ca424ea58c45f8586` and all 99 rows, and it
  refuses to write anything unless the membership check passes: 99 styles, 15 categories, unique ids,
  unique numbers.
- `visual_grammar` is now `recorded_in_STYLE.md_not_analyzed` instead of `documented_in_STYLE.md`, which
  read as though the grammar had been read.

Consequence for the older document: in `docs/operations/lemo-opuscar-v3-integration-ledger.md` the
"Research: done" column means the inventory was captured, nothing more. The lock file is now the
authoritative statement of what has actually been done per style, and it says none of the 99 has been
investigated.

Still open in section 7: per-style source inspection, dependency closure review, visual grammar analysis,
reuse decisions, file-level rights, and the upstream identity check, all of which need the pinned
checkout in the environment.

### Round 39: the upstream checkouts exist now, and identity is verified rather than claimed

The earlier "no checkout in this environment" was work not done, not a property of the box. Both upstreams
are now acquired at their pinned revisions:

| upstream | pinned revision | acquisition | archive sha256 | local path | acquired |
| --- | --- | --- | --- | --- | --- |
| lemo-opuscar | `439b98af08b04400f8fd8a8dd19cd773c0c96532` | `https://codeload.github.com/lemomo-ai/lemo-opuscar/tar.gz/439b98af08b04400f8fd8a8dd19cd773c0c96532` | `7ba429d3008b484534d50399e152ce58b8196980eccae075676af77fc68eca8f` | `/home/sandbox/upstreams/lemo-opuscar-439b98af...` | 2026-12-07 |
| opus-motion-library | `7bde15aa904671fb0a1a06c2d88e7012dbab2069` | `https://codeload.github.com/GovinduSasanka/opus-motion-library/tar.gz/7bde15aa904671fb0a1a06c2d88e7012dbab2069` | `a59a7e230d820c59c830cf203716f3ca154787cafa8f9816214d2073adda2d45` | `/home/sandbox/upstreams/opus-motion-library-7bde15aa...` | 2026-12-07 |

Why archives and not clones: the workspace shell refuses `git remote add` ("The workspace git remote is
managed by setup"), so a git checkout of either upstream cannot be created there. A pinned-commit tarball
is content-addressed, and the inventory now verifies identity by content rather than by a label.

What the verification actually established for lemo-opuscar: recomputing the styles tree digest over the
extracted tree gives `fbb9390fb03dd8e4de049cd762efcd5112191b6f03fbde0ca424ea58c45f8586`, which is the digest
the manifest has carried since the handoff. The content is the pinned content. 99 style directories, 15
categories, every style has a `style.json`. `docs/third_party/lemo-opuscar.lock.json` is rebuilt from that
tree and now reports `identity.verified: true` with `observed_tree_sha256` equal to `expected_tree_sha256`,
plus provenance (source, URL, archive sha256, date). `observed_commit` is null because an extracted
archive has no `.git`; the script records that rather than inventing a commit.

What exists in opus-motion-library, measured, not counted yet: `catalog.json` 1,984,900 bytes,
`styles.json` 198,020, `transitions.json` 1,714, `props-schema.json` 1,985,943,
`docs/technique-map.json` 6,327, `THIRD_PARTY_NOTICES.md` 6,722, `package.json` 4,066, and 20 entries under
`src/motions`. Establishing actual component counts and reconciling the advertised ones is section 5 work
and is not done.

Still open in section 7 after this: per-style source inspection (`source_files_inspected` is still 0 for
all 99), dependency closure, visual grammar analysis, reuse decisions and file-level rights. The checkout
now exists, so those are work rather than blockers.

### 3.1 Emoji: pinned Noto Emoji artwork replaces the hollow box

Source decision, on the evidence rather than on looks: Noto Emoji monochrome SVG from
`googlefonts/noto-emoji` at pinned commit `99701e07d3d1fe1bdbcdb14964547f0fd592966f`, artwork under
`2D/svg/` with a per-directory `LICENSE` that is Apache-2.0 ("Copyright 2013 Google, Inc."). Twemoji is
CC-BY 4.0 (attribution required) and OpenMoji is CC BY-SA 4.0 (share-alike), so Noto is the one whose
license fits production output. Apache-2.0 needs no on-screen attribution, the license travels with the
assets, the fixed `0 0 128 128` viewBox gives predictable dimensions, and monochrome art takes the
typographic colour.

The bounded set is twelve sequences, chosen to exercise resolution rather than to be a catalogue:
`2728`, `1f525`, `26a1`, `2705`, `2b50`, `1f4a1`, `1f4cc`, `1f3af`, `2764`, a skin-tone sequence
(`1f44d_1f3fb`), a ZWJ sequence (`2764_200d_1f525`) and a three-part ZWJ plus modifier sequence
(`1f3c3_1f3fb_200d_2640`).

Committed:
- `assets/emoji/noto/*.svg` plus the Apache-2.0 `LICENSE` (12 files, 30 KB total).
- `configs/emoji/noto-emoji.lock.json`: upstream repository, commit, per-file sha256, byte size, viewBox,
  codepoints, source path, license, and the policy block
  (`unsupported_optional: omit_with_recorded_reason`, `unsupported_required: actionable_validation_error`,
  `resolution: longest_match_on_codepoint_sequence`, `rendering: inline_svg_at_1em_baseline_aligned`,
  `network_at_render_time: none`).
- `scripts/fetch_emoji_assets.py` fetches at build time and writes the manifest; `--verify` re-checks every
  file hash and the license hash against it. Current run: `verified 12 assets, 0 failures`.
- `scripts/build_emoji_glyphs.py` compiles the SVGs into
  `apps/renderer/src/hero/emoji-glyphs.generated.ts` so the renderer makes no network or filesystem call;
  `--check` fails if the committed module is stale.
- `apps/renderer/src/hero/emoji-glyphs.ts` resolves a sequence by codepoint key, normalising U+FE0F/U+FE0E
  so the text form and the emoji form agree, and `requireEmojiGlyph` refuses an unpinned sequence with the
  sequence named in the error.
- `AdvancedHeroDraft.tsx` draws the glyph inline at `1em`, baseline offset `-0.125em`, and spaces it with
  `marginInlineEnd`, so an RTL context line puts it on the right and an LTR line on the left without a
  separate branch. Validation now calls `requireEmojiGlyph` on the context line, so an unsupported emoji
  fails before rendering instead of painting tofu.

Tests: `pnpm vitest run src/hero/emoji-glyphs.test.ts` -> 5 passed (every pinned sequence resolves from its
own codepoints, variation-selector normalisation, ZWJ and skin-tone sequences, refusal of an unpinned
sequence, empty input). `pnpm typecheck` clean.

Rendered proof on the Arabic stack that used to show the box, run `6dda0bd7-2d9b-4874-8463-94191c68013c`,
candidate `e9e4014f`, frame 20:

| frame 20, caption region (x 90-230, y 260-370) | before | after |
| --- | --- | --- |
| yellow pixels (R>150, G>110, B<110) | 0 | 464 |
| glyph bounding box | none (hollow white box outline) | (122,296)-(164,335), a 43x40 mark |

So the character is drawn from the pinned artwork, at the type size, on the text baseline, and the hollow
box is gone. Stills: `/tmp/emoji-out/new20-crop.png` and `/tmp/emoji-out/old20-crop.png`.

### 3.1 the plan-time rule, and why the set grew to the whole allowlist

The first pass left the refusal at renderer validation, which is later than the amendment wants. Two
changes close that:

- The pinned set is now the whole typography allowlist, 22 sequences, so `TypographyEvent.emoji` and the
  artwork set cannot drift. Parity is a test, not a convention:
  `tests/test_emoji_assets.py::test_every_allowlisted_emoji_has_pinned_artwork` reads the schema's own
  `Literal` and fails if any allowed emoji has no pinned file.
- `src/clipforge/emoji/registry.py` resolves by codepoint sequence (variation selectors dropped) and
  `require_supported_emoji` raises `MediaError` naming the sequence and pointing at the manifest. The
  typography builder in `advanced_build.py` calls it for every event before returning, so an undrawable
  emoji is refused while planning, before authorization, instead of at render.

With the set covering the allowlist, the "omit an optional emoji with a recorded reason" branch has no
case to act on for context lines: an allowlisted emoji always has artwork. The rule that remains live is
the required-emoji one, which is the branch that raises. If the allowlist ever grows without artwork, the
parity test fails first and the plan-time error is the second net.

Tests: `pytest tests/test_emoji_assets.py` -> 5 passed (allowlist parity, per-file hashes and license hash
against the manifest, variation-selector normalisation, refusal naming the sequence, every pinned sequence
resolving from its own codepoints). `pytest tests/test_advanced_hero.py tests/test_emoji_assets.py` -> 57
passed. `ruff check src/clipforge` clean.

### 3.1 follow-up: the glyphs draw as React elements

`AdvancedHeroDraft.tsx` drew the pinned artwork with `dangerouslySetInnerHTML`, which broke
`src/hero/advanced.test.ts > keeps text as React children and stays local`: that test forbids the attribute in
the composition file, and it was right to. The assertion was left exactly as it was; the drawing changed.

`scripts/build_emoji_glyphs.py` now parses each pinned SVG into an element tree (camelCase props, `style` as an
object) and emits `emoji-glyphs.generated.ts` with `EmojiGlyph = { viewBox, root }`. `src/hero/emoji-glyph-element.ts`
turns a glyph into React elements once and memoises it, and the component renders that instead of injecting HTML.

Measured on the Arabic kinetic case, old path against the React-element path, decoded PNG frames, gold pixels
(R>150, G>110, B<110), 1080x1920 frames:

| frame | old path, set `960ec1c1` | React elements, set `b5e1cce6` |
| --- | --- | --- |
| 11 | 467 px, (123,296)-(164,335) | 468 px, (123,296)-(164,335) |
| 18 | 464 px, (123,296)-(164,335) | 463 px, (123,296)-(164,335) |
| 30 | 463 px, (123,296)-(164,335) | 465 px, (123,296)-(164,335) |

Tests after the change: `npx vitest run` in `apps/renderer` -> 17 files, 92 tests passed;
`npx tsc --noEmit` clean. `src/hero/emoji-glyph-element.test.ts` also server-renders a glyph and asserts the
result is `<svg>` with paths and no escaped markup.

### 3.2 The caption lane is measured from the drawn plate, not estimated

Nothing compared a meaningful diagram against the authoritative caption boxes, so the Arabic stack plan put a
number-comparison diagram at `(120, 1400, 840x360)` while the caption plate for the same frames occupies
`1360-1484`: the diagram's top edge sat 84 px inside the plate.

The policy now lives in `src/clipforge/hero/creative_layout.py`: `Box`, the frame constants, `caption_lane()`
(union of the authoritative text boxes), `caption_plate_height()`, and `resolve_meaningful_box()` - clear, else
move above the lane, else move below, else scale into the largest safe band at no less than 0.6, else refuse.
Safe area is top 240 and bottom margin 120, with a 24 px gap. `advanced_build._resolve_diagram_collisions()`
runs it on the plan before authorization, and a diagram that cannot be placed refuses the plan with
`MediaError` instead of covering a caption. Decorative backgrounds are deliberately not consulted: the policy
guards meaningful content only.

The first attempt estimated a caption as `font_size * 1.4` with no plate padding, giving a lane that ended at
1435. The plan then placed the diagram at `(142, 1459, 795x341)`, which was still 50 px inside the plate the
renderer actually draws. A code read would have called that fixed; the measurement did not. The box now mirrors
`apps/renderer/src/captions/CaptionPlate.tsx` (`lines * fontSize * 1.25 + 56`), and the re-planned diagram is
`(199, 1508, 681x292)` - clear of the plate by the 24 px gap, inside the 240-1800 safe area, scaled 0.81 to fit
the band under the caption.

Tests: `pytest tests/test_caption_graphics_collision.py` -> 10 passed. With `tests/test_creative_motion_engine.py`
-> 27 passed. With `tests/test_advanced_hero.py` -> 79 passed in 76 s. `ruff check .` and `ruff format --check .`
clean. Commits `10db689` and `1a673a3` on `round-38-v3-lemo-handoff`.

Not done, and not claimed: no rendered frame has been measured against this geometry yet - the numbers above are
plan geometry - and the mirrored TypeScript in `apps/renderer/src/hero/creative-layout.ts` does not yet carry
`resolve_meaningful_box`, so the renderer cannot re-check the policy at paint time.

### 3.2 Rendered check: the outcome holds in pixels, the lane model does not

`render_advanced_drafts` on the Arabic stack case: run `740bb2d4-202b-487e-ab75-c5ff34cb3e60`,
candidate `e9e4014f`, 103.2 s, `status=rendered`, `cache_hit=false`.

Measured on `frame-000023.png` (0.767 s, inside the 0.4-1.2 s diagram interval):

| element | measured |
| --- | --- |
| diagram card gold border | x 224-879, y 1520-1799 |
| caption plate | y 1430-1509 |
| clearance | 11 px, no overlap |

So the policy's outcome is real in the render. But the lane model that produced it is still an estimate:
the caption event is declared at y 1360 and `CaptionPlate`'s plate formula predicts 1360-1484, while the plate
paints at 1430-1509. A body caption is bottom-pinned (`bottom: 1920 - safe_bottom + max_travel + 32`) and its
font is shrunk by the in-browser fit loop, so neither the event y nor `lines * fontSize * 1.25 + 56` reproduces
the drawn box. The 11 px of clearance is two errors cancelling, not a guarantee: a longer caption or a different
face would close it.

Next step for this item: have `CaptionPlate` publish its resolved box (a `data-caption-box` attribute, read back
through the viewer-evidence path) and build the lane from the drawn box instead of a Python mirror of a formula
the fit loop changes at paint time.

### 3.2 The drawn caption box is the authority

The lane now comes from the box the renderer actually paints, not from a Python estimate.

- `CaptionPlate` measures its own pill and publishes `data-caption-box` (frame pixels), republishing once
  `document.fonts.ready` resolves: the first layout pass can run against a fallback face, and the box moved
  151,1432,713x82 only after that republish was added. An unlaid-out plate publishes nothing.
- The seek harness returns those boxes per frame and `determinism-report.json` carries them as `caption_boxes`.
- `src/clipforge/hero/caption_geometry.py` reads them and holds both checks: clearance against the drawn box, and
  drift between the plate model and the drawn box. The plan uses a recorded drawn box
  (`work/caption-geometry.json`) when one exists, so a second plan places graphics against the drawn plate.
- `AdvancedHeroDraft` refuses at paint time: `CaptionCollisionError` when the active diagram comes closer than
  24 px to a drawn caption. `apps/renderer/src/hero/creative-layout.ts` carries the mirrored
  `resolveMeaningfulBox`, `captionLane`, `captionPlateHeight` and `verticalClearance`.

Measured history on the Arabic stack case, all on real renders:

| plan | declared diagram | drawn plate | drawn card | result |
| --- | --- | --- | --- | --- |
| run 740bb2d4 | (199, 1508, 681x292) | 1430-1509 (pixels) | 1520-1799 | 11 px, model-only lane |
| run 8697d349 | (232, 1536, 616x264) | 151,1432,713x82 | n/a | refused, 22 px |
| run 3e94fc25 | (232, 1536, 616x264) | 151,1432,713x82 | n/a | refused, 22 px (box now stable) |
| run 403dcef3 | (234, 1538, 611x262) | 151,1432,713x82 | 1552-1799 | rendered, 38 px gap |

The two refusals are the policy working: the recorded box was one generation stale and the renderer would not
paint the overlap. `pytest` caption_geometry + caption_graphics_collision + creative_motion_engine +
advanced_hero -> 88 passed; `vitest` creative-layout + captions -> 32 passed; `ruff` clean. Commit `68caea3`.

### 3.3 Diagram visibility proof: absent outside its half-open interval

Fixture: the authorized Arabic stack candidate `e9e4014f` with the diagram interval moved to 300,000-900,000 us
inside the same 1.2 s clip (36 frames at 30 fps), saved as direction `direction-ar-exit-proof` and re-authorized
through the normal plan path. The clip starts at 0 and ends at 1.2 s, so the diagram both starts after the clip
starts and ends before it ends; the earlier interval ended exactly at the clip end and could not prove exit.

Run `d9073e06-0818-4c93-a0c5-baec5ad26fa2`, decoded from `advanced.mp4` (ffprobe: 36 frames, 1.2 s, 30/1).
Gold border pixels of the diagram card in the lower frame:

| point | frame | time | gold px | y range |
| --- | --- | --- | --- | --- |
| before entrance | 8 | 0.267 s | 0 | - |
| at entrance | 9 | 0.300 s | 711 | 1544-1799 |
| during the visible interval | 20 | 0.667 s | 781 | 1544-1799 |
| last included frame | 26 | 0.867 s | 790 | 1539-1799 |
| first excluded frame | 27 | 0.900 s | 0 | - |
| after exit | 33 | 1.100 s | 0 | - |

The interval is half-open `[0.300, 0.900)`: frames 9-26 carry the diagram, frame 27 (0.900 s) carries none, and
the frames on either side are empty. Absence is measured the same way as presence, on decoded pixels, not read
from the plan.

### 3.3 Reading the frames: the green field and the text stack

Two things a passing measurement can hide, both checked on the same run.

**The green field is the source video, not an undecoded layer.** `media/source.mp4` is generated by the test
fixture as `color=c=0x00aa00:s=640x360:r=30`; a decoded frame of it samples `(0,170,1)` at its centre, and the
candidate scales it to the portrait frame. The still therefore is the finished look for this synthetic clip. A
real source would show its own picture; nothing is missing from the decode.

**The text stack in frames 26 and 27 is mid-entrance, not settled.** The `text_stack_3d` graphic is declared at
`200,900 420x260` over `0.4-1.2 s` with `duration_frames=16`, `stagger_frames=3` and `layer_count=4`, so the
entrance begins at frame 12 and the last layer only completes at frame 37 - one frame past the 36-frame clip -
while the exit starts at frame 30. Measured at frame 30, the nearest settled frame: the front face is legible
("هل يستطيع الطفل / إكمال الآية؟") but its bright ink is only `255x47 px` inside the `420x260` declared rect, about
23 px per line, well under the 48 px body scale. So the stack is drawing at roughly half the body scale and its
entrance never finishes inside the interval. That is a defect in the graphic's parameters, not a rendering
mystery: the interval is 24 frames and the entrance needs 25.

### 3.4 Browser validation: what actually runs here

Measured, not assumed:

| test | command | result |
| --- | --- | --- |
| `test_chrome_advanced_review_page` | `pytest tests/test_advanced_hero_chrome.py::test_chrome_advanced_review_page -q` | passed in 7.7 s |
| `test_chrome_advanced_render_shows_reviewed_broll_and_caption` | same file, that test only, `timeout 118` | killed by the command cap (rc 124) after printing one passing parametrized case; no summary line |

So the browser suite is not "failing": one test completes, the render test needs more than 118 s of wall clock in this
environment. Nothing was skipped, no timeout was raised, and no test was weakened to produce a summary. The honest
state is "uncompleted here", with the exact command above.

The phase split this section asks for is the next step: preparation, rendering, diagnostics and comparison are
already separate code paths (`render_checkpointed_candidate`, the determinism diagnostics, the pixel comparison),
but the browser test drives them in one process. Splitting the test at those boundaries, with the intermediate
artifacts resumed from disk, is what makes it runnable inside a capped command without changing what it asserts.

### The text stack: full width, body scale, and what the original line needs

The rule, now enforced at plan time and at paint time: a creative graphic's declared type size may not be below the
48 px body scale, and if its text cannot be honoured at that size inside the permitted region the plan refuses and
the fixture changes - the floor never moves.

Getting there needed two changes rather than a smaller font:

- `text_stack_3d` may declare its box across the full caption-safe width (48-1032). Every other template keeps its
  840 px cap. The depth and rotation envelope still may not cross the protected bottom at 1320 or leave the frame.
- The renderer floor is the 48 px body scale itself, not a share of the declared size.

Measured on the Arabic stack case, same caption line, four attempts:

| declared box | outcome |
| --- | --- |
| 200,900 420x260 | front face drawn at 255x47 px, about 23 px per line - the silent shrink |
| 48,860 984x260 | layout refused: depth and rotation need 155x279 px inside a 984x260 box |
| 48,800 984x320 | render refused: the line only fits at 31 px, floor 48 |
| 48,600 984x420 | rendered, front face 650x81 px, legible, run 14d9703f |

The finding to keep: this four-word line needs roughly 984x420 px of caption-safe area to hold body scale, because
the depth and rotation envelope consumes 279 px of the declared height before any text is measured. A template that
wants body-scale 3D stacks in a 260 px lane will need a shallower depth budget or fewer layers.

### 3.4 The browser phases run as separate commands

`scripts/browser_phases.py` performs preparation, rendering, diagnostics and comparison as four commands, each
resuming from what the previous phase wrote under `--root`. Measured on the `text_stack_3d` Chrome case:

| phase | command | result |
| --- | --- | --- |
| preparation | `browser_phases.py prepare --root /tmp/cf-phases --case text_stack_3d` | 6.0 s, candidate `f6c7f890` planned |
| rendering | `browser_phases.py render --root /tmp/cf-phases` | 86.0 s, status `rendered`, set `002ec707` |
| diagnostics | `browser_phases.py diagnose --root /tmp/cf-phases` | 11 decoded frames measured for ink inside the declared graphic box |
| comparison | `browser_phases.py compare --root /tmp/cf-phases` | half-open interval honoured: ink inside 12-36, none outside (frames 0, 1, 3, 4, 11 empty) |

No phase exceeds the command cap, no timeout was raised and no phase is skipped: a phase that cannot run exits
non-zero with the reason. Frames 12 and 35 are inside the interval and empty, which is the entrance and exit ramp,
so the comparison requires presence inside the interval and absence outside it rather than ink on every frame.

Scope of this result: one case through the runner. The remaining parametrized cases in
`test_advanced_hero_chrome.py` have not been run through it yet, and the test itself is still unverified as a whole
in this environment.

Cases run through the phase runner so far, each phase its own command:

| case | preparation | rendering | diagnostics | comparison |
| --- | --- | --- | --- | --- |
| text_stack_3d | 6.0 s | 86.0 s, set `002ec707` | 11 frames | honoured |
| kinetic_typography | 3.0 s | 66.7 s, set `2afec7a3` | 12 frames | honoured |
| mask_reveal | 3.0 s | 70.6 s, set `c69a13b9` | 12 frames | honoured |
| sticky_grid | 3.0 s | 73.1 s, set `4e6a3bfa` | 12 frames | honoured |
| image_reveal | 3.0 s | 69.9 s, set `b49f729c` | 12 frames | honoured |
| arabic-kinetic (ar, RTL) | 3.0 s | 66.1 s, set `960ec1c1` | 12 frames | honoured |
| mask_reveal_ellipse | 3.0 s | 70.3 s, set `0ec8c84a` | 12 frames | honoured |
| mask_reveal_rounded | 3.0 s | 73.9 s, set `02fff252` | 12 frames | honoured |
| kinetic_typography_expressive | 3.0 s | 70.9 s, set `c3ab6c13` | 12 frames | honoured |
| image_reveal_product | 3.0 s | 72.7 s, set `a28a19f3` | 12 frames | honoured |
| image_reveal_video | 3.0 s | 72.8 s, set `8920902f` | 12 frames | honoured |

Still to run through the runner: `legacy`, `clean-direction`. Neither can be expressed by the runner
as written: `legacy` has no clean direction (the runner's direction path raises) and `clean-direction`
has no creative template, so both need a no-direction mode before they can be driven.

"Honoured" means ink inside the declared graphic box on the sampled frames inside the half-open interval and none
outside it. The runner uses the Chrome test's own phrases (`_PHRASE`, `_ARABIC_PHRASE`) and the same fixtures, so a case here is the
same authorization the test drives.
### 3.5 Package-manager reproducibility

pnpm 12.26.0 is the supported package manager (node 22.23.5, floor `>=22`; pnpm floor `>=12`). The single
approved dependency build script is `esbuild`, declared in `apps/renderer/pnpm-workspace.yaml`, the file pnpm 12
actually reads. `pnpm install --frozen-lockfile` in `apps/renderer` completes with no flag. The full record,
including the cold-store caveat, is in `docs/environment-report.md`.

### 3.7 Reproducible fonts

`configs/fonts/fonts.lock.json` records every pinned font: staged name, sha256, byte size, original source and
exact version or commit, license and notice, language coverage and the packs that use it.
`scripts/bootstrap_fonts.py` refuses a mutable endpoint, verifies the artifact hash before extraction and each
font hash before and after staging. `tests/test_font_bootstrap.py` covers the refusals (15 tests). The corrected
provenance, including the Arabic pin being the upstream `NotoSansArabic-v2.013` hinted build rather than the Arch
package, is in `docs/architecture/caption-fonts.md`. `AmiriQuran.ttf` is marked `unrecorded`: its hash and license
are pinned, but the upstream artifact was never recorded, and that is an open item rather than a silent pass.

### 3.8 Shared layout resolver: parity coverage

The corrected sticky-grid resolver is unchanged in its geometry. What changed is what the two implementations are
tested against, and one real drift the shared fixtures never reached.

Drift found and fixed: the Python resolver accepted fractional `count`, `gap_px`, `width` and `height`, and
accepted `True` as a count, while the TypeScript mirror rejected all of them through `Number.isSafeInteger`. A
fractional box was resolved in Python at a size the renderer never paints. Python now requires a plain integer
(not a bool) and refuses with the same messages the renderer uses.

Parity artifact: `scripts/generate_layout_parity.py` writes
`apps/renderer/src/hero/creative-layout.parity.json` deterministically (seed `20261208`, an explicit LCG, no
`random`). 131 cases: every admitted boundary on both axes, counts 1-4 with gaps 0, 12 and 80, the exact minimum
box, one pixel short and one pixel over, the limit refusals, the fractional and boolean inputs, and a seeded sweep
of 48 representative inputs. 82 accepted, 49 refused: 38 `cannot-fit`, 4 `count`, 3 `gap`, 3 `box`, 1 `axis`.

Both suites read that one file. `tests/test_creative_motion_engine.py` asserts every accepted case's numbers and
that each refusal fires for the recorded reason; `apps/renderer/src/hero/creative-layout.test.ts` asserts the same
expected objects and maps its error messages to the same reason labels. A test runs the generator with `--check`,
so a stale parity file fails the suite instead of quietly passing.

What this does and does not prove: the shared fixtures and the generated cases show the two implementations agree
on those inputs, including how they refuse. They are not proof that two independent implementations can never
drift. The residual risk is an input outside the generated space, or an edit made to one side only; the mitigations
are the single authoritative resolver, the mirrored copy, the boundary sweep, the refusal-reason assertions and the
stale check, not a proof of equivalence.

## Round 39 section 4

### 4.1 Source-grounded semantic claims

The gap was real: `_diagrams()` checked that a cited evidence id existed in the direction, which proves a record
exists and nothing about the number. A diagram could print any magnitude as long as it named one carried id.

What now exists
- `DirectionDiagramClaim` (`schemas/direction.py`): side, evidence id, metric, value, unit, denominator, scope,
  as-of date, display, derivation, verification status. The display must state the claim's own magnitude.
- `schemas/claims.py` reads a number out of a display string, applies one explicit scale suffix (`K`, `M`, `B`,
  or the words), and refuses a string with no number, two numbers, or an unexpected unit. `$1.2M` against
  1,200,000 passes; `$1.3M` against 1,200,000 does not.
- `DirectionDiagramInstruction.claims` and `DiagramPayload.claims` carry the chain from the direction into the
  plan event, so authorization, render input and QA all see the same binding. Both validate that a claim's value
  and display match the instruction or payload it belongs to, that a claim may only cite evidence the
  instruction cites, and that one side cannot be claimed twice.
- `_diagrams(..., require_grounded=...)` takes the profile's `diagram_version`. Under
  `advanced-diagram-grounded-v1` (the default) every diagram must carry a verified claim for each side; a claim
  bound to evidence no beat still uses is refused as stale; `advanced-diagram-v1` remains an explicit route for
  historical directions.
- QA (`qa/technical.py::_diagram_claim_blocker`) re-checks the authorized plan: `diagram_claim_unverified` and
  `diagram_claim_evidence_stale` block, so a plan that drifted after it was accepted is caught at QA.

Tests: `tests/test_diagram_claims.py`, 21 tests, including inconsistent display, claim value disagreeing with the
instruction, a claim citing evidence the instruction does not cite, a claim citing evidence the direction does
not carry, a claim bound to evidence no beat uses, two claims on one side, the grounded gate, the legacy route,
and the two QA blockers.

What this does not do: it does not decide whether the reading itself is true. A person verifies the claim; the
system only refuses to print a number that has no verified chain, and refuses a display that contradicts it.

### 4.3 Card-local playback

Each grid card now owns its own clock. `cardPlaybackWindow` in `creative-layout.ts` derives the card's
window, `StickyGrid` passes that card-local window to `GraphicAsset` instead of the graphic interval, and an
unresolved card asset throws rather than painting a placeholder. The Python planner refuses a card window
outside its graphic and more cards than the grid has cells; `_enriched_cards()` refuses an unresolved asset,
a video with no probed duration, and a source in-point past the asset duration.

Pixel evidence, from the two-card fixture (`scripts/browser_phases.py --case sticky_grid_two_cards`), each
card playing a generated video whose frames carry their own six-bit index, decoded with
`scripts/decode_card_playback.py`:

| render | set | card 0 | card 1 |
| --- | --- | --- | --- |
| 06:58:00 | 83572f78 | in 500 ms, loop: frames 18-19 show source 21, 22 | in 250 ms: frames 20-23 show source 12-15 |
| 07:00:22 | a0768e67 | in 1800 ms, loop: frames 18-19 show source 54, 55 | unchanged |
| 07:02:53 | 55502bf6 | in 1800 ms, loop: source 54, 55 (wrapped over the tail) | in 1800 ms, no loop: source 58, 59, then nothing in 22-27 |

The numbers match the renderer's own arithmetic in `CreativeMotion.tsx`: `startFrom` is the source in-point,
`availableFrames` is the asset duration minus that in-point, a looping card repeats inside
`<Loop durationInFrames={availableFrames}>`, and a non-looping card is wrapped in a `Sequence` of that length,
so the end of the asset is an absence rather than a held last frame. No card paints outside its window.

A card asset does not become a B-roll insert, measured on both sides:
- plan: the two-card case registers `card-a` and `card-b` and uses them in the graphic's cards; the planned
  `broll` list is empty (`scripts/browser_phases.py` prepare, 07:05:01), so the cards never reach the insert
  track.
- pixels: across all 36 frames of the 07:02:53 render, the largest red-or-blue coverage of the whole frame is
  0.929% (frames 18-21, inside the card windows); every other frame is 0%. A card asset promoted to a full-frame
  insert would show as a frame dominated by that colour.

### 4.4 TextStack3D instance isolation

The measurement box is the component's own ref. The document-wide `[data-text-stack-box]` selector is gone, so
a mounted stack reads only its own element.

The measurement is bound to an identity (`textStackMeasurementIdentity` in `creative-layout.ts`) built from the
actual text, the font identity, font readiness, language and direction, the content box, depth, layer count,
perspective, rotation, the declared size and `TEXT_STACK_COMPONENT_VERSION`. The measured block carries that
identity, the resolver only receives a measurement whose identity matches the component's current inputs, and a
change of identity re-measures. The block is measured after `document.fonts.ready`, so a fallback-face
measurement cannot pass as the painted one; the box exposes `data-measure-identity`, `data-measure-font-px` and
`data-font-ready` as evidence.

Two instances cannot share dimensions, for two independent reasons:
- a plan cannot contain two simultaneous text stacks. Two overlapping motion graphics are refused by the
  direction schema: `prepare --case text_stack_two` at 07:06:31 failed with "overlapping motion graphics are
  rejected".
- if a pair were mounted outside the plan, each instance measures through its own ref under its own identity, so
  a measurement taken for one cannot satisfy the other's identity check.

Not yet evidenced, and not claimed:
- a rendered pair of stacks. The fixture timeline is about 1.2 s, and a text stack needs 20 frames of interval,
  so a second sequential stack does not fit; the plan therefore cannot produce the pair, which is the same
  constraint as above rather than a missing test.
- painted bounds for long text, Arabic, mixed-direction content and the maximum admitted configuration.
- the pre-authorization versus browser-measured relationship is only half stated: the renderer refuses below the
  body-scale floor instead of shrinking silently, but the planner-side envelope has not yet been written down as
  a conservative bound.

### 4.4 Pre-authorization versus the browser measurement

The planner never predicts the fitted type size. Before any browser exists it authorizes a box, not a layout:
the declared rectangle must leave the caption-safe width, its trajectory must stay inside the protected graphic
region, the declared type size must be at or above the 48 px body scale, the interval must fit the entrance and
exit frames, and the whole event must sit inside the approved TimeMap and the platform safe lane. Those are the
envelope's numbers and they are all declared-value checks.

The renderer then measures the real block: it fits the actual text in the actual face, waits for
`document.fonts.ready`, and hands the measured width and height to the geometry resolver, which reports the
occupied extent of the transformed stack. So the renderer can override the planner's fitted-size assumption with
a real measurement, but only downward within the box it was given; it cannot widen the box or move the event.

When the two disagree, the renderer wins by refusing. If the text only fits below the body-scale floor it throws
("text stack cannot honour its declared box: the line only fits at N px, 48 px is the floor ...") rather than
drawing smaller than declared. A plan that passed pre-authorization can therefore fail at render, and that
failure is the correct outcome: pre-authorization was never a layout validation.

### 4.4 Two stacks on their own proof fixture

The pair proof runs on its own fixture, `prepare --case text_stack_pair`: a separate 1.9 s spoken line and its
own stack directory, so the reviewed case keeps its 1.2 s line and TimeMap untouched. Two text stacks are placed
sequentially in one composition: the first at 48,600 sized 984x420 over frames 12-36, the second at 48,440 sized
984x300 over frames 36-56.

Measured on render 054e09cd (82.4 s, decoded 07:18:56 and 07:19:00), ink located against a frame with no
graphic and sampled every second pixel:

| stack | declared rect | painted ink bbox | frames with ink | frames without |
| --- | --- | --- | --- | --- |
| first | x 48-1032, y 600-1020 | (126,726)-(952,882) | 16-34 | 10-14, 36-38 |
| second | x 48-1032, y 440-740 | (72,476)-(932,718) | 40-55 | 38, 56 |

Both stacks paint inside their own declared rectangle on all four sides, and neither paints outside its interval,
so two instances in one composition keep their own geometry.

The refusal path also has direct evidence from this fixture. The first attempt used a longer line and the render
failed with "text stack cannot honour its declared box: the line only fits at 46 px, 48 px is the floor for a
105 px declared size; widen the box or shorten the text" (render log under run f01ad600). The plan had passed
pre-authorization; the browser measurement refused it rather than drawing 46 px.

### 4.4 Arabic and the maximum admitted configuration

Arabic stack, render 53e08705 (67.1 s, decoded 07:20:23), language `ar`, declared box 48,600 at 984x420:
painted ink bbox (158,724)-(960,884), frames 15-34, nothing at 10-14 or 35+, inside the declared rectangle on
all four sides.

The maximum admitted configuration is a finding, not a pass. The schema admits depth up to 80 px, 8 layers,
perspective 1400 permille and rotation ±20 degrees, but the box the platform lane allows cannot hold them:

| configuration | side that refuses | measurement |
| --- | --- | --- |
| depth 80, layers 8, perspective 1400, rotation ±20, 984x420 | planner | occupied -159-1779, lane 270-1320 |
| depth 40, same rest | planner | occupied 161-1459, lane 270-1320 |
| depth 20, same rest | renderer | needs 405x615 px of room inside a 984x420 px box |
| depth 20, rotation ±10 | renderer | needs 375x449 px of room inside a 984x420 px box |
| depth 20, rotation ±10, box 984x480 at y 560 | renderer | 36 characters need 1 line at 24 px, taller than the 23 px the box leaves |

So the largest configuration both sides accept is the reviewed one (depth 18, 4 layers, rotation 8 at 984x420),
which has painted-bounds evidence above. Anything above it is refused with numbers by one side or the other.
This is where the brief and the implementation disagree: 4.4 asks to verify the maximum admitted configuration,
and the schema's maximum is not placeable inside the caption-safe lane at any box height I could find, so it
cannot be rendered and verified as painted output. That is stated rather than worked around.

### 4.4 Admitted maxima tightened, and the joint check moved before the render

The published maxima were a trap: depth 80 px, 8 layers and rotation ±20 admitted values nothing could place.
They are now the largest values that survive the planner envelope and the renderer's own measurement together,
swept one parameter at a time from the reviewed default at the reviewed 984x420 box:

| parameter | published max | largest accepted | refused at |
| --- | --- | --- | --- |
| depth_px | 80 | 30 | 31 |
| layer_count | 8 | 6 | 7 |
| perspective_permille | 1400 | 1400 | - |
| rotation_x_deg | 20 | 13 | 14 (single-axis) |
| rotation_y_deg | 20 | 13 | 14 |

The four interact through the same padding, so each is held at its conservative single-axis value rather than
pretending a combination of maxima fits: depth 30 with 6 layers, perspective 1400 and rotation ±13 still needs
433x539 px of room inside a 984x420 px box, which the renderer refuses. rotation_x accepted 20 on its own, but it
shares the padding with rotation_y, so both are set to 13, the measured y limit.

The refusal itself also moved earlier. `text_stack_content_box` in `clipforge/hero/creative_layout.py` mirrors the
renderer's arithmetic, and the direction schema now calls it, so an unplaceable combination is refused while the
direction is validated instead of after authorization. Checked: the same combination that previously passed
validation and failed in the browser now fails in `prepare` with the renderer's numbers
("depth and rotation need 433x539px of room inside a 984x420px box"). `tests/test_text_stack_envelope.py` pins
the reviewed content box (829x127), the combination refusal, each admitted maximum surviving alone, the tightened
field bounds, and the perspective limit.

### 4.4 Mixed-direction content

Render 786be9e6 (67.8 s, decoded 07:26:28), language `ar` with a line that mixes Arabic and a Latin word,
declared box 48,600 at 984x420: painted ink bbox (136,724)-(960,884), frames 15-34, nothing at 8-14 or 35+,
inside the declared rectangle on all four sides.

With this the 4.4 painted-bounds set is complete: English (126,726)-(952,882), Arabic (158,724)-(960,884),
mixed direction (136,724)-(960,884), and two instances in one composition on their own fixture
(126,726)-(952,882) and (72,476)-(932,718). Every one sits inside its declared rectangle and paints only inside
its own interval.

### 4.5 Stateful determinism: pixels on the mounted instance

The diagnostic used to compare DOM state, geometry and transforms on its persistent page. That cannot see a
procedural Canvas or WebGL component change without a DOM mutation, so the state pass now also captures the
picture after every out-of-order seek and compares it with the isolated still for the same frame.

Executed, not just implemented. Command and inputs:
`node apps/renderer/scripts/render-creative-determinism.mjs <batch> /opt/google/chrome/google-chrome <staging>`
with `CLIPFORGE_DETERMINISM_ORDERS=[[0,6,12,24],[24,12,6,0],[6,12,24,0],[0,6,12,24]]`, against the authorized
batch of run f5001950 at 07:52:04. Result: `equivalent: true`, `failures: []`.

- state pixel comparisons: all seven state runs equal to the isolated render, `maxDelta 0`, `meanDelta 0` on
  every frame. The screenshot tolerance (channel 8, mean 1.5) is recorded in the report with its reason and was
  not needed at all on this composition.
- repeated-frame checks: every state run revisited its first frame and painted the same picture and the same DOM
  signature (7 of 7 equal).
- order honoured: every state run received the exact order it asked for.
- missing frames: none in any run.
- state probe: conclusive, 2 distinct frame signatures, so the probe is counted as evidence rather than reported
  as inconclusive.
- independent process: the `independent` pass still replays the first caller order in a browser Remotion launches
  itself, and matched at delta 0.
- artifacts: frames, state-frames and determinism-report.json under the diagnostic output root only; nothing
  reaches the delivery output.

The harness captures through the page's own CDP session, mirroring `@remotion/renderer`'s screenshot task
(`Page.captureScreenshot` answering `{ value: { data } }`, clipped to the composition). The page object has no
screenshot method of its own, which is why the first attempt failed with `ERR_INVALID_ARG_TYPE`.

Still owed on 4.5: per-instance isolation between two mounted instances inside the diagnostic, and recording
explicit render readiness in the report rather than only awaiting it in the harness.

### 4.6 Canonical frame conversion

`motion_graphic_interval_frames()` floored the duration and multiplied by 30. The renderer derives the same span
from frame boundaries, `frameAtOrAfter(end) - frameAtOrAfter(start)`, so the two disagreed as soon as a boundary
was not frame-aligned: 0 to 1_000_001 microseconds is 31 canonical frames and was authorized as 30.

The helper now calls the repository's own `frame_at_or_after` (the Python twin of the renderer helper) and
returns the boundary difference. Frame-aligned intervals are unchanged (400_000 to 1_200_000 is still 24, a 900
frame checkpoint is still 900), non-aligned boundaries now match the renderer, and an empty or inverted interval
still returns 1 rather than 0.

`tests/test_motion_interval_frames.py` (11 tests) pins the agreement against a port of the renderer formula for
aligned, non-aligned, one-microsecond, same-frame, checkpoint and degenerate intervals, asserts that the old
floor value would have been 30 where the canonical span is 31, and checks repeated calls are stable.

Still owed on 4.6: the same audit for the newer card and event interval calculations.

### 4.5 instance isolation: a control that proved nothing, and the fix

The instance-isolation pass reported `second_instance_ink: 0` on every attempt, and the earlier ledger note
blamed the composition schema for dropping an unknown prop. That explanation was wrong and is corrected here.

The real mechanism: in Remotion 4.0.532 `renderStill` sends both the call's `inputProps` and the *resolved* props
carried on the composition object, and the resolved props win (`@remotion/renderer/dist/render-still.js`,
`serializedInputPropsWithCustomSchema` versus `serializedResolvedPropsWithCustomSchema`). The pass selected one
composition with the single-instance input and reused that object for the paired still, so "paired" was a
byte-identical second copy of "alone": md5 `27ad643ceeaab0538df1cf9a8b9bc975` for both frame-14 files and
`5b2c483d867b203085ba1aecc6da5c76` for both frame-20 files. The comparison could never fail, which is worse than
a failing check.

Two further defects in the fixture: the twin's box was 300 px tall for a longer line, which the component
correctly refuses ("text stack cannot honour its declared box: the line only fits at 46 px, 48 px is the floor
for a 105 px declared size"), and appending Latin to the Arabic line pushed the stack under that floor. The twin
now keeps the first box's height, sits 560 px below it, and carries a fixed Latin control line.

Each isolation variant now selects its own composition with its own props, so the paired pass renders the props
it was asked for. The diagnostic script is itself a pinned renderer dependency in the receipt
(`authorization.json` -> `renderer_dependency_files`), so every edit to it invalidates the batch and needs a fresh
receipt; a completed render also deletes its staging directory, and the receipt hashes `staging/analysis.mp4`,
`staging/asr.flac` and `staging/sfx-1.wav`, so the diagnostic needs a run whose staging still exists.

### 4.5 split-phase run, 2026-12-08 08:40 EET

The full pass no longer fits one bounded command, so it is split into phases that write parts and a merge that
assembles the report: `CLIPFORGE_DETERMINISM_PHASE=pixels|state|merge`, parts under `parts/`, and
`CLIPFORGE_DETERMINISM_REQUIRED_ORDERS` naming the orders that must be covered. The merge throws when a part is
missing, when a required order has no run, or when a part came from a different candidate or plan, and the report
carries `coverage.covered` listing which orders each layer actually covered. A still cache keyed by props and
frame is deliberately not used: that is the property under test, so reusing a still under that key would make the
comparison true by construction.

Run: candidate `cf79d222-fab9-55c1-baf6-c1206be377fd`, plan `c02ff617...`, direction `82b510f5...`.

- pixels phase, orders `[[0,6,12,24]]` then `[[24,12,6,0]]`: 90.2 s and 89.9 s, one part each.
- state phase, orders `[[0,6,12,24],[24,12,6,0]]` then `[[6,12,24,0],[0,6,12,24]]`: 56.4 s and 55.9 s, one part each.
- merge: `equivalent: true`, `failures: []`, four parts, all four required orders covered (10 state runs).
- instance isolation: frame 14 `equal: true`, second-instance ink 0.040963; frame 20 `equal: true`, ink 0.087418;
  `maxDelta 0` in the first instance's own region on both. The control paints now, so the comparison can fail.
- readiness: all 10 state runs report `fonts_ready: true` and `document_complete: true` for every measured frame.
- repeat checks: 10 of 10 equal, signature equal.
- cross-part still comparison by sha256: 7 comparisons across the two pixel parts (caller, three event orders,
  independent process), all equal, so the same frame is byte-identical across orders and across processes.

Caveat recorded rather than smoothed over: the four parts were written before the `plan_identity` field existed,
so `script_sha256` is null in them and the identity was filled from the batch that produced them
(`cd64f11e-.../batch.json`). The merge ran under a re-minted receipt for the same candidate and plan, which is
why the parts are pinned to candidate and plan rather than to a run id.

### 4.6 second half: the same audit for the card and event interval calculations

Audited every microsecond-to-frame conversion that feeds a card window or an event interval.

- Card windows are frame-native: `local_start_frame` and `local_end_frame_exclusive` are integer fields on the
  catalog schema with their own validation (`local_end_frame_exclusive > local_start_frame`, and both inside the
  graphic's frame count), so no microsecond boundary is converted and nothing can drift there.
- The Python hero modules already use `frame_at_or_after` throughout: motion payload (`service.py`), caption
  evidence, editorial arc, viewer evidence, alignment, and `motion_graphic_interval_frames` from the first half.
- The renderer carried a second, floor-based conversion: `frameAt` in `AdvancedHeroDraft.tsx` used
  `Math.floor((microseconds * FPS) / 1_000_000)` for the b-roll and SFX `trimBefore` offsets, while
  `CreativeMotion.tsx` used the canonical `frameAtOrAfter` for the same kind of cue. A source-in of 1_000_001 us
  therefore trimmed to frame 30 in one place and started at frame 31 in the other: the same cue, two boundaries,
  33 ms apart. `frameAt` is removed and both call sites use `frameAtOrAfter`, which already returns 0 for an
  absent cue and rejects a negative or non-integer one.

Checked at 08:41:58 EET: `npx vitest run src/hero/program-frames.test.ts src/hero/advanced.test.ts
src/hero/hero.test.ts` -> 3 files, 17 tests passed.

## 5. Opus Motion Library introduced as a read-only technical reference

Reviewed at `7bde15aa904671fb0a1a06c2d88e7012dbab2069`; full review in
`docs/third_party/opus-motion-library-review.md`. Nothing installed, vendored or copied, and no dependency added.

Counts established programmatically rather than from the README: 617 catalog entries, 617 distinct catalog files,
617 motion files on disk with an exact set match in both directions, and 617 imports in the auto-generated registry,
so the library registers 617 motion components. Advertised numbers disagree with each other: README says 616 across
18 families, `AGENTS.md` and the agent skill say 605, and `props-schema.json` says 616 with 616 entries. The props
schema is missing exactly one id, `section-build-3d`, which is the newest motion and the subject of the pinned
commit; the directory tree has 20 directories where the README counts 18 families, because `mix` and `transition`
sit in the same tree. Transitions 97, styles 148 and recipes 33 all match.

The lemo-opuscar reconciliation the amendment asked for: ClipForge's own pin is upstream 2.0.0, where `REUSE.toml`
licenses code MIT, every Markdown file and the image-generation prompts CC BY-NC 4.0 with a film-scoped extra
permission, and demo stills CC BY 4.0. opus-motion's notices reproduce only MIT for lemo and add that prompts,
styles and films "belong to their authors", and its research brief records "MIT (+CC BY 4.0 docs)". Both are wrong
at the pinned revision: lemo's docs and prompts are CC BY-NC 4.0, not MIT and not CC BY 4.0, and they are licensed
on conditions rather than reserved. Its 196 crediting files cite 91 distinct lemo references: 23 code-like, 3
explicit `.md` documents, 63 bare style directories that name neither. No lemo revision is recorded in the
repository, so its MIT claim is defensible only for a pre-2.0.0 snapshot and nothing shows one was used. Any file
adapted from lemo documentation or prompts therefore needs the film-scoped permission or a commercial licence before
commercial use, and that check is per file, against the pinned `REUSE.toml`.

## 6. Unified capability overlap map generated

`scripts/build_capability_overlap.py` generates `docs/third_party/capability-overlap.json`, with
`docs/third_party/capability-overlap.md` as a reading of it. The mechanism axis is the capability vocabulary the
pinned Lemo inventory already records (12 values), so the map cannot drift from the style inventory. Each mechanism
is searched in ClipForge, the pinned Lemo source, the pinned Opus Motion Library, MotionForge and the renderer's
declared libraries, and every candidate carries the match evidence that put it there.

What it found: eight of the twelve mechanisms have no ClipForge module named for them, including the three that
almost every style demands, `three_spatial` (96 of 99 styles), `geospatial_data` (81) and `canvas_drawing` (77). The
Opus library has 142, 45 and 75 catalog matches for those three. `font_asset` (99 styles) is the mechanism ClipForge
already names modules for.

Five of the fourteen fields are machine-filled (source, revision, path, license where stated, match evidence) and
nine are written as unset with their reason, because they are judgements about how a candidate behaves. A keyword
match is a place to look, not a finding, and a missing candidate does not prove a missing capability. Section 6 is
therefore not finished: the judgement fields still have to be recorded per candidate, starting with the shortlist of
mechanisms that block the most styles.

Shortlist pass: `docs/third_party/capability-overlap-shortlist.md` records the judgement fields for the three
mechanisms that block the most styles, from reading the named files at the pinned revisions, and the generated map
now marks exactly those three as reviewed and points at the page.

- `three_spatial`: `src/motions/3d/globe-3d.tsx` (Opus, 408 lines) is a real candidate — three.js, a camera rig,
  lat/lon points and arcs, `durationInFrames: 240`, aspect taken from `useVideoConfig()`. Rejected for the V3
  tranche because section 11 forbids GPU effects; kept as the reference for a later tranche. Portrait, Arabic
  shaping and determinism are recorded as unverified rather than assumed.
- `geospatial_data`: `src/motions/map/choropleth-fill.tsx` is a grid of SVG cells with no projection code, so the
  `map` category match is a false positive and it is rejected for this mechanism. The real capability is
  `core/r2-pr2-kit` (`llToVec`, `earthMask`, coastline data), which `globe-3d` uses; it is the next file to read.
- `canvas_drawing`: `src/motions/text/handwrite-on.tsx` uses canvas only for text measurement and draws with SVG
  text, so it covers handwriting, not painting. The `r2-*-kit` family generates canvas textures and is the likelier
  source of real canvas work.

Nothing on this list has been rendered or measured for determinism, and no production binding changed.

Follow-up reads on the shortlist: `core/r2-pr2-kit` (403 lines, imports only `react`) is the real geospatial
mechanism — `llToVec` maps latitude and longitude to a unit-sphere vector, `arcPoint` interpolates great circles, and
`earthMask()` builds a 1024x512 RGBA raster (land, coast noise, city lights, elevation) from polygon fill once per
module load, from pure maths. Deterministic, CPU-only, about 0.5 MB, no GPU, no geodata dependency; not adopted
because nothing in the V3 scope renders geography.

And a correction to the canvas picture: the Opus library draws with SVG. 232 of 617 motion files use `<svg>`, only 5
use a 2D canvas context and 3 use `THREE.CanvasTexture`; reading them, canvas is used for text measurement and pixel
reads (`willReadFrequently`), and for procedural image and 3D textures. So `canvas_drawing` in the Lemo sense — paint,
brush, ink — has no candidate in the Opus library either. The mechanism is absent from both sources, not hidden under
another name.

All twelve mechanisms now carry a reviewed candidate set in `capability-overlap-shortlist.md`, and the generated map
marks each one reviewed with a pointer. The last five reads settled three questions the names could not:

- `source_media` is thin in the library: 3 of 617 files use `<Video>`/`<OffthreadVideo>`, while ClipForge already
  renders source video with frame-exact decode and measured that path in 4.3. Nothing to take.
- `gpu_or_shader` exists but not where the keyword pointed: `rack-focus` blurs with a CSS `filter`, while the real
  shader work is 11 files under `src/motions/3d`. Rejected on section 11's GPU prohibition, same as `three_spatial`.
- `voice_asset` is real and small: four files mount `<Audio>` and four use `useAudioReactive`; `podcast-audiogram` is
  the candidate, seeded and frame-driven. ClipForge has gain and loudness only, so this is a genuine gap outside the
  tranche's scope.
- `svg_vector` is where the library's drawing lives (232 of 617 files), and its stage contract answers the portrait
  question library-wide: `useStage()` returns `portrait = h > w`, and 508 motion files reference it.

Two false positives from the first generated pass were caught and removed rather than shipped: `types.ts` as a font
candidate ("type" inside "types") and `MotionGraphic.tsx` as a data candidate ("graph" inside "MotionGraphic"). The
generator now tokenises module names, matches whole words, and the `font_asset` rule no longer accepts "type".

Section 6 is complete as a map plus a recorded judgement pass. What it is not: any candidate has been rendered, and no
determinism measurement exists for any of them. Every adaptation cost recorded is a reading, not a measurement.

Reproduced in this session, not repeated from the entries above: at 08:48:41 EET,
`.venv/bin/python scripts/build_lemo_opuscar_inventory.py --output /tmp/lemo-lock-check.json /tmp/lemo-opuscar`
printed `styles 99`, `tree_sha256 fbb9390fb03dd8e4de049cd762efcd5112191b6f03fbde0ca424ea58c45f8586`,
`identity_verified True`, and the 15-category check passed (the script exits if either count is wrong). The regenerated
lock matches the committed one style for style, every style still carries eleven maturity dimensions with only
`inventory_captured` true and `source_files_inspected: 0`, and no style carries `reference_studied` any more.
Section 7 is complete at that level of honesty: the inventory is intact, the maturity dimensions exist and are unset
where nothing was done, and the per-style investigation remains open work rather than a claim.

### 8 Release membership was decorative: retrieval ignored it (partly fixed, scope stated)

Reading `KnowledgeLibrary.build_context` against the release it loads showed the release was fetched, checked for
`active`, and then used only for its id and its conflict list. `matching_guidance`, `matching_patterns` and
`matching_styles` each walked the whole library document. A card admitted to the library but never named by a release
therefore reached a context bundle as though it had been admitted to that release, which is exactly what section 8 asks
to be impossible.

What changed: each matcher takes an `allowed` membership set, `build_context` passes `release.guidance_card_ids`,
`release.narrative_pattern_ids` and `release.style_card_ids`, and a record outside the set is skipped before any
scoring. The gate is per record type, so a narrowed style membership does not silence guidance.

Proof, run at 08:49:50 EET: `pytest tests/test_editorial_knowledge.py -q` gave 17 passed, including the new
`test_release_membership_gates_retrieval_not_just_the_manifest`, which does three things in one test: it confirms the
shipped release retrieves `style-tarteel-challenge-readable-v1` (positive control), then empties that release's
`style_card_ids` in memory while leaving the style card itself active in the document, and asserts the same call now
returns no style cards while returning the same guidance ids and a different context digest. A gate that cannot be
shown to close is not a gate, and this one is shown closing.

Also run at 08:49:56 EET: `pytest tests/test_editorial_arc.py tests/test_direction.py
tests/test_tarteel_overlay_direction.py -q` gave 61 passed, so the gate does not disturb the direction pipeline on the
shipped library.

What section 8 still needs, stated rather than approximated:
- Motion recipes are gated only when a release declares a membership, and the checked-in active release declares none,
  so executable motion binding is not yet release-scoped. Making empty mean "none" today would silently strip motion
  from every direction; the honest fix is to admit the approved catalog into the release with its digest regenerated,
  which is a data change, not a code change, and is not done.
- Knowledge-release scaling (adding records without mutating an existing release, and refusing to serve a retired one)
  exists only at the admission-helper level; there is no release-to-release promotion path.
- Treatment-policy selection route and the structured executable visual-language binding are not implemented.

Where the treatment policy stands today, so the next step does not re-derive it: every preset in
`configs/editorial/presets.json` carries a `treatment_policy`, `qa/technical.py` and `hero/advanced_build.py` evaluate it
against the selected treatments, and `hero/direction_service.py` calls `require_treatment_policy` on a revision. So a
policy is enforced, but it is inherited from the chosen preset rather than selected by the knowledge engine. A genuine
selection route means the engine chooses among policies on evidence, which is design work before it is code.

Motion membership, decided and closed: the active release `knowledge-release-creative-motion-v2` now names all 26
approved recipes from `configs/editorial/motion-recipes.json`, with a `membership_rule` field on the release recording
how that set was produced ("every recipe whose state is approved when the release is cut; a later recipe is admitted by
cutting a new release, never by editing this one"). Empty membership now means none, and `verify()` checks release
motion ids against the catalog's approved set rather than against library records, because recipes are catalog records
and were never library records.

Evidence, run at 08:50:49 EET: `pytest tests/test_editorial_knowledge.py -q` 18 passed, including the new
`test_motion_membership_gates_recipe_selection`, which asserts a non-empty selection first (so the gate cannot pass
vacuously), takes the first selected recipe, drops exactly that one from the release membership in memory, and shows
the same call returns every other recipe and not that one. Combined run at 08:50:53 EET:
`pytest tests/test_editorial_arc.py tests/test_direction.py tests/test_tarteel_overlay_direction.py
tests/test_editorial_knowledge.py -q` 79 passed.

The motion question, measured rather than argued (08:51:19 EET). Rebuilt the same direction the 4.5 evidence run used:
`CLIPFORGE_CAPTION_FONT_DIR=/home/sandbox/fonts .venv/bin/python scripts/browser_phases.py prepare --case
text_stack_3d --language ar --root /tmp/cf-sec9a` (candidate cbaf38b5-b523-5abb-a32c-508bc7b152c9). Compared
`options[].motion_recipe_ids` against the pre-change bundle at `/tmp/cf-det10/stack/work/direction-brief.json`:

| option | before the release named the catalog | after |
| --- | --- | --- |
| option-a | motion-hook-card-v1 | motion-hook-card-v1 |
| option-b | motion-text-stack-3d-v1 | motion-text-stack-3d-v1 |
| option-c | motion-hook-card-v1 | motion-hook-card-v1 |

Identical selection, same style (`kinetic-caption-v1`), same selected option (`option-b`). The admitted set equals the
catalog's approved set, so making membership real narrowed nothing: section 8's motion dimension is closed with a
measurement, not an inference.

### 9 Starting point: what each of the six styles is, and where a new visual language plugs in

All six upstream styles exist in the pinned lemo checkout with `STYLE.md` (108-138 lines of grammar), `style.json`
(metadata), `poster.jpg` and a runnable `demo/` of 432-1,624 lines of JS. The grammar is therefore readable from source
rather than inferred from a name. First lines of each, for the build order:

| style | category | subject | core mechanism |
| --- | --- | --- | --- |
| swiss-motion | Graphic & Type | five Swiss poster rules | modular grid, flush-left type, flat bars, one signal colour, snaps on the beat |
| whiteboard | Sketch & Board | how GPS works | hand-drawn strokes revealed along their path, board marks |
| iso-infographic | Line Diagrams | bean to cup | isometric projection, one continuous world, camera travel |
| dark-keynote | Screens & Interfaces | product launch | dark stage, window grid, cursor choreography |
| blueprint | Line Diagrams | patent drawing | ruled line drawing, exploded assembly, revision cloud |
| pictogram-motion | Graphic & Type | an umbrella left behind | geometric pictograms, beat-locked object states |

Where a new visual language plugs in, established by reading the wiring rather than guessing: a recipe in
`configs/editorial/motion-recipes.json` routes through `motionRecipeRoutes.generated.ts` to a component id in
`apps/renderer/src/hero/`; the component is referenced by the `motion-ref-native` digest entry in
`REFERENCE_SOURCE_PATHS`, so adding one invalidates the motion digest and requires `scripts/regen_digest.py` before the
commit; and the recipe is admitted by cutting a new knowledge release, per the `membership_rule` recorded on the
current one. Shared foundations go in one module used by all six rather than copied six times: semantic nodes and
edges, deterministic layout, path drawing with progress, typographic scale, isometric projection, and visual-language
tokens (palette, type, stroke weights).

### 9.1 swiss-motion renders natively: shared foundations plus the first language

Built `apps/renderer/src/languages/`: `tokens.ts` (palette, type scale and stroke weights per language, taken from the
upstream STYLE.md files), `scene.ts` (semantic nodes and edges, a deterministic grid with `cell()`, isometric
projection, `progress()`, the Swiss `snap()` ease as cubic-bezier(.7,0,.2,1), and segment drawing helpers),
`SwissMotion.tsx`, `VisualLanguageComposition.tsx` (a dispatcher that throws for a language it does not implement rather
than silently rendering another language's layout), and `scripts/render-visual-language.mjs`, which bundles the renderer
once and renders stills through the `VisualLanguage` composition.

Rendered, 08:59:xx-09:03 EET: `node scripts/render-visual-language.mjs /tmp/vl/swiss-props.json /tmp/vl/out2
/opt/google/chrome/google-chrome 5 30 110` produced three 1080x1920 stills in 20.0 s. The scene is mixed-language on
purpose: an Arabic headline ("خمس قواعد لملصق"), four English rules, and an Arabic fifth rule, so the Arabic stack and
the mixed-direction layout are exercised in the same frame.

Two defects were found by looking at the pixels, not by reading the code, and fixed before this entry:
- the signal-colour counter bar was drawn from the paper's bottom edge and landed on top of a statement row, obscuring
  text; it is now a five-bar counter column in the right margin, clear of every text box;
- the paper stopped at 72% of the grid height, so the last two statements sat on the grey page instead of the paper, and
  the Arabic headline was flush left inside its box. Paper now covers the full grid and RTL headlines align right.

Verified after the fix: `npx tsc --noEmit` clean at 09:03:31 EET, `npx vitest run` in `apps/renderer` 21 files and 115
tests passed at 09:03:36 EET, and the stills at frames 5, 30 and 110 inspected directly.

What this is not: swiss-motion is rendered standalone through its own composition. It has no recipe, no release
membership and no production route yet, so nothing here claims the production hero path can select it. The other five
languages are not implemented, and the dispatcher refuses them by name.

Three questions on the swiss still, answered with measurement (09:04:13 EET re-render):

1. Grid. Upstream `swiss-motion/STYLE.md` line 19 does allow grid lines, in "two or three light greys (on page,
   while building, on paper)", so a printed ruling on the paper is inside the grammar. What was wrong was the tone: the
   hairlines were `#9A9893` at 0.28 opacity, a visible construction grid across settled type. They are now `#E6E5E1`,
   which measures 1.16:1 on white and reads as paper ruling rather than a competing line.
2. Contrast of the grey rows. `#9A9893` on `#FFFFFF` measures 2.88:1, below the 4.5:1 a body row needs, and it was not
   mid-entrance: those rows had finished revealing and were still grey, because the colour keyed off "is this the
   active row" rather than "has this been stated". Every revealed row is now ink, `#111111` on white at 18.88:1, with
   the active row heavier at weight 600.
3. Settled frame. Frame 110 is settled: the last statement starts at frame 96 and finishes revealing 12 frames later,
   at 108. Frame 130 was rendered as well to remove any doubt and inspected: five statements, all ink, counter column
   full, no transition in flight.

### 9.2 whiteboard renders: hand-drawn strokes on the same foundations

`handDrawn.ts` adds deterministic hand-drawn geometry (xorshift-seeded wobble, stroke overshoot past both ends, four-stroke
rectangles with corner overshoot, circles that overlap past closure, and a `drawOn` dash helper), so the same seed
renders the same wobble every run. `Whiteboard.tsx` composes it: warm board with a moving sheen, ghost marks at 9%,
multiply-blended ink, three marker colours with fixed meanings (ink for structure, blue for the signal element, accent
for the closing statement's underline), and strokes that draw on in stroke order.

Defects found by inspecting the pixels and fixed before this entry: the first pass laid two boxes per row with a 48 px
gap, and because every stroke overshoots its ends by up to 14 px the neighbours' edges touched, with long labels
colliding at the seam (gap now 88 px, labels wrap inside the box); the closing statement was accent orange, which
measures 2.89:1 on the board and is a legibility defect for a sentence, so it is ink at 14.53:1 with the accent kept as
a short underline; the composition duration was derived from statement count only and clipped the film at frame 55, so
it now counts nodes as well.

Rendered: `node scripts/render-visual-language.mjs /tmp/vl/whiteboard-props.json /tmp/vl/wb4
/opt/google/chrome/google-chrome 155`, 16.5 s, 1080x1920, inspected at frame 155 (settled: the last reveal ends at
frame 127). Not yet done in this language: arrowheads on connectors, and the lower third of the frame is emptier than
the grammar's "big white space" intends. No recipe, release membership or production route yet.

Whiteboard geometry, corrected as geometry rather than tolerance (re-rendered 09:07:54 EET, frame 155 inspected):
- Connectors now carry an arrowhead and terminate inside the target box. Horizontal legs stop 6 px inside the target's
  left edge; the cross-column leg is a three-leg orthogonal path (down, across, down) ending 8 px inside the target's top
  edge. Verified by computing the three head positions against the box rectangles: (590,534) inside 584..996 x
  384..744; (290,812) inside 84..496 x 894..1254; (590,954) inside 584..996 x 894..1254.
- The four stray ghost circles are gone. One scuff line remains, drawn on the diagram's baseline so it belongs to the
  composition rather than floating.
- The accent strokes are now attached to their text: the title underline and the closing statement underline are inline
  borders on the text span, so each hugs the words it marks instead of floating at a fixed offset.
- The lower third is used: boxes are 360 px tall with a 150 px row gap, so the closing statement sits at y 1494 instead
  of leaving a third of the frame empty.

### 9.3 iso-infographic renders: 30 degree projection, three tones per face

`Isometric.tsx` implements the upstream projection exactly as STYLE.md states it (`sx = (x−y)·cos30°·k`,
`sy = ((x+y)·½ − z)·k`), three tones per face derived from one base hue per role (top mixed 20% toward warm white, right
face 24% toward `#231A2C`, left face 10%), painter sorting by x+y+z, a dot lattice ground, ink leaders and a closing
statement.

Four defects were found by inspecting the pixels across four render passes and fixed as geometry: the first pass had
blocks at scale 62 in a frame-sized void, then at 104 with the right-hand block clipped past the frame edge, then labels
placed above blocks that landed on the face of the block behind, and rows too close for a label to sit between them. The
settled version uses scale 88, a 3.6-unit row pitch, and every label below its own block's foot with a 38 px leader.

Rendered: `node scripts/render-visual-language.mjs /tmp/vl/iso-props.json /tmp/vl/iso4
/opt/google/chrome/google-chrome 150`, 16.1 s, 1080x1920, inspected at frame 150 (settled: the last block finishes at
frame 56, the statement at 90).

Not done in this language: depth-sorted composite objects (a crane over a ship, a terraced hill), strata on the front
faces, and people billboards. The camera travel is a 60 px lift, not the grammar's pan vocabulary. No recipe, release
membership or production route yet.

Second geometry pass on whiteboard and iso, both re-rendered and inspected at 09:14 EET:

Whiteboard: the connector's source end was in mid-air because the box outline was drawn at 0.8x the box
height while the connectors used the full height, so every vertical leg started 20% of a box below its edge; the
outline and the label box now use the full height and both connector ends attach. The horizontal scuff is removed
entirely (it read as a smudge). The closing statement is raised to 46 px below the last row instead of 90, closing the
void.

Iso-infographic, answering the four points: the headline is now `scene.title` and the closing line is a different
sentence, so the frame no longer repeats itself; the stations are numbered 01-05 on their top faces and joined by a
dashed ground route with an arrowhead at each station, drawn in front of the block bases so it is visible instead of
hidden behind them; the single hue per role is replaced by a deliberate five-step ramp (green, teal, blue, violet,
amber) so no two adjacent stations share a tone; and the composition is scaled to 76 px per unit with 34 px labels,
which puts the rightmost block corner at x 1056.5 inside a 1080 frame instead of clipping past it.

Iso, final pass: the frame now reads as one page instead of three islands. Labels sit in a single band above the row
(alternating two baselines inside it) with leaders down to their own block, so no label can land on a neighbour's face.
Scale is 88 px per unit with the origin at x 220, which puts the far corner of the last block at x 1073.6 inside the 1080
frame; the earlier 320 origin clipped it at 1112.6. Vertical rhythm: title at 150, label band at ~460, blocks 500-980,
closing statement at ~1090.

### 9.4 dark-keynote renders: stage, window grid, cursor that tidies

`Keynote.tsx` builds the upstream grammar's stage (near-black base with a radial lift, one cool glow, a 48 px hairline
grid at 3%/6%), original rounded windows with a title bar, a mono filename and skeleton rows, one luminous accent
(`#B7F34A`) on the subject window and the closing statement, and a cursor that travels in and clicks at frame 60, after
which every window snaps from a scattered arrangement into a 3x2 grid using the shared `snap()` ease.

Three defects found by inspecting the pixels and fixed: the widened windows overlapped their neighbours (296 px wide at
a 304 px pitch), the cursor sat on the seam between two windows instead of inside the subject window, and the closing
statement was 660 px below the grid. Re-rendered at frame 120 and inspected: no overlap, cursor inside Tidy, statement
at y ~1260.

Not done in this language: the 2.5D camera (`s = 1/(1/zoom − z)`), strip-rendered rotation, light-as-reveal masking,
notification cards, and the problem colour. The lower third is stage rather than content.

### 9.5 dark-keynote label inset measured; blueprint renders

Dark-keynote title-bar inset, measured on the rendered still rather than judged by eye: the first window's first content
pixel sat at inset 2 px from its left edge while the other five sat at 17 px. The cause was not the text or the padding,
which were identical for all six (1 px border plus 16 px padding): the subject window carried a 0.20-alpha border whose
rounded-corner antialiasing measured (65,67,71) against (36,38,43) on the others, so the brighter edge read as the label
touching it. The accent is already carried by the lime dot and the statement, so the border emphasis is removed; all six
windows now measure a 17 px content inset and a (36,38,43) border.

Blueprint (`Blueprint.tsx`): dark sheet with a drafting grid, a machine section drawn stroke by stroke, a dimension line
with arrowheads and a "640 mm" label, centre lines, a title block (title, sheet, scale, rev) and a revision cloud drawn
last. Two defects found by inspecting the pixels and fixed: the revision cloud circled empty sheet instead of the revised
part, and the two leg rectangles floated unattached, so a base plate now joins them and the cloud marks that assembly.

Rendered: `node scripts/render-visual-language.mjs /tmp/vl/blueprint-props.json /tmp/vl/bp4
/opt/google/chrome/google-chrome 140`, 16.2 s, inspected at frame 140.

Not done in blueprint: exploded-assembly motion (parts separating and re-joining), hatching, multi-view projection and
callout balloons. The drawing is a single section view.

Blueprint, second pass: the outer profile is square (fillets only on the base plate, where the part has them) and the
640 mm dimension now has witness lines from the dimension line down to the top face at both ends, so it says what it
measures. Re-rendered and inspected at frame 140.

### 9.6 pictogram-motion renders: the sixth language

`Pictogram.tsx`: cream ground, one square cell grid at 1/6 frame height, flat pictograms with at most two tones each (a
dark ink bus, a sky-blue rain cloud, a gold sign), a hero umbrella on a sun disc that opens on its beat, and entrances
that step in on a quantised snap rather than a spring. Text column in ink with the Arabic stack resolved per line, one
gold rule on the grid line beneath it.

Rendered: `node scripts/render-visual-language.mjs /tmp/vl/pictogram-props.json /tmp/vl/pg1
/opt/google/chrome/google-chrome 120`, 15.7 s, inspected at frame 120.

Not done in pictogram-motion: the pattern model (cell discs, motifs, fish-scale waves), the figure model, motion blur,
and the environment masks. The gold rule sits further below the text than intended.

All six languages now render through the `VisualLanguage` composition: swiss-motion, whiteboard, iso-infographic,
dark-keynote, blueprint, pictogram-motion. None of them has a recipe, release membership or production route yet, which
is section 10's work.

### 9.7 Delivery: six films, sheets, hashes, limitations

All six languages rendered to MP4 at 1080x1920/30 fps on 2026-12-08 between 09:22 and 09:24 EET through
`scripts/render-visual-language-batch.mjs`, one bundle per three films. The delivery record is
`docs/operations/creative-motion-v3-round39-six-languages.md`: what each language is, what it does not yet do, the
per-film frame count measured with ffprobe, byte count and sha256, the contact-sheet and index-sheet inventory, and the
lineage note that these films have no knowledge release, direction id or authorization behind them.

Two errors were caught before the delivery was called done: the first version of the document carried hashes for only the
last render batch because the second batch overwrote the report file, so every MP4 was re-hashed from disk; and the frame
counts were computed guesses, two of which were wrong (iso 160 measured 240, keynote 160 measured 198), so the table now
carries measured counts.

Section 10 as written remains open: knowledge retrieval, visual-language selection, executable capability binding,
treatment decisions, geometry validation and authorization per language, plus one shared factual content set across all
six. What exists is the language layer and its rendering.

### 10.1 Binding swiss-motion: a recipe and a release, no authorization yet

On 2026-12-08 between 09:28 and 09:33 EET `motion-visual-language-swiss-v1` became a recipe rather than only a
renderer component:

- `configs/editorial/motion-recipes.json` now holds 27 recipes. The new one uses component `motion-visual-language-swiss-v1`,
  template `visual_language` with parameters `visual_language` and `beat_frames`, and purposes `["concept"]`.
- `apps/renderer/src/hero/MotionGraphic.tsx` renders that template through `VisualLanguageComposition`, taking its scene
  from `apps/renderer/src/languages/demo-scene.generated.ts`, which `scripts/generate_visual_language_scene.py` builds
  from `configs/editorial/visual-language-demo-gps-v1.json`.
- `src/clipforge/editorial/motion_catalog.py` gained the component id and the eleven language source files in
  `REFERENCE_SOURCE_PATHS["motion-ref-native"]`.

Digest order matters and cost three failed loads. The reference digest covers the generated route file, and that file's
bytes contain the recipe digests, so the only order that verifies is: recipe digests, then regenerate routes, then the
reference digest, then regenerate routes again. The recipe digest has to be computed from the validated model rather than
the raw JSON, because the model fills defaults the raw record does not carry; a raw-dict digest fails verification with
"stale recipe hash". `MotionCatalog.load()` now verifies with 27 approved recipes and native reference digest
`a8f44293323e…`.

The active release could not be edited. `knowledge-release-creative-motion-v2`'s own membership rule says a recipe added
later is admitted by cutting a new release, never by editing that one. `knowledge-release-creative-motion-v3` was cut at
09:32 EET naming all 27 approved recipes and is now active; v2 is retired with its manifest re-digested.

Evidence run at 09:33 EET: `pytest tests/test_editorial_knowledge.py tests/test_creative_motion_engine.py -q` → 39 passed;
`pytest tests/test_direction.py -q` → 18 passed; `npx tsc --noEmit` in `apps/renderer` → clean.
`tests/test_advanced_hero_chrome.py` did not finish inside the 110 s cap in this environment (timeout, exit 124), so its
state is unverified here rather than passing; in a combined run it reported four failures before the cap, which I cannot
name without a full run.

The five binding steps for swiss-motion, as they stand:

1. Knowledge retrieval and selection: release membership only. No code path I found selects a motion recipe for a language
   from a brief; the content set is fixed.
2. Executable capability binding: present. Catalog recipe → component id → generated route → `MotionGraphic` template.
3. Treatment decision: absent. No path chooses the language as a treatment.
4. Geometry validation: absent for this route. `motion_graphic_geometry_digest` covers hero motion events; the
   visual-language route is not validated that way.
5. Authorization: absent. `clipforge hero direction plan` requires an ingested source asset, an approved Hero candidate,
   and a hash-bound knowledge context with its decision trace. The demo content has none of the three, so no direction can
   be authorized for it yet.

swiss-motion is admitted but not bound end to end, and the other five languages still have neither a recipe nor a release.

### 10.2 The other five languages, the Chrome failures named, and what blocks a receipt

At 09:34 EET the remaining five languages became recipes the same way swiss did: `motion-visual-language-whiteboard-v1`
(whiteboard), `-iso-v1` (iso-infographic), `-keynote-v1` (dark-keynote), `-blueprint-v1` (blueprint) and `-pictogram-v1`
(pictogram-motion). Each names its own component id, carries `visual_language` and `beat_frames`, purposes `["concept"]`,
`supports_rtl: true`, and falls back to `context-line-v1`. The catalog now verifies with 32 approved recipes and native
reference digest `d11b3a500262…`. `knowledge-release-creative-motion-v4` was cut at 09:34 EET naming all 32 and is active;
v3 is retired. `knowledge-release-creative-motion-v4` therefore admits six visual-language recipes, one per language.

Evidence at 09:34 EET: `pytest tests/test_editorial_knowledge.py tests/test_creative_motion_engine.py tests/test_direction.py -q`
→ 57 passed; `npx tsc --noEmit` in `apps/renderer` → clean. Pushed as 42a2c89.

The four Chrome failures from the combined run were an artifact of the 110 s cap. Run one case at a time, the file has 14
tests: `test_chrome_advanced_review_page` passes, and twelve of the thirteen
`test_chrome_advanced_render_shows_reviewed_broll_and_caption[...]` cases fail in about 5 s each
(legacy, clean-direction, kinetic-typography, kinetic-expressive, image-reveal, image-product, image-video, mask-reveal,
mask-ellipse, mask-rounded, text-stack-3d, sticky-grid, arabic-kinetic); `[legacy]` exceeded a 25 s single-case cap. They
fail for one reason, quoted from the renderer log: `caption font hash changed: clipforge-dejavu-bold.ttf; use a new reviewed
font recipe`. The pinned recipe expects sha256 `b5d64817…`; `apps/renderer/assets/fonts` holds only `concat/`, so the lookup
falls back to `/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf`, whose sha256 is `d1c3ff99…`. This is an environment
mismatch in the font supply, not a consequence of the recipe work, and it blocks every advanced-hero render in this
checkout, which means no render receipt can be produced here until the pinned font is installed or a new reviewed font
recipe is cut.

Two facts about the authorization path that the five-step list in 10.1 did not yet carry:

- A real stack with an asset, a candidate and a plan survives at `/tmp/cf-ar/stack`: source `source-1`, candidate and plan
  `2dc59662-d04d-53d3-9c74-ff336a87d282`, direction `direction-chrome` (option-b), run
  `960ec1c1-3693-4b59-bc00-72f2cd6aeabd` with its `authorization.json`. Its direction carries a `motion_catalog_sha256`
  from before today's catalog, so it cannot be extended in place; any new direction has to be saved under a new
  direction_id.
- `DirectionMotionGraphic.template` in `src/clipforge/schemas/direction.py` is a closed `Literal`. It has no
  `visual_language` value, so a direction cannot name a visual-language treatment at all. Step 3 is therefore a schema
  change plus its geometry rules, not a wiring task, and step 5 stays unreachable until step 3 exists.

### 10.3 The font block was a supply path, not a missing font

The pinned DejaVu build is on this box. `/home/sandbox/fonts/clipforge-dejavu-bold.ttf` and
`/tmp/archfonts/staged/clipforge-dejavu-bold.ttf` are both sha256 `b5d64817b6331723b5e59eaaa6db90057cbed58e9733f65687f110638192359f`,
the exact value in the reviewed recipe. The renderer only looked there when `CLIPFORGE_CAPTION_FONT_DIR` was set, and this
checkout's renders were not setting it, so the lookup fell through to the system DejaVu at `d1c3ff99…` and the guard
refused. No new font recipe is needed and none was cut.

Re-run of one Chrome case with `CLIPFORGE_CAPTION_FONT_DIR=/home/sandbox/fonts` at 09:40 EET
(`test_chrome_advanced_render_shows_reviewed_broll_and_caption[clean-direction]`): the renderer log for run
`7f212bb8-2b13-4132-98ce-e2ec1130829f` records imports, bundle, select and render each started and finished, render stage
47.1 s, zero `caption font` errors, and the run directory holds `authorization.json` plus the candidate's
`caption-alignment.json` and `caption-time-map.json`. The pytest process itself was cut by my 90 s per-command cap during
its pixel assertions, so the case has not yet been observed green end to end; the guard and the render both passed.

Every render and every Chrome case in this checkout needs `CLIPFORGE_CAPTION_FONT_DIR=/home/sandbox/fonts` (and
`CLIPFORGE_QURAN_FONT_DIR` where the Quran pack is expected) until the pinned files are copied into
`apps/renderer/assets/fonts`.

### 10.4 Step 3 exists now: visual_language is a direction treatment template

`DirectionMotionGraphic.template` and the advanced render event's template are no longer closed against the visual
languages. `visual_language` is a template, the six admitted components are its allowed `component_id` values, and
`MotionGraphicParameters` carries `visual_language` (one of the six language ids) and `beat_frames` (6-60, default 24)
under its own `parameter_set`. `VISUAL_LANGUAGE_COMPONENTS` in `src/clipforge/schemas/motion_catalog.py` is the single
mapping from a language to its component, and both schemas refuse a graphic whose component does not match its declared
language, refuse a visual-language graphic with no parameter set, refuse asset timing on it, and refuse an authorized
interval shorter than one beat plus the composition's 30-frame tail, with the numbers in the message. The
`direction_service` evidence gate treats the template like the other creative recipes: exact source evidence and a
reviewed interval, with no invented semantic terms.

Evidence at 09:45 EET: `pytest tests/test_direction.py -q` → 19 passed (18 existing plus one new case that accepts the
swiss graphic, refuses a whiteboard component on a swiss declaration, and refuses a 30-frame interval);
`pytest tests/test_creative_motion_engine.py tests/test_editorial_knowledge.py tests/test_motion_interval_frames.py -q`
→ 50 passed; `pytest tests/test_advanced_hero.py -q` → 52 passed in 62 s.

### 10.5 A real direction for swiss-motion, and the next wall behind it

Against the surviving Arabic stack (`/tmp/cf-ar`, source-1, candidate `2dc59662-d04d-53d3-9c74-ff336a87d282`) a new
direction was saved at 09:47 EET: `direction-visual-language-swiss`, digest `e4f248104a1a`, catalog fingerprint
`2d80a4ad9637`, with `motion-visual-language-swiss-v1` as option-b's treatment (graphic `visual-language-swiss-1`,
840x400 at x 72 y 900, interval 0-1.2 s, `beat_frames` 6, display text the option's own Arabic sentence). The direction
replaced the option's kinetic-typography graphic rather than sitting beside it, because two graphics in the same option
would overlap.

Two facts that came out of doing it rather than reading it:

- The candidate's clip is 1.2 s (its caption time map is a single 0-1200000 segment), which is 36 frames at 30 fps. The
  schema's rule (one beat plus the 30-frame tail) fits only at the minimum `beat_frames` of 6. The swiss composition needs
  `max(150, beat_frames x (nodes + statements) + 30)` frames, which is 294 for the eleven-statement demo scene, so this
  candidate cannot play the treatment end to end. It is schema-valid and honestly too short; a longer candidate is
  needed for a real swiss film.
- `clipforge hero advanced plan source-1 <candidate>` then refused the persisted plan as stale
  (`motion graphic geometry evidence is stale`, the kinetic graphic's geometry was computed against the old catalog), and
  re-planning produced `d04c6933-5320-4e39-8505-a813fcc6c715` with no blocker.

The render that would issue the receipt then stopped at the renderer's own production whitelist:
`render-advanced-hero.mjs:271` throws `unsupported production motion graphic visual_language` (run
`1afcd9ad-bb1c-4eda-b560-b1a8717b9452`). The schema admits the template, the renderer component exists, and the advanced
render script does not list it yet. That whitelist is the next unit, and the receipt stays out of reach until it is done.

### 10.6 The advanced hero path cannot carry a visual language, and why that is the honest end of this route

Two renderer whitelists had to admit the template before the pipeline could even reach the treatment:
`render-advanced-hero.mjs` (its `motionGraphicTemplates` set plus a language-to-component map, because the component
depends on the declared language) and `AdvancedHeroDraft.tsx` (its own template check). With both patched, the render on
the Arabic stack got past validation and failed inside the component tree instead:

- run `af834e37-db0f-4e78-8dcd-2925d1810390`: `unsupported production motion graphic visual_language` thrown from
  `AdvancedHeroDraft` (that was the second whitelist, now patched);
- run `2c7aa522-628a-4aea-b37a-3c595639b3fe`: `creative motion asset must be a staged local filename` thrown from
  `CreativeMotionGraphic`.

The second error is the real answer, not a missing patch. `AdvancedHeroDraft` renders every motion graphic through
`CreativeMotionGraphic`, whose contract is a boxed illustration inside the declared `x/y/width/height` rectangle, with a
staged asset for the templates that reveal media. A visual language is not that: `VisualLanguageComposition` paints the
whole 1080x1920 frame, and the declared box for this direction is 840x400. Rendering it inside the box would need a
uniform scale of 0.21 to fit 1920 px of composition into 400 px of height, which is unreadable, and rendering it
full-frame would cover the caption lane the advanced path reserves (its own limit puts graphic bottoms at 1320) and
contradict the box the direction declares.

So the advanced hero render path's treatment model, a boxed illustration beside captions, cannot express a visual
language film, and forcing it would either lie about the painted region or cover the captions. The receipt the brief asks
for cannot be produced through this path without a design decision:

1. Give the visual languages their own render path with their own authorization record, which is what the six delivered
   films already are; that path would need a receipt type that binds a film rather than a boxed event, and its
   authorization would have to cover a full-frame treatment.
2. Or design a boxed variant of each language for the advanced path, sized to live above the caption lane. That is a
   design task, not a wiring task, and each variant would be a new template with its own geometry rules.

Neither is mine to choose. What is committed is the honest half: the schema admits the template with its component,
purpose and interval rules (10.4), a real direction exists against a real candidate (10.5), and the render path refuses
the treatment for a stated structural reason rather than silently shrinking it.

### 10.7 One authorization concept, two treatment kinds

The advanced hero path is a boxed-illustration-beside-captions model: every motion graphic it authorizes is an
illustration inside a declared rectangle that must stay clear of the caption lane, and its receipt binds the render batch,
the source bytes, the renderer dependency hash and, through the batch input, the direction, plan, catalog and release.
A visual language is a different treatment, not a bigger box: it owns the frame, and squeezing a full-frame poster into an
840x400 rectangle would misrepresent what was painted. Wiring one into the other is therefore not a missing patch and
should not be attempted again; a language that wants to sit beside captions would have to be designed as a boxed variant,
which is a different design.

Rather than add a second authorization concept, `AdvancedRenderAuthorization` gained two fields: `treatment_kind`
(`boxed_graphic` or `full_frame_visual_language`, defaulting to boxed) and `frame_coverage` (`graphic_region` or
`full_frame`), with a validator that keeps them consistent, so every existing receipt still validates unchanged.
`clipforge.hero.visual_language_render.authorize_visual_language_film` issues the film receipt through that same record:
it re-reads the direction and recomputes its digest, requires the live catalog fingerprint, the recipe's own hash, version
and component, the language the recipe renders, the active knowledge release and its manifest, the source hash carried by
the direction, the content set bytes, the renderer dependency hash, and the composition's frame requirement
(`max(150, beat_frames x (nodes + statements) + 30)`), refusing with both numbers when the clip cannot carry the film.
The receipt names the film as its item, binds `batch-input.json` by hash and stages the direction and content set.

Evidence at 09:51 EET: `pytest tests/test_visual_language_render.py tests/test_direction.py tests/test_creative_motion_engine.py tests/test_editorial_knowledge.py -q`
→ 61 passed, including a receipt that binds every hash, a refusal when the film is too short, and a check that the shared
record still defaults to a boxed graphic and refuses a full-frame kind with boxed coverage.

### 10.8 Six film receipts, one per language, on a synthetic candidate

A 10 s source was built on the fixture path and labelled synthetic: it is a generated fixture clip, not production footage
and not Ammar's footage. `/tmp/film-stack`, candidate `39b67ea4-ede6-5464-bd54-7aba7e15f5f2`, one time-map segment,
duration 10.000 s, 48 aligned words, preview and Hero both approved. The mining profile was widened to admit a 10 s
candidate because the fixture's short profile caps candidates at 2 s. The production aligner is not installed in this
sandbox (whisperx missing, `model_missing`), so this used the same fake aligner the test fixtures use; that is a property
of this sandbox, not of the pipeline.

Six directions and six receipts were then issued through the shared record, each language against the same candidate, the
same shared content set and its own direction:

| language | authorization_id | direction_id | direction sha | batch sha | coverage |
| --- | --- | --- | --- | --- | --- |
| swiss-motion | 16684940-2870-48af-ba9b-c799a0d28ac9 | direction-film-swiss-final | 4e929c022e07 | 4cd76c9cb179 | full_frame |
| whiteboard | 20c1a5ff-6bd5-46cc-845c-25916c18ab93 | direction-film-whiteboard-final | 2afbcf63076a | 48e68e6317c7 | full_frame |
| iso-infographic | 43ca739f-682c-4582-9862-86d19132baff | direction-film-iso-final | 5e2c0db9e7f8 | 8a1f45c63afc | full_frame |
| dark-keynote | be0375f8-4995-4189-bf0c-b61c2815e741 | direction-film-keynote-final | 91f6721176da | 54485b62637d | full_frame |
| blueprint | 6a340574-b127-4f57-afb2-acbe45cb4f6c | direction-film-blueprint-final | 5b1c47aae374 | d85f13b2137f | full_frame |
| pictogram-motion | 733b0ebf-b7d6-47f2-a7a7-434ec38b8759 | direction-film-pictogram-final | a5116eef5bd7 | 773d3f4f0ee0 | full_frame |

All six bind the same source sha256 `7f28ba79acf8…`, the same catalog fingerprint `eb682f81fd8f…`, the same release
`knowledge-release-creative-motion-v4`, the same renderer dependency hash `8716c5c94af4…` over 94 files, and each its own
direction digest and `batch-input.json`. The receipts live at `/tmp/film-run-<language>/authorization.json` with a stable
copy of the direction each one staged.

Two facts the chain produced:

- The recipe's own duration ceiling is 8 s (`duration_max_us`), and the composition needs
  `max(150, beat_frames x 11 + 30)` frames for the eleven-beat content set. At 8 s that caps the film at 19 frames per
  beat (239 frames needed, 240 authorized). A longer film needs a longer recipe bound, not a longer clip.
- These receipts authorize a film; they do not prove one was rendered. No MP4 exists for these six yet, so the next step
  is to render each film through the film path and verify the output against its receipt (frame count, hash, and the
  treatment kind it declares), rather than treating the receipt as a delivery.

### 10.9 Receipts that equal their films, six of six

Environment limit, stated here rather than in a footnote: this sandbox has no production aligner (whisperx is not
installed; the pipeline reports `model_missing`). Every film below is therefore proved against the fixture aligner and a
synthetic 10 s source (`/tmp/film-stack`, candidate `39b67ea4-ede6-5464-bd54-7aba7e15f5f2`, labelled synthetic). Nothing
here is Ammar's footage and nothing here ran through a production alignment.

The scene is data now. `scripts/generate_visual_language_scene.py` writes both
`apps/renderer/src/languages/demo-scene.generated.json` (scene plus its sha256) and the TypeScript module, which carries
the same digest; `--check` refuses a missing, stale or differently-generated pair, and a test enforces it.
`scripts/build_visual_language_props.py` builds renderer props from the JSON artifact, so no tool parses TypeScript to
recover data the generator already had. The scene is 5 nodes and 3 statements, 8 beats; at 19 frames per beat the
composition needs 182 frames.

Six films were rendered from that artifact and then authorized at the measured count, so receipt and film agree exactly:

| language | authorization_id | frames authorized | frames measured (ffprobe) | mp4 sha256 | receipt equals film |
| --- | --- | --- | --- | --- | --- |
| swiss-motion | 437eb00b-… | 182 | 182 | 2657d20ed990… | yes |
| whiteboard | 79db3ba8-… | 182 | 182 | eb719e25c607… | yes |
| iso-infographic | 6d75d20b-… | 182 | 182 | 036c024e9828… | yes |
| dark-keynote | 559cc44f-… | 182 | 182 | 751a39d1c21b… | yes |
| blueprint | 7334dcee-… | 182 | 182 | 830d783da7ed… | yes |
| pictogram-motion | 3d8e1a3e-… | 182 | 182 | fe1b4fd40ba0… | yes |

All six bind the same scene digest, catalog fingerprint, release `knowledge-release-creative-motion-v4`, source sha256
`7f28ba79acf8…` and renderer dependency hash, and each its own direction (`direction-film-<language>-final2`) and
`batch-input.json`. Receipts, films and stable direction copies live together in `/tmp/film-run-<language>/`. The earlier
six receipts at 240 frames are superseded: 240 came from counting both statement languages, while the generated scene
carries the Arabic statements only, which is what the renderer paints. Frame 120 of the swiss film was decoded and
inspected: the shared Arabic title and all three statements are painted, so the film carries the content set rather than an
empty stage.

Evidence at 10:28 EET: `pytest tests/test_visual_language_render.py tests/test_direction.py tests/test_creative_motion_engine.py tests/test_editorial_knowledge.py -q` → 62 passed; `npx tsc --noEmit` in `apps/renderer` → clean.

### 10.10 Clipped headline in the swiss film, measured and fixed

Frame 120 of the swiss film showed the Arabic headline running to the edge of its cell and being clipped there. Measured on
the decoded frame: the paper spans x 73-1007, and the headline's drawn box ended at x 1007, the paper's own right edge,
with zero margin, inside a cell that carries `overflow: hidden`. The statements in the same six-column cell ended at 1004,
so the headline was the only block with no inset.

The fix is the layout's own unit rather than a nudge: the headline cell now takes `paddingLeft`/`paddingRight` of the grid
gutter (20 px) on both sides with `boxSizing: border-box`, and the text wraps (`pre-wrap`, line-height 1.08) instead of
being clipped. Re-rendered and re-measured: the headline box now ends at x 987, a 20 px margin inside the paper, wrapped
to two lines whose bottom (y 857) still clears the first statement rule at y 985. Frames 120 and 170 measure identically.

The swiss receipt was re-issued at the measured count after the fix: authorization `d32b14cb-f8fe-4ffc-a6a2-91273dbc4d94`,
182 frames measured, mp4 sha256 `fb97453ee0174b1d4ede736800f8c86049bb0230dfaf60b57d5bcc27d5fc66b5`, direction
`direction-film-swiss-final3`. It supersedes `437eb00b`.

The other five films were measured with a coarse edge test, which is only meaningful for light layouts: whiteboard and
pictogram-motion have no dark pixel within 6 px of any frame edge; iso-infographic has 29 and its dark bbox reaches
x 1079, which needs a per-layout look rather than a coarse count; dark-keynote and blueprint are dark-background films
where that test measures the background, so each needs its own text-box-versus-region check.

## 10.11 The isometric film clipped its own label, and the fix was measured

The swiss headline fix (10.10) raised the question of whether the same defect existed
elsewhere. A dark-pixel scan of frame 120 of every film put 29 dark pixels at
x 1074-1079, y 573-584 in iso-infographic, hard against the right edge of a 1080-wide
frame. A 2x crop of that region showed the Arabic word ending the label band running off
the picture: the last letter was cut by the frame, not by any drawn box. The defect was
in the label band, not the headline: block labels are SVG `text` with `textAnchor="middle"`
placed at the projected centre of a block, and a block near the right edge pushes its
centred label past the frame.

Fix: each label's anchor is clamped into a safe band using a width estimate
(`length * 34 * 0.52 / 2`, capped at 240 px), and the leader line ends at the clamped
anchor so the label still points at its block. The estimate is not trusted on its own:
the film was re-rendered and re-measured. After the fix, frame 120 has zero dark pixels
inside the 6 px edge band, and the label band's ink runs x 98-1014, leaving a 65 px
margin on the right (1080 - 1 - 1014). The receipt was re-issued for the new render:
`8ccbd400` at 182 measured frames, MP4 sha256 `870648065b1e...`.

The other four films were checked the same way at frames 60, 120 and 180, with the
background sampled per layout rather than assumed, since dark-keynote and blueprint are
dark and a dark-pixel test says nothing there: whiteboard (bg 252,252,250), dark-keynote
(bg 4,5,9), blueprint (bg 22,68,125) and pictogram (bg 255,245,231) all have no ink
within 48 px of any frame edge at those frames. Limit, stated plainly: a frame-edge band
test proves no glyph touches the picture. It does not prove each text block sits inside
its own declared region, which is a per-block measurement against each layout's
container geometry and is still outstanding for these four.

## 10.12 The isometric diagram ran off the frame, in both content sets

The spacing content set (10.13) put a wider set of labels through the same six layouts, and a
per-frame ink test at frames 60, 120 and 180 found iso-infographic with 1,162 pixels within 12 px
of the right edge, the ink running to x 1073 on a 1080-wide frame. It was not text this time: the
last isometric block's right face was cut by the frame edge. The same measurement on the GPS film
gave the identical 9,011 pixels in the 48 px band and the identical 1,162 within 12 px, so this
was a standing overflow in the layout, not something the new content caused. The grid is laid out
from a fixed centre at x 220, and a five-station journey projects to a width of 975 px, which
does not fit the 984 px between 48 px margins once it starts at x 98.

Fix: the component measures the projected extent of every block at full height and shifts the
whole group so that extent sits inside the 48 px margin. The dot lattice stays where it was, since
it is a repeating ground and shifting it would leave a bare band on one side. The first attempt at
this got the sign of the shift wrong, because the extent is measured relative to the projection
origin while the shift is applied to the centre; the render was measured after that attempt and
showed the ink pushed to x 1079, which is how the error was caught rather than shipped. After the
correction, frame 120 has no ink inside the 48 px band and the ink bbox runs x 52-1028, so both
margins are 52 px. The GPS receipt was re-issued for the new render: `3499ac57` at 182 measured
frames, MP4 sha256 `1a27df423998...`.

The swiss red accent bars sit 24 px inside the frame edge (x 1032-1055) in both content sets and
have no ink within 12 px: they are a drawn element of the layout, not a clipped one, and are left
as designed.

## 10.14 The swiss statement rows sliced their last line

The spacing set's statements are longer than the GPS captions: three lines instead of one or two.
In the swiss layout each statement occupied a single grid row of about 130 px inside a container
with `overflow: hidden`, so the last line's descenders were cut by the rule below. The contact
sheet showed it plainly at frame 175, where "الخمس." and "مع الحشو." lost their lower strokes.

Fix: each statement takes two grid rows, so the container has the height the text needs. The type
size was not reduced; a silent shrink to fit a fixed row is the defect this ledger keeps recording,
not the fix for it. After the change, frame 175 of the spacing film shows all three statements with
their final words complete, and the third statement's ink ends at y 1738 against a paper bottom at
y 1848. The GPS film was re-rendered and re-checked the same way, since its statements moved down
with the wider rows.

Receipts re-issued for both: GPS swiss `76a06f0e` at 182 frames, MP4 sha256 `5ee59337c298...`;
spacing swiss `e82abf71` at 182 frames, MP4 sha256 `9f9cc2da1f26...`. Contact sheets for both are
under `docs/operations/assets/round39/`, regenerated from the new renders.

## 10.15 Caption fit is measured, declared and refused, not eyeballed

Six layouts sized their caption geometry for the short GPS lines, and the longer spacing set
exposed them one at a time. Fixing that per layout would have left the next content set free to
rediscover it, so the rule is now the same for every language.

The contract: each layout declares the rect it reserves for its caption, as data in
`scripts/build_visual_language_props.py` (`captionRegions`), and the caption's text element is
marked `data-caption-text`. `scripts/measure-visual-language-captions.mjs` mounts the composition
in the browser through the existing seek harness, reads each caption's drawn rect against its
declared region, and writes a report with the overflow on each side and the line count. The
caption must be inside its region, and an element that can clip (overflow not `visible`) must not
have content larger than its own box. `authorize_visual_language_film` refuses a film whose report
is for another language or shows any violation, and can refuse a film with no report at all
(`allow_unverified_caption=False`). `tests/test_visual_language_caption_fit.py` measures all six
languages against the longest content set we have and asserts containment, so the rule is checked
rather than remembered.

What the measurement found, before and after (frame 181, spacing set): swiss 6 violations,
whiteboard 1, iso 2, pictogram 2, keynote 0, blueprint 0; after the fixes, zero in all six. The
fixes were structural, never a smaller type: swiss captions took two grid rows and a line box of
1.4 instead of 1.16, and its statement container no longer clips; whiteboard's node boxes gave up
60 px of height and 40 px of row gap so the caption sits below the grid instead of on top of the
third row; iso's closing statement is the marked element (the headline had been marked by mistake);
the pictogram and iso regions were declared where their captions actually sit.

Coverage, stated because it is not uniform: swiss renders all three statements, iso renders
`statements[1]`, and whiteboard, keynote, blueprint and pictogram each render `statements[0]`. The
films are not comparable on how much of the content set they carry, and the consolidated document
has to say so per language next to each receipt.

Receipts re-issued after the fixes: GPS swiss `f4092e67` (sha `9c00236720a1`), GPS whiteboard
`6c96a16f` (sha `676b111ea07e`), spacing swiss `8773d7d0` (sha `3e04f613cc44`), spacing whiteboard
`be2b7853` (sha `3063727f5160`).

## 10.16 Every receipt now binds the code that produced its film

The caption contract changed renderer files, so the receipts issued before it no longer bound the
current renderer dependency hash. Rather than leave eight receipts describing an older renderer,
all eight films were re-rendered and re-issued: GPS iso `d5ce2ba1`, keynote `b468b5c0`, blueprint
`5b1668f8`, pictogram `c2637eb8`; spacing iso `0fcdf029`, keynote `e1425763`, blueprint `a7c6926d`,
pictogram `1e64bcdc`. Each verifies at 182 measured frames against the MP4 on disk. The renders are
deterministic: eight of the twelve MP4 hashes are unchanged from the earlier run of the same
content set, which is the check that the caption work did not quietly alter films it did not
touch.

The twelve contact sheets under `docs/operations/assets/round39/` were regenerated from these
renders and are current.

## 10.17 Every receipt now carries the caption evidence, and one batch of receipts is void

The receipt path could already refuse a film with a bad caption report, but nothing was passing a
report, so the rule was advisory. All twelve films were re-issued with `allow_unverified_caption=False`
and their measured report attached: GPS swiss `142e6335`, whiteboard `205f45aa`, iso `97fb6658`,
keynote `0c6e7870`, blueprint `a7a86b39`, pictogram `055f6ca5`; spacing swiss `72a66856`, whiteboard
`4817b866`, iso `087123c5`, keynote `810afe3b`, blueprint `42474c27`, pictogram `c03c9ff1`. Each
verifies at 182 frames against the current MP4.

One batch before it is void and is recorded rather than quietly replaced. A first attempt at this
re-issue copied its films from the older per-language run directories instead of the new renders, so
twelve receipts (`1c4c3ba9`, `e7c9cde4`, `bbfb6c22`, `d53c313c`, `4404440d`, `bdd179a8`, `30220f2c`,
`9fd92df6`, `e03f0944`, `949db9ad`, `14a95d2b`, `61749c51`) bound films that were not the ones just
rendered. The hashes in the table exposed it: eight of them matched renders from an earlier pass. The
run directories from that attempt are left in place as the evidence.

## 10.18 The stress fixture found a declared region that was not derived from its own top

The caption test on the stress content set was red and the failing language was blueprint: its
caption overflowed the declared band by 6.78 px at the bottom. The cause was in the declaration, not
the layout: the blueprint region's top had been moved to 1570 while its height was still computed as
`FRAME_H - SAFE - 1640`, so the band ended 70 px short of where it claimed to end. The height is now
derived from the region's own top, the test passes, and the fixture stays in place so the next
content set cannot be longer than what is covered without failing here first.

## 10.19 Pictogram: the closing rule sat inside the paragraph

The gold rule under the pictogram's caption was pinned at a fixed top, 150 px below the caption's
top. With a three-line caption that put it between the second and third lines, where it read as a
strikethrough. The rule is now anchored to the safe bottom, so it sits below the whole paragraph
with clearance: at frame 175 of the spacing film the paragraph ends at y 1585 and the rule draws at
y 1810, and with the five-line stress caption the paragraph ends at 1707, still clear. Both films
re-rendered and re-issued: GPS pictogram `0a7099ce` (sha `73cf0685c17b`), spacing pictogram
`c3b3c95c` (sha `0a7b7e6aa28f`).

Also added: `scripts/issue_visual_language_receipt.py`, which re-issues one film's receipt with its
caption report attached, so a re-render does not need a bespoke script each time.

## 10.20 Whiteboard: the odd node left half a row empty

Five nodes in a two-column grid put the fifth alone in the left column, with the right half of that
row empty; the composition read as unfinished. The odd node out is now centred in its row, so the
diagram reads 2-2-1 and the closing caption keeps the band below the grid that 10.15 gave it. Both
films re-rendered, caption fit re-measured clean, receipts re-issued: GPS whiteboard `7c4b6472`
(sha `8a8f8dc5b209`), spacing whiteboard `7fec4910` (sha `53492cc47915`).

## 10.21 Isometric: label collisions, and a caption band that was declared 70 px short of the frame

Three labels collided at one baseline, the closing caption sat at a fixed 470 px from the bottom,
and the declared caption region ran to y 2148, past the safe bottom at 1848, because its height was
still computed from a constant (1240) rather than from the region's own top.

The label ladder is now three baselines 70 px apart starting 190 px above the tallest block, so no
two labels share a line and none sits on a block face. The caption is anchored at 160 px from the
frame bottom, and the region is declared as 1440..1848 with its height derived from its own top.
Both films re-rendered from the final props and re-issued: GPS iso `46c1b8e5` (sha `1aa23277ae5e`),
spacing iso `ac68fb92` (sha `8b481ccecb78`), 182 frames each. The caption measurement is clean on
both content sets, and `tests/test_visual_language_caption_fit.py` passes on the stress set.

The region change does not move a pixel: the layouts do not read `captionRegions`, only the
measurement harness does, and both films hash identically before and after it.

## 10.22 Dark keynote: empty card bodies, a hole in the last row, and the caption floating mid-frame

The windows drew a title bar, a label and two 6 px placeholder bars inside a 250 px card, so the
lower half of every card was empty, and the caption sat at 640 px from the bottom with 568 px of
black stage under it. With five nodes the second row also left its third cell empty.

The cards now carry the scene's own data: the label, its `note` line, and a footer rule with the
node's `value` and `role`. They are 420 px tall, the grid is centred on the frame so a short last
row sits in the middle, and the caption is anchored at 200 px from the bottom inside a region
declared 1440..1848 with its height derived from its own top. Both films re-rendered and re-issued:
GPS keynote `ddaab64e` (sha `6e0abc2ba245`), spacing keynote `1484ebe8` (sha `b2ad84c84950`), 182
frames each. Caption measurement clean on both content sets, and the stress-set test still passes.

The bodies were checked in pixels, not in code: at frame 175 the lower card region carries 408 to
657 ink pixels per card (luminance above 60), where the previous render left that band empty.

## 10.23 Blueprint: the scribble was not a drawing, the sheet was half empty, the caption touched the title block

A revision cloud of 42 points swept across the section with no meaning, the drawing sat in the upper
middle of the sheet with the whole lower half and the right margin unused, and the closing caption
began 20 px under the title block's bottom edge.

The cloud is gone. The sheet now states what it measures: a 720 mm width dimension across the top
with extension lines to the section's own edge, a 340 mm height dimension down the left edge with
arrowheads at both ends and rotated text inside the sheet, and a bore callout whose leader starts on
the bore's own edge and lands on the diameter, `Ø180` (the drawing's 100 px radius read as the
diameter it declares). The section is enlarged to fill the sheet width, the sheet ends at 1520 so
the caption has its own band, and the caption starts 44 px below the sheet inside a region declared
1500..1848 with its height derived from its own top.

Both films re-rendered and re-issued: GPS blueprint `a8db89ae` (sha `d6eb32fa9e29`), spacing
blueprint `4b439539` (sha `4c273e201eb6`), 182 frames each. Caption measurement clean on both
content sets, and `tests/test_visual_language_caption_fit.py` passes (run 12:01, 39.9 s).

## 10.24 The iso pair was receipted across sets, and two labels read as debris

Regenerating the iso props for the final pass, I transposed the two output names: the file named for
spacing was built from the default GPS scene and the file named for GPS from the spacing scene. The
films were then rendered from the names rather than from the content, both receipts were issued
against the crossed pair, and the two iso contact sheets carried the other set's content. The owner
was sent the swapped spacing sheet and read the GPS title on it. Confirmed by hashing each film
against the props it was rendered from, and by printing the first statement of each props file.

Corrected: props rebuilt with the right scenes, both films re-rendered (GPS `1aa23277ae5e`, spacing
`8b481ccecb78`), captions re-measured clean on both sets, receipts re-issued: GPS iso `02a95241`,
spacing iso `7f228166`, 182 frames each. Sheets regenerated from the corrected films, and the
spacing sheet now opens on the spacing title. This supersedes the iso receipts in 10.21.

Two more defects in the same pass, both from the owner's pixel inspection:

- dark-keynote: the card title bar read `<node id>.app`, which at contact-sheet scale read as
  fixture debris. It is now the node id in mono caps (`HOUR`, `CONV`). The corner numerals are the
  scene's own node order (the node `value`), not debug output; they are now two digits so they read
  as sequence markers, with the role tag beside them.
- blueprint: the sheet now ends at 1450 and the caption starts at 1490, so a three-line caption
  ends near 1680 with about 240 px under it; the rotated `340 mm` label moved 21 px in from the
  sheet border, clear of the margin.

Receipts after this pass: GPS keynote `81b26a53` (sha `ff80643e9bef`), spacing keynote `8e3f85a2`
(sha `25865e3657ea`), GPS blueprint `510c8859` (sha `140fa9e61219`), spacing blueprint `0cab6314`
(sha `c3b8f3bcc53c`), 182 frames each, caption measurement clean on all six pairs (12:08 and 12:09).

## 10.25 Dark keynote: the void moved from the bottom of the card to the middle

The previous fix gave the card a label, a note and a footer, but all three sat in the top 60 px of a
420 px card, so the interior still read as a header over a dark void. The label and its note are now
a block centred in the card body, the label at 34 px and the note at 18 px, with the footer rule and
the order marker below them. Measured on frame 175 of the GPS film, ink in the card's three vertical
thirds now reads 0 / 1,366-1,497 / 688-960 pixels, so the content sits in the middle of the card
rather than at its top edge.

Both films re-rendered and re-issued: GPS keynote `f69e6ce6` (sha `008378073ad0`), spacing keynote
`9f188996` (sha `84e96cd2e346`), 182 frames each, caption measurement clean on both content sets.
The receipt tables in the section 10 consolidated document were then rebuilt from the live receipts
and the files on disk, so every id and hash in 10.3 and 10.4 is the current one.

## 10.26 Dark keynote: the order marker was the node's data, not its position

The marker in the card footer printed the node's own `value`, which in the GPS set is 4, 2, 1, 3, 5,
so the cards read out of sequence on screen (04, 02, 01 / 03, 05) while the spacing set, whose values
happen to ascend, read 01 to 05. The marker now derives from the laid-out position, so both content
sets read 01, 02, 03 / 04, 05 left to right, and the marker stays a position marker rather than a
copy of a data field.

GPS keynote re-rendered and re-issued: `268e77fc` (sha `c36a8c6312c2`), 182 frames, caption
measurement clean. The spacing film re-rendered to the identical sha `84e96cd2e346`, which is the
evidence that its markers were already in order and that the change touched nothing else; its
receipt `9f188996` stands. The GPS row in the section 10 receipt table is updated to the new
authorization and hashes.

# Round 40

## 11.1 The authorization now precedes the render, and the receipt binds the bytes

The Round 39 path rendered first and authorized afterwards: `render-visual-language-video.mjs` took
props and wrote an MP4, then `issue_visual_language_receipt.py` copied that MP4 and issued an
authorization for it. Its `receipt_equals_film` check compared frame count, width and height, so any
film of the same shape would have passed. That is a playability check, not lineage.

The production path is now four artifacts in the run directory:

1. `render-plan.json` (`plan_render`) validates every binding the film names and hashes the exact props
   the renderer will receive, including that the props carry the authorized scene.
2. `render-authorization.json` (`authorize_render`) is issued before any frame exists and carries a
   `render_token` and the plan digest.
3. `<language>.execution.json` is written by the renderer itself: it refuses props whose hash is not
   the one the authorization names, refuses a composition whose frame count differs from the
   authorization, and records the token plus the sha256 of the bytes it wrote.
4. `output-receipt.json` (`verify_output`) binds that hash to the authorization and the plan, and
   refuses: a plan that changed after planning, an execution under another authorization or token,
   an execution that started before the authorization existed, a frame-count mismatch, a file on disk
   that is not the file the renderer wrote, and missing, wrong-language or violating caption evidence.

Evidence, run in this session:
- `tests/test_visual_language_production_lineage.py`, eight tests, all passing at 16:03 EET in 1.2 s,
  including the brief's required case: a different valid-looking MP4 with identical dimensions and
  frame count is refused.
- A real authorized render of the GPS swiss film at 16:04:34-16:05:07 EET through
  `scripts/production_render_visual_language.py`: authorization `bc22f772`, plan digest `67088fea`,
  output sha256 `9c00236720a12ea38aa99d0f4a2ed56e338787cedd7922d278945ded3b15a339`, 182 frames,
  1080x1920. The hash is identical to the Round 39 swiss film, which is determinism evidence for the
  renderer and confirms the new path renders the same film rather than a different one.
- Substitution check on that run: copying the whiteboard MP4 over the swiss output and re-verifying
  was refused with "the file on disk is not the file the renderer wrote: execution recorded
  9c00236720a1, disk holds 8a8f8dc5b209".

The standalone renderer without an authorization file is retained as the diagnostic path and proves
no lineage. No Round 39 receipt has been relabelled as a production receipt.

## 11.2 Advanced Hero visual-language dispatch takes its scene from the graphic

Round 39's renderer dispatch (`apps/renderer/src/hero/MotionGraphic.tsx`) selected the language from
the graphic's parameters but rendered `DEMO_SCENE` unconditionally: a direction could pick
`blueprint` and still show the GPS demo content. The branch also rendered outside any `Sequence`, so
the language composition saw film frames rather than its own event clock.

Changed:
- new `apps/renderer/src/hero/visualLanguageDispatch.ts` resolves language, scene and beat frames
  from the graphic and reports `scene_source` as `graphic` or `diagnostic-demo`, so the demo default
  is nameable instead of silent;
- `MotionGraphic.tsx` renders the visual-language card inside `<Sequence from={start}
  durationInFrames={duration}>` and passes `graphic.scene` when present;
- `apps/renderer/src/hero/visual-language-dispatch.test.ts` (2 tests) proves the graphic's own scene
  reaches the composition and that the demo path is labelled diagnostic.

Evidence, 16:06 EET: `npx vitest run src/hero/visual-language-dispatch.test.ts` in
`apps/renderer` -> 2 passed, 144 ms. Diagnostic render
`node scripts/render-visual-language-video.mjs /tmp/params/gps-swiss.json /tmp/film-dispatch-check`
completed at 16:06 EET, 182 frames, sha256 `9c00236720a1` - byte-identical to the section 7
authorized output, which is the expected result: the film route renders `VisualLanguage` directly and
does not pass through `MotionGraphic`.

Not covered by 11.2, and why: the producer half. `DirectionMotionGraphic`
(`src/clipforge/schemas/direction.py:311`, mirrored in `src/clipforge/schemas/advanced.py`) has no
scene field, so no direction can currently hand a scene to the renderer, and the demo fallback is
still the only reachable path for an Advanced Hero graphic. Adding the field changes the canonical
digest of every direction that serializes it (the schemas do not dump with `exclude_none`), which
touches the direction digests Round 39 receipts bind. That consequence is surfaced to the parent
before the field lands rather than absorbed quietly.

## 11.3 A visual-language direction now owns its scene (route 1, owner-approved)

Approved by the owner at 16:07 EET: the scene is content the direction authorizes, so it belongs
inside the direction digest rather than beside it.

Schema field added, named explicitly as required:
- `DirectionMotionGraphic` (`src/clipforge/schemas/direction.py`) and `MotionGraphicEvent`
  (`src/clipforge/schemas/advanced.py`) each gained `scene_id`, `scene_sha256`, `scene`.
  Validation: the three arrive together or not at all; the digest must match the canonical JSON of
  the scene; a scene needs non-empty nodes and statements; only `template == "visual_language"` may
  carry one.
- `_motion_graphics` (`src/clipforge/hero/advanced_build.py`) passes the scene through and refuses a
  visual-language graphic with no scene, so the renderer's demo scene stays diagnostic.
- The visual-language frame check now counts every beat (`beat_frames * beats + 30`). It previously
  counted one beat, so a three-beat scene passed a one-beat check and the 30-frame tail cut the last
  beats off. This is the same class of defect as the clipped headline.

What it does to direction digests: `canonical_digest` dumps every field, including a null one, so any
direction carrying a motion graphic gets a different canonical digest after this change. Round 39
receipts are unaffected in practice because they bind file bytes, not model digests: each
authorization records `items[0].staged_sha256` as the sha256 of the staged `direction.json` and
`scene.json`. Rehashed from disk at 16:13 EET across 38 receipts: 37 staged files, 0 mismatches. The
stored Round 39 direction files and their receipts were not modified, deleted, or relabelled.

What this does invalidate: `configs/editorial/motion-recipes.json` regenerated its
`motion-ref-native` content digest (`b106be0a5841`) because the native renderer source changed in
11.2, so the motion catalog fingerprint moved. The twelve Round 39 directions bind the old catalog
fingerprint and would refuse re-authorization as stale; that is expected, and re-saving the twelve
under new direction ids is a Round 40 act per the owner's condition.

Tests, 16:09 EET: `.venv/bin/python -m pytest tests/test_visual_language_direction_scene.py -q` ->
5 passed, and the same command over `tests/test_visual_language_direction_scene.py
tests/test_direction.py tests/test_creative_motion_engine.py tests/test_visual_language_render.py
tests/test_visual_language_production_lineage.py tests/test_visual_language_caption_fit.py` -> all
passed, 36 s.

Separate, not caused by this change and not fixed here: `tests/test_advanced_hero_chrome.py` fails
at font staging with "caption font hash changed: clipforge-dejavu-bold.ttf". That check compares a
system font (`/usr/share/fonts/.../DejaVuSans-Bold.ttf`) against a pinned hash in
`apps/renderer/scripts/caption-fonts.mjs`; the font is not a repo file and no font file or hash is
touched by 11.2 or 11.3, so this machine's font does not match the pinned recipe.

## 11.4 Caption evidence covers every frame, and coverage is part of the evidence

The measurement sampled two frames per film: the middle frame and the last one
(`measure-visual-language-captions.mjs`). A caption that left its declared region on every frame in
between produced an empty `violations` array, and the receipt path read an empty array as clean.

Changed:
- the script measures every frame of the composition (`frame_stride: 1`) and the report records
  `frames_total`, `frames_measured`, `captions_measured` and `complete`;
- `require_complete_caption_evidence` in `visual_language_render.py` refuses a report whose measured
  frames do not cover the film, whose count disagrees with the authorization's expected frames, or
  which measured no captions at all;
- both the authorization path (`authorize_visual_language_film`) and the output path
  (`verify_output`) call it, so neither a receipt nor an output can rest on a sample;
- `tests/test_visual_language_caption_fit.py` runs all six languages, so its subprocess timeout went
  from 300 s to 900 s: full coverage costs about 35 s per film.

Evidence, run at 16:19 and 16:21 EET, `node apps/renderer/scripts/measure-visual-language-captions.mjs`
over the six GPS props with the new full-frame measurement:
swiss 182/182 frames, 546 caption measurements, 0 violations; whiteboard 182/182, 76, 0;
iso-infographic 182/182, 111, 0; dark-keynote 182/182, 103, 0; blueprint 182/182, 85, 0;
pictogram-motion 182/182, 119, 0. Every report records `complete: true`.

Tests, 16:17 EET: `tests/test_visual_language_render.py` and
`tests/test_visual_language_production_lineage.py` -> 14 passed, then 8 passed in the render file
after the two new gate tests ("covers 2 of 182 frames", "measured no captions") were added.

What this does not yet prove: the six films above are the GPS content set. The stress set (three
long Arabic statements) has not been re-measured on every frame in this run; the preview test that
does it now covers every frame but was not executed here.

## 11.5 Sections 3 and 4: the capability model and the source-grounded content contract

Written in the parent's revised order (3 and 4 together, then 10, then 5 and 6 per language).

Capability model: new `docs/architecture/visual-language-capability-model.md` names the seven layers
(source facts, semantic entities and relationships, scene design, language grammar, drawing and motion
primitives, treatment orchestration, authorized rendering), inventories what each of the six modules
provides today, and records the violations with their file and line. The load-bearing rule: a
language defines how content is represented, never what content appears.

Content contract, extending the existing scene rather than a parallel model:
- new `src/clipforge/schemas/visual_language_scene.py`: `SceneNode` (kind from entity, object, process
  step, relationship, quantity, measurement, state, action, evidence-bound label, explicit metaphor;
  semantic role separate from drawing style; evidence indices), `SceneQuantity` (metric, unit, value,
  scope, comparison), `SceneEdge` (relation from causes, produces, enables, carries, measures,
  supports, part_of, contrast, sequence, plus evidence), `VisualLanguageScene` (unique ids, edges that
  name real nodes, every node, edge and statement citing a listed source, statement evidence aligned
  with statements). A quantity/measurement node without its meaning is refused; a metaphor that does
  not say what it stands for is refused; a node with no source is refused.
- both content sets rewritten to carry kind, semantic role, style, quantity and evidence per node,
  typed relations per edge, and per-statement evidence. The GPS set keeps its causal chain
  (satellites carry clocks, relativity produces the offset, correcting it enables the fix). The
  spacing set loses its invented chain: the forgetting curve measures two points, and the 2006
  meta-analysis supports the 2008 gap recommendation. That is three edges and a star, not four flow
  edges in a line, because the sources do not describe a journey from the meta-analysis into the gap.
- `scripts/generate_visual_language_scene.py` compiles the typed contract and derives the renderer's
  older fields from it (role from kind, edge kind from relation). The generated scene artifacts carry
  the typed fields, so a language can read meaning, and one that only reads role/value/statements
  keeps working. Regenerated: `demo-scene.generated.{json,ts}` and `spacing-scene.generated.{json,ts}`;
  `--check` passes for both.
- `apps/renderer/src/languages/scene.ts` gained `ConceptKind`, `SceneQuantity`, per-node kind,
  semantic_role, style, quantity and evidence, and per-edge relation and evidence.
- `apps/renderer/src/languages/Isometric.tsx` no longer sizes blocks from `node.value` with an index
  fallback. Height encodes a quantity only when every quantified node shares one metric; otherwise
  the blocks are equal. Comparing heights across "satellites", "atomic clocks" and "microseconds per
  day" would assert a comparison the content never made.

Tests, 16:28 EET: `tests/test_visual_language_scene_contract.py` (7 tests) and
`tests/test_visual_language_capability_boundaries.py` (13 cases) -> 18 passed, 1 xfailed. The xfail is
strict and deliberate: Pictogram still draws a fixed umbrella, bus and rain, so the guard turns green
only when section 5 removes that cast. `npx tsc --noEmit -p apps/renderer` is clean.

Render check, 16:28 EET: props rebuilt from the typed scene and rendered
(`node apps/renderer/scripts/render-visual-language-video.mjs /tmp/params/gps2-swiss.json
/tmp/film-contract-check`), 182 frames, 1080x1920, 30.9 s, 293,169 bytes, byte-identical in size to the
pre-contract swiss render. That is the expected result and a real limitation: swiss-motion draws from
statements alone, so typed node and edge meaning does not reach its output yet. Sections 5 and 6 make
the languages consume it.

## 11.6 Section 10: the shared creative object vocabulary

Built before the six languages are repaired, so the repairs consume one inventory instead of six
copies of it.

`apps/renderer/src/vocabulary/objects.ts` defines nine drawable archetypes - unit, instrument,
signal, receiver, curve, interval, bar, link, plate - each with a stable identity, a semantic role, the
states it may be shown in, one base geometry in a 0..100 box, and an animation envelope (entrance,
hold, exit in beat frames). None of them names a subject: `instrument` draws a satellite's clock, a
gauge or a thermometer without knowing which it is.

The same archetype is presented in six styles by a transform rather than by six definitions: line
(strokes only), pictogram (filled silhouettes, strokes become ribbons), isometric (projected outline),
schematic (drafting dimension line), geometric (flat blocks on a baseline rule), spatial (framed
viewport with a corner mark). A style that cannot draw an archetype is not an option: `present()`
throws for an unknown archetype or a state the archetype does not have.

Scene wiring: `SceneNode` gained a required `object` field naming the archetype, validated against a
Python mirror of the registry; both content sets now map their nodes (GPS: unit, instrument, plate,
bar, receiver; spacing: curve, bar, bar, bar, interval); the generator emits it; the renderer's
`SceneNode` type carries it. The spacing scene module also stopped exporting `DEMO_SCENE` under a
second name, which would have collided with the GPS module in any file importing both.

What the brief asks for and this does not yet do: the upstream implementation and licensed asset
library evaluation belongs to section 6, which the parent ordered with section 5. The vocabulary is
original geometry for now, and section 6 will decide which parts of it should be replaced by an
admitted upstream implementation, with file-level provenance and licence evidence.

Tests, 16:30 EET: `npx vitest run src/vocabulary/objects.test.ts` -> 5 passed (every archetype in all
six styles; no style is a copy of another; unknown archetype and unknown state refused; every node of
both content sets drawable in every style; primitives carry data only, no function-like strings).
`tests/test_visual_language_scene_contract.py` -> 9 passed, including a test that the TypeScript
registry and the Python mirror hold the same nine ids. `npx tsc --noEmit -p apps/renderer` clean.

## 11.7 The spacing swiss caption: what the 72 violations actually were, and the fix

The every-frame measurement flagged statement-0, statement-1 and statement-2 on frames 0 to 42, up to
33.3 px below their declared regions. Reading the measurement rather than the count shows the cause:
the caption's entrance translated the text down by 60% of its own height, so a three-line statement
sat below its region while it faded in (text rect top 1,097.87 against a region starting at 970, text
height 184.78, region bottom 1,249.33).

Pixel check on the delivered film, frames 4, 8 and 12, the 24 px strip just below the region boundary
(1,238 to 1,262): no pixel darker than 160 in any of the three frames (minimum 192, 228, 228). At
frame 20 the same strip carries 2,808 dark pixels, which is the next statement's hairline rule at
1,269.33, not caption text. So the delivered film does not show legible clipped text: it paints a
translucent caption outside the region it declares while that caption enters, and the measurement was
right to flag it even though the earlier two-frame sample did not.

The fix: `SwissMotion.tsx` reveals the caption with `clipPath: inset((1 - reveal) * 100% 0 0 0)`
instead of translating it, so the text never moves and never paints outside its region. Measured after
the fix, 16:32 EET: `/tmp/params/sp2-swiss.json` rendered to `/tmp/film-sp-fix` (182 frames, 32.3 s)
and measured on every frame -> 182/182 frames, 546 caption measurements, 0 violations.

The same translate-and-fade entrance is used by the other five languages. Each one is measured on
every frame as part of its section 5 repair, and any that paints outside its region gets the same
in-place reveal.

## 11.8 Section 5, blueprint: the drawing comes from the scene

Before: `Blueprint.tsx` drew a fixed machine section from a `SHAPES` constant and stated invented
dimensions about it - "720 mm", "340 mm", and a bore callout "D180" - for subjects that have no
physical size. Every content set produced the same drawing, which is the failure the brief names.

Now the component draws the scene it is given:
- nodes are ordered by walking the scene's own edges (starting from an end when the graph has one), so
  a chain reads in its own direction and a branch reads as a branch;
- each node is a plate with its label inside it, wrapping rather than spilling past the edge;
- each edge is a line between the two plates, dashed for `supports` and `measures`, solid for the
  causal relations, so the drawing distinguishes what the content actually asserts;
- a dimension bar appears only where a node carries a quantity, scaled against nodes that share its
  metric, labelled with the value and its unit. No millimetres are invented;
- the title block and the caption stay as they were.

Content fix found by inspection: the spacing set's gap label rendered its Latin range reordered inside
Arabic text ("-%40-20"). The label now isolates the range (U+2066/U+2069), and the renderer sets
`unicodeBidi: plaintext` on the label and callout text.

Evidence, 16:40 to 16:41 EET:
- GPS set: rendered to /tmp/film-bp-gps5 (182 frames, 30.9 s) and measured on every frame ->
  182/182, 85 caption measurements, 0 violations.
- Spacing set: rendered to /tmp/film-bp-sp4 (182 frames, 30.7 s) and measured on every frame ->
  182/182, 85 caption measurements, 0 violations.
- The two subjects no longer share artwork: frames at the same index differ byte for byte, and the
  drawings differ in node count, labels, callouts and edge structure.
- Frames inspected as pixels, not from code: /downloads/bp-gps4-150.png and /downloads/bp-sp4-150.png.

Still open in this section: pictogram-motion (hardcoded umbrella, bus and rain) and the other four
languages. The pictogram repair is next.

## 11.9 The vocabulary's drawing surface

`apps/renderer/src/vocabulary/Primitives.tsx` maps a vocabulary presentation (primitives in a 0..100
box) onto the frame: circles, rects, lines, paths and label slots become one SVG, with ink, accent,
stroke width and opacity passed in. A language draws an archetype by asking the vocabulary for its
presentation and handing the primitives here, so the same object in a pictogram, a schematic or a line
drawing comes from one definition.

Tests, 16:43 EET: `npx vitest run src/vocabulary/Primitives.test.ts` -> 2 passed (every archetype in
every style renders SVG shapes without throwing; a label slot appears only when a label is supplied).
The test is `.ts` with `createElement` because this renderer's vitest include pattern is
`src/**/*.test.ts` only.

This is the surface the pictogram repair draws on; the pictogram itself is next.

## 11.10 Section 5, pictogram: the fixed cast is gone

Before: `Pictogram.tsx` drew an umbrella, a bus, rain and a sign from hardcoded SVG, on beats that
had nothing to do with the scene. Whatever content set it was given, it drew those four objects, which
is the failure the brief names in so many words.

Now the component draws the scene: one pictogram per node, in the vocabulary's `pictogram`
presentation, placed on a grid derived from the node count, entering on its own beat, with its label
underneath in the content's language. Edges are drawn between the nodes, dashed where the relation is
`supports` or `measures` and solid where it is causal. A pictogram entering shows the strongest state
its archetype actually defines, because the vocabulary refuses a state an archetype does not have
(`plate` has `rest` and `highlighted`, not `active`) - that refusal caught a real error in the first
version of this change.

Evidence, 16:45 EET: GPS set rendered to /tmp/film-pg-gps (182 frames, 29.6 s) and measured on every
frame -> 182/182, 119 caption measurements, 0 violations. Frame inspected as pixels:
/downloads/pg-gps-150.png shows a unit, an instrument with hands, a plate, a bar and a receiver, all
labelled from the content, with no umbrella, bus, rain or sign anywhere in the frame.

Open in this unit: the spacing set has not yet been rendered and measured for pictogram, and the
drawing is still sparse - the pictogram shapes are the archetypes' simplest presentation and several
of them (unit, plate, receiver) read as plain rectangles at this size. That is presentation work, not
content work, and it belongs with the other four languages once the two subjects are both measured.

## 11.11 Bars only where a comparison is real

Inspection of the pictogram spacing film showed "1 hour: half the work" and "1 month: one fifth left"
drawn as two bars of identical height. Their quantities measure different things (work needed versus
retention), so each was scaled against its own metric and both came out at full height, which reads as
"these are equal" - a claim the sources do not make.

Two changes: the pictogram scales a bar by its quantity against nodes that share its metric, and the
spacing content no longer uses `bar` for those two nodes. They are labelled facts, so they are plates.
The bar archetype stays for magnitudes that can be compared.

Re-measured after the change, 16:50 EET, every frame:
- pictogram, spacing set (/tmp/film-pg-sp3): 182/182, 119 caption measurements, 0 violations.
- blueprint, spacing set (/tmp/film-bp-sp5): 182/182, 85 caption measurements, 0 violations.
- pictogram, GPS set (/tmp/film-pg-gps2): 182/182, 119, 0. blueprint, GPS set (/tmp/film-bp-gps5):
  182/182, 85, 0.

Contact sheets, three frames each, built with ffmpeg tile from those four films:
/downloads/sheet-bp-gps.png, /downloads/sheet-bp-sp5.png, /downloads/sheet-pg-gps2.png,
/downloads/sheet-pg-sp3.png.

## 11.12 - Round 40 pass on blueprint and pictogram (vocabulary presentation, drafting grammar, composition)

Scope: the four films of the two languages on the two content sets (GPS demo stem, spacing stem).
Nothing merged, nothing published, PR #39 untouched.

Vocabulary (`apps/renderer/src/vocabulary/objects.ts`): every archetype now carries a recognisable,
subject-neutral silhouette instead of a proportioned rectangle. unit = body with cap and feet;
instrument = dial with bezel ticks and a needle on a stem; signal = shaft with a head and two waves;
receiver = handset with a screen and two incoming waves; curve = axes with heads, ticks and a
decaying curve; interval = bracket with witness ticks and arrowheads; bar = bar on a ruled baseline
with scale ticks; link = two terminals joined by a headed line; plate = card with a folded corner and
a ruled label band. No archetype names a subject: an instrument is a dial, and the scene decides
which instrument.

Blueprint (`apps/renderer/src/languages/Blueprint.tsx`): chamfered technical plate paths instead of
plain rectangles; a line drawing of the plate's own object inside each plate, taken from the same
vocabulary the pictogram uses (`present(object, "line")`), so a plate is a detail view of a part
rather than an empty box; exactly one element cross-sectioned with a hatch (the node carrying the
largest declared quantity), at 0.3 opacity so the drawing stays legible; dimension lines with
arrowheads and witness lines; a leader tick from each plate edge to the label that names it;
relations routed orthogonally through the column gutters so no line crosses a plate, a label or a
dimension; plates grown to 290 and rows filling the sheet height.

Pictogram (`apps/renderer/src/languages/Pictogram.tsx`): glyph box 220 -> 250 and rows spread over
the drawing band (380 to 1150) instead of a 420 pitch anchored at 480, so the pictograms use the
frame.

Measured, this run, every frame, in the browser (command in the report):
`measure-visual-language-captions.mjs` on the four props files - blueprint GPS 182/182 frames,
85 caption measurements, 0 violations; blueprint spacing 182/182, 85, 0; pictogram GPS 182/182, 119,
0; pictogram spacing 182/182, 119, 0. Reports at /tmp/params/rep9-{gps,sp}-{blueprint,pictogram}.json.

Vocabulary tests: `npx vitest run src/vocabulary` - 7 passed, 17:04:47.

Known residual, reported to the parent rather than smoothed over: the sheet still has an empty band
across its lower left below the last row of plates (the title block occupies the lower right), and
the GPS pictogram keeps a clear band above the first row. Neither is a caption or legibility defect.

## 11.13 - quantity nodes draw as quantities, unit and plate redrawn, sheet filled

Content set (`configs/editorial/visual-language-spacing-v1.json`): the two share nodes (`hour`,
`month`) were typed as `plate` with two different metrics, so two different measured facts drew the
same shape. Both now carry one metric, "share of the original retained after the interval", and one
unit, "share of original", and they draw as `bar`. Their semantic roles, scopes and evidence are
unchanged. Consequence: the spacing scene was recompiled (`generate_visual_language_scene.py
--content ... --stem spacing-scene`), which changes its `scene_sha256`, and the spacing props were
rebuilt.

Vocabulary: `unit` is now a solid seen in three-quarter view (front face, top, side) instead of a
body with a cap and feet, which read as a bag or a lock. `plate` is now a flat slab with two
mounting holes and a ruled band instead of a card with a folded corner, which read as a document.

Blueprint: a `bar` node scales to its own value against the nodes that share its metric, in the
drawing as well as in the dimension callout, so 0.5 and 0.2 are different drawings. Rows fill the
sheet height (plate height 370), and the title block sits inside the last column's cell, so it no
longer lands on a plate or a label.

Measured this run, every frame:
- blueprint GPS and spacing (17:19): 182/182 frames each, 85 caption measurements each, 0 violations.
- whiteboard GPS (17:16): 182/182, 76, 0. iso-infographic GPS: 182/182, 111, 0.
- dark-keynote GPS (17:17): 182/182, 103, 0. swiss-motion GPS: 182/182, 546, 0.
Reports at /tmp/params/rep10-*.json.

Open, reported to the parent: the whiteboard language draws its nodes as empty hand-drawn cards with
no object drawing inside them, and iso-infographic tiles carry a step number and a colour but no
object drawing, so neither explains its subject without the labels. Both are the next pass. The
spacing-stem films for these four languages have not been rendered yet.

## 11.14 - whiteboard and iso-infographic carry their objects

Whiteboard (`apps/renderer/src/languages/Whiteboard.tsx`): each card now draws the line presentation of
its own node's object, revealed primitive by primitive on the card's own beat, in the marker weight of
the board; the label moved to the lower part of the card so the drawing has the upper part. A `bar`
node scales to its value against the nodes that share its metric, so the two shares in the spacing set
are different drawings. The card outlines keep their hand-drawn wobble.

iso-infographic (`apps/renderer/src/languages/Isometric.tsx`): each block carries its object on the
visible top face, mapped into the same 30 degree plane with a matrix transform, and the step number is
demoted to a small caption under the label. The leader line now leaves from the back edge of the top
face so it does not cross the drawing.

Stale props found and fixed: the four films rendered earlier in this round used props files built
before the typed scene, so they carried no `object`, `kind` or `quantity` for any node. Rebuilt from
the generated scenes; the language ids are `iso-infographic`, `dark-keynote`, `swiss-motion`,
`pictogram-motion`, `whiteboard` and `blueprint`, and passing `isometric` or `pictogram` makes the
composition throw "visual language not implemented".

Measured this run, every frame: pictogram GPS and spacing (17:32) 182/182, 119 captions, 0 violations
each; whiteboard GPS (17:35 and again 17:43 after the bar scaling) 182/182, 76, 0; iso-infographic GPS
(17:39) 182/182, 111, 0; iso-infographic spacing (17:39) 182/182, 111, 0. Reports at
/tmp/params/rep11-*.json and rep12-gps-whiteboard.json.

Pending, next run: whiteboard spacing, dark-keynote GPS and spacing, swiss-motion GPS and spacing,
blueprint GPS and spacing were re-rendered after their last measurement, so each needs a fresh
every-frame measurement before any of them is called clean.

## 11.15 - open work handed to the next run (nothing changed by this entry)

Three items from the parent at 17:46, none started:

1. A share and a count must not draw the same glyph. In the spacing stem `hour` (0.5), `month` (0.2)
   and `meta` ("839 قياسا", 47.3 percent recall) all draw the `bar` archetype. A share needs a bar
   against a visible baseline with its scale so 0.5 and 0.2 are different heights, legible at 1080;
   a count needs a different presentation from a share because it is a different metric. Whiteboard
   and iso-infographic must follow blueprint's mechanism, not a new one. The iso top-face marks are
   also too small to carry meaning and need to grow.

2. After that, the full measurement: six languages on both stems, every frame, reported as a table.

3. Make the render refuse props whose scene digest does not match the authorized scene. The renderer
   already refuses props whose hash differs from an authorization's `props_sha256` and a frame count
   that differs from `expected_frames`, but only when an authorization file is passed; the four stale
   props files in 11.14 were rendered without one. The guard belongs on the scene digest the props
   carry against the digest of the generated scene the props were built from, checked on every
   render, not on a rebuild being remembered.

## 11.16 - a share is not a count, and props must be the scene the repo generated

Vocabulary (`apps/renderer/src/vocabulary/objects.ts`): a new `tally` archetype - four marks and a
strike across them on a ruled baseline - so a count of discrete things and a share of one are never
the same drawing. `present()` takes an optional `fraction` and a `bar` draws its column to that
fraction about its own baseline, keeping the baseline and the scale ticks where they are. Every
language passes the fraction instead of squashing the whole glyph with a CSS transform, which had
shrunk the baseline along with the bar.

Content: the spacing set's `meta` node ("839 قياسا", 47.3 percent recall) was typed `bar`, the same
archetype as the two shares. It is now `tally`; the schema's allowed object set carries `tally`; the
spacing scene was recompiled, so its digest changed again.

iso-infographic: the scale went 88 to 112 px per world unit and the top-face glyph to 0.92 of the
face, because the marks were too small to carry meaning at 1080.

Render guard (`apps/renderer/scripts/render-visual-language-video.mjs`): every render now requires
props that carry `scene_sha256`, and that digest and the props' own scene must match a generated scene
in the repo. The digest is computed by the Python generator, so the guard compares the props' scene
with the generated artifact instead of recomputing a hash in JavaScript (a JS rehash disagreed on
float formatting: 1.0 serialises as "1.0" in Python and "1" in JavaScript). `build_visual_language_props.py`
writes the digest into the props. Covered by `tests/test_visual_language_render_guard.py`: props with
no digest, props whose scene differs, and props whose digest differs are all refused. 3 passed, 18:09.

Measured this run, every frame, all six languages on both stems (reports at /tmp/params/rep14-*.json):
- blueprint: GPS 182/182, 85 captions, 0 violations | spacing 182/182, 85, 0 (17:59)
- pictogram-motion: GPS 182/182, 119, 0 | spacing 182/182, 119, 0 (17:59)
- dark-keynote: GPS 182/182, 103, 0 | spacing 182/182, 103, 0 (18:00)
- swiss-motion: GPS 182/182, 546, 0 | spacing 182/182, 546, 0 (18:00)
- iso-infographic: GPS 182/182, 111, 0 | spacing 182/182, 111, 0 (18:02)
- whiteboard: GPS 182/182, 76, 0 (18:03) | spacing 182/182, 76, 0 (18:04)
Those twelve films were rendered from the props built at 17:48 (gps14-*/sp14-*), which predate the
digest field; the scenes are identical to the ones the guard now checks.

## 11.17 - section 6 rights check on the pinned upstream

Lemo-Opuscar at 439b98af08b04400f8fd8a8dd19cd773c0c96532, pulled as a codeload tarball (120 MB) so
the revision is fixed by the archive path. LICENSE plus REUSE.toml read; nothing adopted or copied.

Code is MIT. Across the 49 rules: MIT, ISC, CC-BY-4.0/3.0/2.0, CC0-1.0, OFL-1.1 (fonts), and two
bespoke refs (LicenseRef-PublicDomain, LicenseRef-ThirdPartyMarks). Two areas are not simply reusable:
- CC-BY-NC-4.0 on documentation and demo prompts ("**.md", "styles/*/demo/prompts/**"), including
  styles/memphis-diorama/**.md (2026 EianLu) and styles/crayon-world/**.md (2026 2nd1st). Not copied.
- ODbL-1.0 on styles/map-explainer/demo/index.html ("MIT AND ODbL-1.0", OpenStreetMap contributors).
  Share-alike attaches to the database; not copied.

Still open: whether their drawing engines and geometric utilities beat ours, with file-level
provenance for anything adopted, and the licence of Opus Motion Library at
7bde15aa904671fb0a1a06c2d88e7012dbab2069.

## 11.18 - iso framing fits the chain inside the frame

The fit used a fixed scale and only shifted the group when the projected extent was narrower than the
band, so at 112 px per world unit the fifth block and its glyph ran past the right edge. The scale is
now reduced when the chain is wider than the 72 px margin allows, and every projection in the file
(blocks, spine, dot lattice, leaders, top-face glyphs) uses the fitted scale rather than the requested
one. Checked on pixels: on the spacing frame the outer 60 px bands carry ink 0.0000 left, 0.0001 right,
0.0000 top and bottom, so nothing touches the frame edge.

Measured after the change, every frame (18:14): iso-infographic GPS 182/182, 111 captions, 0
violations; spacing 182/182, 111, 0.

Still open from the parent's 18:11 message: the iso label column (labels stack and their leaders
converge on the right three stations) and caption completeness on the spacing stem in both whiteboard
and iso (every node accounted for, with both attributions - Ebbinghaus for the curve and the two
shares, Cepeda 2006 for the 839 and the 20-40% gap).

## 11.19 - iso station numbers are an index, not a smudge

The number sat at labelY + 34 in t.quiet with the leader starting through it, and it used the
painter-sort index, so digits were bisected and did not run in spine order. Each block now carries its
number on its own left face, white on the coloured face, in the order of the chain (01..05), clear of
the leader. Verified on the spacing frame at 18:16: 01 to 05 in order, each legible on its face.

Still open: the chain fills only the middle quarter of the frame and must grow into the band between
title and caption (steeper spine or shorter step rather than a smaller chain), the right label column,
and the spacing caption completeness in whiteboard and iso.

## 11.20 - iso chain fills the frame's height band

The chain ran as a single row, so the fit shrank it to fit the width and it occupied the middle quarter
of a 1080x1920 frame. The spine now steps in y as well as x (STEP_X 2.0, STEP_Y 1.15), so the chain
descends as it advances and its bounding box uses the band between the title and the caption, with the
scale still giving way to the 72 px side margin. Verified on the spacing frame at 18:19: blocks run from
just under the title to just above the caption, station numbers legible on the faces, nothing clipped.

Still open: the label column (labels stack at the top and their leaders converge) and the spacing
caption completeness in whiteboard and iso.

## 11.21 - the caption gate now measures the drawn scene, and iso's leaders stay off the artwork

The gate measured each caption only against the region its layout declared in the props. Blocks,
leaders, glyphs and node labels were not in the obstacle set, so a caption a few pixels from a block
face passed as clean - and the twelve-film table I reported at 18:00 said only "inside its declared
region", which is less than the brief asks for.

Now: every language marks its drawn scene with `data-obstacle` (block faces, leaders, glyphs, node
labels, cards, the swiss headline), the harness collects their rects per frame, and a caption that
intersects one is a violation of kind "obstacle" with the offending rect. The report carries
`obstacles_measured` and `min_obstacle_clearance` per film. A film that reports no captions at all is
now a violation of kind "no_captions": while wiring this up, a TypeScript error made the blueprint
composition throw, and the gate reported 182 frames, 0 captions, 0 violations, clean - an empty
measurement reading as a pass.

iso layout: the drawing is now fitted to a box (72 px side margins, 240 above, 1416 below where the
caption begins) on both axes and centred in it, so it no longer runs into the caption; each label sits
beside its own block - to the right when there is room, to the left when there is not - with a short
leader of the same length, so no leader crosses a block and no two cross.

Measured with the obstacle gate, every frame, all twelve (reports at /tmp/params/rep18-*.json and
rep19-*.json):
- blueprint: GPS 182/182, 85 captions, 16 obstacles, min clearance 110.2 px, 0 violations | spacing
  182/182, 85, 15, 110.2, 0
- pictogram-motion: GPS 182/182, 119, 10, 161, 0 | spacing 182/182, 119, 10, 161, 0
- whiteboard: GPS 182/182, 76, 15, 26, 0 | spacing 182/182, 76, 15, 26, 0
- iso-infographic: GPS 182/182, 111, 35, 261.6, 0 | spacing 182/182, 111, 35, 208.8, 0
- dark-keynote: GPS 182/182, 103, 5, 338.9, 0 | spacing 182/182, 103, 5, 288.9, 0
- swiss-motion: GPS 182/182, 546, 1, 37, 0 | spacing 182/182, 546, 1, 37, 0

The two thin margins are whiteboard at 26 px and swiss-motion at 37 px; swiss marks only its headline,
so its obstacle set is one element and its number says little.

Still open: the spacing caption completeness in whiteboard and iso (every node accounted for, both
attributions).
