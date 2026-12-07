# Round 38 V3.0 tranche 1 ledger

Baseline: `round-38-v3.0-lemo-opuscar`, stacked on the reviewed round-37 head
`1289ae3d8cd21547647e9f74e65b4b0fd5c7e570`. PR #39 is untouched. Nothing is pushed or merged.

## Environment facts (this checkout)

- Python 3.11.18 through `uv sync --python 3.11`; the system interpreter is 3.10.
- `pnpm install --frozen-lockfile` fails on pnpm 12 with `ERR_PNPM_IGNORED_BUILDS`
  (esbuild). pnpm 12 no longer reads the `pnpm.onlyBuiltDependencies` field in
  `apps/renderer/package.json`. Local workaround: `--dangerously-allow-all-builds`.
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

- 2.D dimensional typography bounds evidence.
- Section 3 StickyGrid multi-asset card list, and section 4 the semantic diagram path.

## Validation run in this tranche (actual commands)

- `uv run pytest -q tests/test_creative_motion_engine.py` -> 17 passed.
- `uv run pytest -q tests/test_advanced_hero.py tests/test_direction.py tests/test_treatment.py tests/test_treatment_assets.py tests/test_treatment_observations.py tests/test_treatment_revisions.py` -> 110 passed.
- `pnpm vitest run` -> 74 passed, 14 files (65 before this tranche).
- `pnpm typecheck` -> clean. `uv run ruff check .` -> clean. `uv run ruff format --check .` -> clean.
- `uv run mypy` -> clean, 306 files. `uv run clipforge schema check` -> schemas match.
- No full-suite or browser run has been claimed; none was completed.
