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
| Full validation | locally green by partition; one combined-run timeout is flaky | `994 passed, 2 skipped` non-browser; all 21 browser tests pass when run directly and the failed legacy/rough-preview timeout cases each pass on isolated rerun; `scripts/validate.sh` reached the same browser deadline once under the repeated full suite |

## Rules for updates

Each status change must name an exact file, test, or artifact. A component is
not marked implemented because it compiles: its dispatch, parameter sensitivity,
interval boundaries, deterministic frames, protected geometry, and failure path
must be evidenced. Human review and release approval remain outstanding until a
human reviews the exact final artifact.
