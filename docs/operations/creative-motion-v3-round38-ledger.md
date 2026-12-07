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

## Not started

- 2.A genuine out-of-order frame determinism. The current script is confirmed weak:
  `renderFrames({frames: order})` is sorted by `validateSelectedFrames`, so request order
  is not honoured. The replacement needs a persistent page driven by
  `window.remotion_setFrame` (the globals exist in the bundle), a dependency-free PNG
  decoder for pixel comparison with tolerance, orders for sequential/reverse/seeded
  shuffle/repeated, frames chosen from the real event interval, a visual-presence check,
  and an independent-browser comparison.
- 2.D dimensional typography bounds evidence.
- Section 3 StickyGrid multi-asset card list, and section 4 the semantic diagram path.

## Validation run in this tranche (actual commands)

- `uv run pytest -q tests/test_creative_motion_engine.py` -> 17 passed.
- `uv run pytest -q tests/test_advanced_hero.py tests/test_direction.py tests/test_treatment.py tests/test_treatment_assets.py tests/test_treatment_observations.py tests/test_treatment_revisions.py` -> 110 passed.
- `pnpm vitest run` -> 70 passed, 13 files (65 before this tranche).
- `pnpm typecheck` -> clean. `uv run ruff check .` -> clean. `uv run ruff format --check .` -> clean.
- `uv run mypy` -> clean, 306 files. `uv run clipforge schema check` -> schemas match.
- No full-suite or browser run has been claimed; none was completed.
