# Creative Motion Engine V2 execution ledger

Branch: `round-37-creative-motion-engine`

Base commit: `7aed40ed1a847fe42046d2b3584d8d2a8aa8b70a`

## Evidence ledger

| Gate | Status | Evidence |
| --- | --- | --- |
| Repository and branch baseline | done | branch created from the recorded Round 36 head |
| Existing operator/catalog doctors | done | `operator roles/tools/extensions/verify`, `editorial knowledge verify`, and `editorial motion verify` passed |
| MotionForge revision review | done | upstream `5825a21d4abb99cb80aaa6344a50af2f61074e33`; issue 19 and upstream audit record packaging/runtime risks |
| Existing recipe-to-render dispatch audit | done | catalog routes are generated into the static TypeScript registry; Advanced Hero and the render entrypoint validate the selected component/version/fingerprint |
| Typed executable recipe binding | done | `MotionGraphicEvent`/`DirectionMotionGraphic` carry closed parameters, recipe identity, source evidence, and optional staged asset binding |
| Initial Remotion vertical slice | done | local Remotion components implement whole-word kinetic typography, video/image expansion reveal, and geometric mask reveal |
| Knowledge/provenance updates | done | `docs/third_party/motionforge.lock.json`, ADR 0115, and the Codex/operator guidance record the exact upstream revision, license, adaptation, and restrictions |
| Rendered end-to-end proof | done for fixture | `tests/test_advanced_hero_chrome.py` renders the three new templates through Advanced Hero and verifies the encoded MP4 path; fixture is synthetic and not a campaign approval |
| Full validation | exact-head local pass | `./scripts/validate.sh` completed: Python `1004 passed, 2 skipped, 27 deselected` (542.64 s), real browser/Remotion `27 passed, 1006 deselected` (1055.65 s), renderer Vitest `65 passed in 12 files`, schema check `321 files`, and doctor `10 pass, 0 warn, 0 fail`. GitHub CI and human playback remain separate release evidence. |

## Rules for updates

Each status change must name an exact file, test, or artifact. A component is
not marked implemented because it compiles: its dispatch, parameter sensitivity,
interval boundaries, deterministic frames, protected geometry, and failure path
must be evidenced. Human review and release approval remain outstanding until a
human reviews the exact final artifact.

## Independent-review correction pass

This pass starts from reviewed head
`15c71727144217f4c1a1098b42e916ce46925238`. PR #39 remains a draft stacked on
PR #38 and still targets `main`; this work does not retarget or merge it.

| Finding | Status | Evidence / boundary |
| --- | --- | --- |
| Recipe compatibility | implemented | Direction validation enforces purpose, style/profile, language/RTL, exact version/digest, component, required inputs, and duration. `tests/test_creative_motion_engine.py` rejects a purpose mismatch; browser fixtures use valid purposes for image/mask. |
| Component parameter contracts | implemented | `MotionGraphicParameters.validate_for_template()` uses a template discriminant; unsupported values fail. Kinetic accent color, scale entry, mask origins, and normalized defaults are renderer-bound. |
| Timing envelopes | implemented | Word count ignores whitespace; kinetic and image/mask reveal envelopes are checked against canonical 30/1 half-open intervals. Too-short regression cases are in `tests/test_creative_motion_engine.py`. |
| Trajectory geometry | implemented for the admitted portrait envelope | Start/end image rectangles and conservative transformed bounds are checked before rendering; the digest includes timing, params, asset timing, language, safe region, and component identity. Face-specific dynamic evidence remains owned by the existing treatment geometry gate. |
| Arabic/multilingual path | implemented for the initial typography slice | `tests/test_advanced_hero_chrome.py[arabic-kinetic]` renders Arabic through the real browser path. Character splitting is not used. Human visual inspection remains separate. |
| Asset binding | implemented for the initial slice | Graphic assets are staged as visual `AssetBinding`s; known audio suffixes are rejected for graphics. Video source-in, duration, and loop fields are carried into renderer input and identity. |
| Fallback execution | explicitly deferred / fail-closed | `MotionCatalog.resolve()` rejects unavailable primaries instead of treating a registry fallback component ID as authorization. A compatible fallback recipe and pre-authorization resolver are required before promotion. |
| Decoded visibility | implemented for the initial effects | Browser fixtures render kinetic, image, mask, and Arabic kinetic outputs and sample the isolated bound region before/during/after the event. The test also proves an unauthorized parameter mutation is rejected by the render authorization gate. |
| Determinism/recovery | implemented with limited verification | `test_chrome_advanced_render_shows_reviewed_broll_and_caption` compares decoded RGB frames between independent renders and reads selected frames in sequential, reverse, and seeded-shuffled orders; `test_checkpoint_resume_preserves_creative_motion_event_and_global_ranges` proves the creative event survives a crash and resumes at global ranges. The evidence is encoded-output/frame-order evidence, not a claim that Remotion worker scheduling itself is shuffled. |
| Gallery/showcase | implemented for synthetic fixture | Nine encoded 1080x1920 videos, stills, contact sheets, copied render inputs, logs, and hashes are under `var/work/creative-motion-gallery/2026-12-06/`; the proof is explicitly synthetic and human review remains pending. |
| Performance | measured locally | `docs/operations/creative-motion-engine-v2-initial-slice-proof-2026-12-06.md` records bundle/render time, peak worker RSS, and output size for all nine treatments. These are environment-specific observations, not universal guarantees. |

## Final initial-slice correction round

The final bounded correction work is recorded in
`docs/operations/creative-motion-engine-v2-initial-slice-proof-2026-12-06.md`.
The remaining release boundaries are intentional: generic fallback execution,
GPU/shader effects, a real authorized campaign comparison, exact-head CI, and
human final playback approval are not silently promoted to complete.

No correction-pass row is promoted to complete solely from a plan document.

## Round 38 creative expansion

Base reviewed head: `483bd1583314bea69cf76d32e4259b1fc0b1fc60`.

| Gate | Status | Evidence / boundary |
| --- | --- | --- |
| Event-local asset playback | implemented | `GraphicAssetPlayback` now reads `useCurrentFrame()` inside the event-local `Sequence`; `OffthreadVideo` receives source-in and bounded loop frames. Browser fixtures exercise nonzero event starts and decoded output. |
| Faceless protected-region collision | implemented | `treatment.py` evaluates source text, captions, active subject, logo and CTA regions before the no-face return. `test_motion_trajectory_collision_blocks_faceless_source_text` covers the regression. |
| Renderer-level frame-order diagnostic | implemented | `apps/renderer/scripts/render-creative-determinism.mjs` validates the authorized batch, then renders the isolated `CreativeMotionDiagnostic` Remotion composition in sequential, reverse, rotated and repeated orders. The diagnostic cannot produce a delivery artifact. |
| Dimensional typography | implemented and browser-verified | `text_stack_3d` / `motion-text-stack-3d-v1` are typed, cataloged, statically dispatched and rendered in the browser fixture. Whole-run text preserves complex-script shaping; depth and perspective are bounded. |
| Spatial asset choreography | implemented with a bounded limitation | `sticky_grid` / `motion-sticky-grid-v1` use deterministic two-to-four-card movement inside one declared box with existing rights-bound asset staging. The current component intentionally repeats one bound asset; a typed multi-asset list is deferred. The fixture verifies an actual encoded output. |
| Semantic graphics | supported by existing typed primitives | Existing `DiagramEvent` remains the source-grounded comparison/process/callout path; Round 38 guidance documents when to select it instead of inventing a decorative graphic. |
| Owner review package | implemented | ZIP: `var/work/creative-motion-gallery/round38-creative-gallery-review.zip`; SHA-256 `0c28df1d6650163ba313c85bf4c6c79e40c5d0ba3939883519fc72d7678d1b5c`. It contains the original nine gallery videos plus Round 38 text-stack/sticky-grid outputs, stills, manifests, HTML guide, and performance report. |
| Real-source A/B/C campaign comparison | blocked externally | No newly revalidated owned 20–35 second source with release-ready rights evidence was available in this local execution context. Synthetic and controlled fixtures are labeled as such; no campaign approval is claimed. |
| Human visual/listening approval | pending by design | Technical verification and operator inspection are recorded separately. A human must review the exact ZIP/video artifacts before release. |

Round 38 focused tests passed for the new browser fixtures, component
contracts, faceless collision path, schema check, motion catalog integrity, and
renderer typecheck. The complete repository validation result for the final
worktree is recorded only after the final `./scripts/validate.sh` run; no
earlier revision's result is reused as exact-head evidence.

### Exact-head local validation

`./scripts/validate.sh` passed on the final Round 38 worktree: Python `1006
passed, 2 skipped, 29 deselected` in 465.35 seconds; browser/Remotion `29
passed, 1008 deselected` in 951.57 seconds; schema check passed for 321 files;
renderer ESLint, TypeScript, and Vitest passed (`65 tests in 12 files`); doctor
reported `10 pass, 0 warn, 0 fail`. GitHub CI, human review, and the real-source
campaign comparison remain separate evidence gates.
