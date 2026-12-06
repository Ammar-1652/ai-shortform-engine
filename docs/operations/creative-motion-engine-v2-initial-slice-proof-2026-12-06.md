# Creative Motion Engine V2 initial-slice proof

Date: 2026-12-06  
Branch: `round-37-creative-motion-engine`  
Source of truth: the current working tree and the exact test logs under
`var/work/creative-motion-gallery/2026-12-06/`.

This record closes the bounded correction round for the three admitted
MotionForge-informed Remotion treatments. The gallery uses owned synthetic
fixtures. It is a renderer and contract proof, not campaign approval and not
human visual approval.

## Implemented corrections

- Video reveals now use a Remotion `Sequence` for the motion-event-local frame
  clock. `asset_source_in_us`, probed media duration, verified media type, and
  loop policy are carried through the typed asset binding and render identity.
- The rounded rectangle mask expands from the actual configured origin. Circle,
  ellipse, and rounded-rectangle off-centre fixtures reach their final state.
- Bound creative events materialize effective component defaults before timing
  and geometry validation. Kinetic timing includes entrance, whitespace-safe
  word stagger, readable hold, and exit frames on the canonical half-open 30/1
  grid.
- Treatment evidence uses a conservative trajectory envelope and includes the
  normalized parameters, interval, safe region, language, component identity,
  and asset timing in its dependency digest. A trajectory intersecting a
  measured face, caption, source-text, logo, or CTA region is blocked.
- Arabic is stored as the canonical `ar` alignment locale and forwarded into
  decorative typography. Word/line rendering avoids character splitting.
- Audio media cannot be bound as a visual graphic, and video graphics require
  an actual probed duration before authorization.
- Registry fallback identifiers remain metadata only. An unavailable primary
  fails closed before authorization; no effect changes during an authorized
  checkpointed render.

## Gallery

The gallery contains nine encoded 1080x1920 fixture videos, three treatments per
initial component, representative stills, contact sheets, copied render inputs,
and renderer logs:

`var/work/creative-motion-gallery/2026-12-06/gallery_manifest.json`

The manifest records each exact MP4 SHA-256, effective parameters, interval,
asset source-in, media type, loop setting, and technical/human review status.

| Component | Treatments | Direction record |
| --- | --- | --- |
| Kinetic typography | restrained whole-word reveal; expressive velocity/scale emphasis; Arabic whole-run-safe typography | 0.0–0.4 s source lead; 0.4–1.2 s phrase treatment; 1.2 s onward quiet source/caption hold. The expressive variant changes attention only on the source phrase and does not replace speech captions. |
| Image expansion | supporting cover; product/interface contain; synchronized looping video reveal | The visual enters after the phrase begins, starts at the bound 300 ms source-in, holds while the phrase is explained, then exits inside the event envelope. The product variant preserves the whole interface with `contain`; the video variant explicitly opts into looping. |
| Geometric mask | circle; ellipse; off-centre rounded rectangle | The mask is used as a meaning-preserving reveal of the bound visual. The off-centre case proves the final mask reaches the full intended rectangle rather than clipping at a fixed 50% radius. |

The source is synthetic: a green speaker frame, a red/blue time-coded visual
asset, deterministic captions, and a cleared test SFX. No campaign source or
external reference footage is represented as approved production material.

## Verification evidence

The browser fixture verifies each selected effect is absent before its event,
visible during its event, reaches a meaningful intermediate/final state, and
is absent after the half-open event interval. Image and mask fixtures sample the
blue marker after the 300 ms source-in. The Arabic fixture checks the actual
browser-rendered output and stores `language: "ar"` in `render-input.json`.

The kinetic browser path also creates a separately validated parameter variant,
rejects the stale unauthorized batch, rerenders the authorized plan, compares
decoded RGB frames between independent renders, and reads the same selected
frames in sequential, reverse, and seeded-shuffled orders. The MP4 container
hash is deliberately not used as a pixel-determinism claim because independent
encodes may contain different container timestamps.

The treatment unit test
`test_motion_trajectory_collision_blocks_graphic_over_face` proves that a
graphic can be inside the broad portrait region yet still be blocked when its
trajectory intersects a measured face.

## Measured local performance

Environment: local CPython 3.11, Node/Remotion 4.0.532, headless Chromium,
1080x1920 at 30/1, one candidate, normal Advanced Hero authorization. Values
are renderer-log observations, not universal guarantees.

| Treatment | Bundle seconds | Render seconds | Peak worker RSS | MP4 bytes |
| --- | ---: | ---: | ---: | ---: |
| kinetic restrained | 4.539 | 9.382 | 686.5 MiB | 241,555 |
| kinetic expressive | 6.761 | 13.134 | 713.0 MiB | 277,691 |
| kinetic Arabic | 7.116 | 12.629 | 694.8 MiB | 230,381 |
| image supporting cover | 6.901 | 13.242 | 825.4 MiB | 223,283 |
| image product contain | 7.208 | 13.439 | 725.0 MiB | 224,501 |
| image looping video | 6.690 | 13.225 | 855.1 MiB | 223,299 |
| mask circle | 6.814 | 12.850 | 867.4 MiB | 217,508 |
| mask ellipse | 7.052 | 13.103 | 759.7 MiB | 218,276 |
| mask rounded off-centre | 6.684 | 12.816 | 822.2 MiB | 217,496 |

The browser timeout investigation remains active in
`creative-motion-engine-v2-browser-timeout-investigation.md`; this exact-head
run completed successfully, while the investigation remains useful for future
resource-sensitive runs. No GPU dependency was added.

## Exact-head validation

After the final source and generated-schema changes, `./scripts/validate.sh`
completed successfully on this working tree:

- Python: **1004 passed, 2 skipped, 27 deselected** in 542.64 seconds. The
  skips were the unavailable VoiceStudio live smoke and the unconfigured
  Whop live smoke.
- Real browser/Remotion: **27 passed, 1006 deselected** in 1055.65 seconds.
- Renderer: ESLint passed, TypeScript strict typecheck passed, and Vitest
  passed **65 tests in 12 files**.
- Schema check passed for **321 generated files**.
- Doctor passed **10 checks, 0 warnings, 0 failures**; SQLite schema remained
  version 7.

This is local exact-head evidence. It does not imply that GitHub CI, human
playback approval, or campaign release approval has happened.

## Status boundaries

- **Implemented and verified:** typed recipe compatibility, effective
  parameters, timing envelopes, source-in media semantics, trajectory digest,
  protected-region collision, mask final coverage, Arabic propagation,
  decoded visibility, independent encoded-output frame comparison, and the
  nine-item fixture gallery.
- **Implemented with limited verification:** reverse/shuffled checks compare
  independently decoded selected frames from the encoded output; a future
  renderer-level frame-order harness should exercise Remotion's frame worker
  directly.
- **Deferred and fail-closed:** generic fallback execution and GPU/shader
  effects.
- **Not claimed:** human final playback approval, campaign production quality,
  exact-head GitHub CI, or a real-source baseline-versus-expanded campaign
  comparison. A suitable authorized campaign source was not used in this
  fixture round.
