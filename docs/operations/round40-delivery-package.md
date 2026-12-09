# Round 40 delivery package: twelve authorized films, two content sets

Branch `round-38-v3-lemo-handoff`, PR #40 draft, PR #39 untouched, nothing merged, nothing published.
Head at delivery: `af537d1d779299fc487e08717b8bf841a1bf5da9` (source code unchanged by this package; this
document and two verification scripts are the only additions).

## What is in the package

Twelve films: the six visual languages on two content sets (the GPS explainer, and the spacing/retrieval
content). Every film went through the authorized production route in `scripts/production_render_visual_language.py`:
plan, pre-render authorization, render with the authorization in hand, verify the encoded file against it,
write the output receipt. Nothing in this package was rendered outside that route.

The third content set exists as props and measurements (heatpump, `visual-language-heatpump-v1`) but has no
directions, so it is **unpaired and not rendered**. Building those directions is the next step, after this
package, not part of it.

## The matrix at the delivery head

Command: `PASS_FILM_TIMEOUT=105 ./scripts/measure_visual_language_pass.sh /tmp/probe/pass-v5`
Run in one-film calls between 10:25 and 10:57 EET on 9 December 2026; the summary line was printed at
08:57:14 UTC. Result: **18 of 18 films measured, 18 clean, 0 violations in every check column.**

| language | scene | frames | captions | violations | clean |
|---|---|---|---|---|---|
| swiss-motion | spacing | 966 | 1932 | 0 | yes |
| swiss-motion | heatpump | 801 | 1602 | 0 | yes |
| swiss-motion | demo-gps | 569 | 1138 | 0 | yes |
| iso-infographic | spacing | 947 | 844 | 0 | yes |
| iso-infographic | heatpump | 793 | 698 | 0 | yes |
| iso-infographic | demo-gps | 550 | 447 | 0 | yes |
| dark-keynote | spacing | 966 | 838 | 0 | yes |
| dark-keynote | heatpump | 801 | 692 | 0 | yes |
| dark-keynote | demo-gps | 569 | 441 | 0 | yes |
| blueprint | spacing | 979 | 850 | 0 | yes |
| blueprint | heatpump | 833 | 704 | 0 | yes |
| blueprint | demo-gps | 582 | 453 | 0 | yes |
| pictogram-motion | spacing | 931 | 826 | 0 | yes |
| pictogram-motion | heatpump | 785 | 680 | 0 | yes |
| pictogram-motion | demo-gps | 534 | 429 | 0 | yes |
| whiteboard | spacing | 979 | 841 | 0 | yes |
| whiteboard | heatpump | 814 | 695 | 0 | yes |
| whiteboard | demo-gps | 582 | 444 | 0 | yes |

### Which process measured which film

The pass script runs one film per invocation under a per-film cap (`PASS_FILM_TIMEOUT`, 105 s here, 116 s
tried and still short). On this box the whiteboard films now take longer than that cap in a single call
(they fit it in the earlier v4 run), so two of them were measured by a detached run of the **same**
`apps/renderer/scripts/measure-visual-language-captions.mjs` command, with the same props file and the same
report path the script itself uses:

- fifteen films measured by invocations of `measure_visual_language_pass.sh`;
- `whiteboard-spacing` and `whiteboard-heatpump` measured by detached invocations of the same measurement
  command (08:51-08:55 UTC), writing `/tmp/probe/pass-v5/films/t18-whiteboard-spacing.json` and
  `t18-whiteboard-heatpump.json`;
- `whiteboard-demo-gps` measured by the pass script itself in its final run.

The script's summary reads those report files, so it prints all eighteen rows and the line "18 of 18 films
measured". The reports are the same kind of artifact either way; what differs is which process wrote them,
and that is why it is stated here rather than left to the manifest to imply.

## The twelve receipts

Built by `scripts/build_package_manifest.py` from each run directory's own `output-receipt.json`,
`render-authorization.json` and `render-plan.json`, plus the matrix report that served as that film's
preflight. Machine-readable copy: `manifest.json` next to the run directories at `/tmp/probe/package/`.
Every row below has `authorized_before_render = true` and `output_matches_disk = true`; the script computes
both, it does not read them from the receipt.

| set | language | frames | authorized (UTC) | rendered (UTC) | auth first | output sha256 | on disk matches | authorization |
|---|---|---|---|---|---|---|---|---|
| gps | swiss-motion | 569 | 2026-12-09T08:57:30.392207Z | 2026-12-09T08:58:33.619000Z | True | `7d8aa152efe5075332e13080981f744b4cb703a81acd3acd6f4290bab5fbf776` | True | `6c4d11ff` |
| gps | whiteboard | 582 | 2026-12-09T08:58:35.223765Z | 2026-12-09T08:59:52.659000Z | True | `0a2b876815c0839c6d5881d5e85dbcdd8164c1ce10d8eb82781ed150974dc051` | True | `22da096a` |
| gps | iso-infographic | 550 | 2026-12-09T08:59:54.290042Z | 2026-12-09T09:00:55.380000Z | True | `ebd750641b0b8fa696e4efb763d6bba988cf3950fed84814e291782c22f449a2` | True | `61d225f4` |
| gps | dark-keynote | 569 | 2026-12-09T09:00:57.045038Z | 2026-12-09T09:02:09.110000Z | True | `0fdea0c822457d7d37ee0446af00e2cf65b32d76e5c37f53536f75d74e6b8a63` | True | `1458f152` |
| gps | blueprint | 582 | 2026-12-09T09:02:10.762479Z | 2026-12-09T09:03:17.981000Z | True | `9119749b13a3b203e881f18b15c5740e422963c64e6a8b55bc9d6e39316a4b7a` | True | `0ec71730` |
| gps | pictogram-motion | 534 | 2026-12-09T09:03:19.573170Z | 2026-12-09T09:04:18.373000Z | True | `beca7a9e86f990b4069f7e31763f6c55120a3f9359f03588c50d60e92a0f7ed3` | True | `45dc1234` |
| spacing | swiss-motion | 966 | 2026-12-09T09:04:19.903384Z | 2026-12-09T09:05:57.197000Z | True | `0dda6d7c041f2169d312976f50af17ff181a4a3f6914427169b702f9447e9e13` | True | `164bbe65` |
| spacing | whiteboard | 979 | 2026-12-09T09:05:59.253742Z | 2026-12-09T09:07:58.143000Z | True | `a995733f1ee2e0621ee4a2835f9607f8246ed0a710a44c546a26b9b68ffc7b66` | True | `85d6b480` |
| spacing | iso-infographic | 947 | 2026-12-09T09:08:00.415923Z | 2026-12-09T09:09:34.894000Z | True | `bd14c02f339fbe0d74dc8803d77f5d8c0e60022956e278fbc560cc256cb8400c` | True | `364164a8` |
| spacing | dark-keynote | 966 | 2026-12-09T09:09:37.083635Z | 2026-12-09T09:11:26.760000Z | True | `f5ef5a0c245f108cecdc9e3ddbb1ac0bd6a2cdc57c356c85333a5262696678dc` | True | `7a0134d9` |
| spacing | blueprint | 979 | 2026-12-09T09:11:29.045069Z | 2026-12-09T09:13:09.106000Z | True | `6c2bd2236720c6bc47b455826f9fd705d7bf07b2512967bc21891c73a07f67ed` | True | `b3abc811` |
| spacing | pictogram-motion | 931 | 2026-12-09T09:13:11.341402Z | 2026-12-09T09:14:46.225000Z | True | `e4dd217717064c4d19a6d11bedab60a015f37137cf048f8cbd0fc8c3f05676ba` | True | `ccb1b1af` |

Unpaired, not rendered: heatpump swiss-motion, heatpump whiteboard, heatpump iso-infographic, heatpump dark-keynote, heatpump blueprint, heatpump pictogram-motion.
## The rejection test

`scripts/reject_wrong_film_test.py` proves the output receipt refuses a film that is not the one rendered.
Run on the real GPS swiss film, 09:02:33 UTC 9 December 2026:

```
.venv/bin/python scripts/reject_wrong_film_test.py /tmp/probe/package/gps-swiss-motion \
  /tmp/probe/package/gps-dark-keynote/dark-keynote.mp4 swiss-motion \
  /tmp/probe/pass-v5/films/t18-swiss-motion-demo-gps.json /tmp/probe/package-rejection/gps-swiss
true file: VERIFIED output_sha256=7d8aa152efe50753 frames=569
impostor, same size and frame count: REFUSED: the file on disk is not the file the renderer wrote:
  execution recorded 7d8aa152efe5, disk holds 0fdea0c82245
true file, one byte changed: REFUSED: the file on disk is not the file the renderer wrote:
  execution recorded 7d8aa152efe5, disk holds 78b10531ffc2
rejection test PASSED
```

The impostor is the dark-keynote GPS film: ffprobe says 1080x1920, 569 frames, the same shape as the swiss
film it replaces. It passes every check that looks at the container and fails the one that looks at identity.
The copy under test is `/tmp/probe/package-rejection/gps-swiss`; the delivered run directory was never
modified. A side observation from the same work: the swiss GPS film rendered at 08:22 in the trial and again
at 08:57 in the package produced the identical sha256, so the render is deterministic on this box and the
refusal above is about the file, not about render noise.

## Unpaired: the six heatpump films

`visual-language-heatpump-v1` has props and measurements (matrix rows above) but no direction file, no batch
input and no authorization naming it anywhere on this box. A film with no direction that can be established
from a named record is reported unpaired rather than rendered, so the heatpump set is six languages measured
and zero rendered. Building those directions is the next piece of work and extends the package to eighteen.

## What this package does not do: the Hero audiovisual proof

The round asked for one genuine source-led production proof through the normal Advanced Hero route. **It is
not made.** `hero align` returns `model_missing`: the alignment model's weights are not on this box, and
fetching them or building a second alignment contract is the owner's decision, not a worker's. So the state
of the round is: the authorized visual-language route is proven end to end on twelve films, and the one
deliverable that proves the Hero route end to end is the one that is missing. Anyone reading only the twelve
receipts should read this paragraph with them.

## Section 15, item by item

| asked for | state |
|---|---|
| Updated source and integration ledger | partial: the round's working records are `visual-language-round40-twelve-film-table.md`, `round40-section6-capability-comparison.md`, `round40-third-content-set.md`, `round40-reading-time-diagnostic.md`, `creative-motion-v3-round40-section14-review.md` and `visual-language-gate-audit.md`; no single consolidated integration ledger was written this round |
| Exact-head validation results | yes: the matrix above at `af537d1`, 18 of 18 clean; `tsc` and the pytest suite ran inside `push_round40.sh` on every commit of this session |
| Reconciled archive manifest | exists from Round 39 (`creative-motion-v3-round39-archive-manifest.md/.json`); not re-reconciled this round |
| Actual input and output hashes | yes: `manifest.json`, per film, plus the props and preflight report hashes |
| Genuine pre-render authorizations | yes: twelve, each `authorized_at` strictly before its `rendered_at` |
| Verified encoded-output receipts | yes: twelve, each output sha256 recomputed from the file on disk by the manifest builder |
| Corrected six-language videos | twelve films: six languages on two content sets. The heatpump set is measured, unpaired, unrendered |
| Content and motion coverage records | yes: the twelve-film table and the third-content-set record |
| Representative contact sheets | yes: `assets/round40/contact-sheet-gps-set.png` and `contact-sheet-spacing-set.png`, frame 300 of each delivered film |
| Creative defect and repair records | partial: the section 14 review and the gate audit record the defects found and repaired (182-vs-569 authorization, the superseded-digest basis, the duplicate scene file, the whiteboard and iso limitations); there is no separate per-film defect log |
| One normal Advanced Hero audiovisual integration proof | **not made**, blocked on `model_missing` |
| Remaining explicit blockers | the Hero proof; the six heatpump directions; the owner's next-tranche question on grammar width (boxed insert, whiteboard tall, iso time baseline) |

Round 39's films are untouched: they are historical diagnostic artifacts and no step of this package
overwrote them.

## Evidence on disk

- Matrix reports and logs: `/tmp/probe/pass-v5/films`, `/tmp/probe/pass-v5/props`.
- Run directories, receipts, plans, authorizations, executions and mp4s: `/tmp/probe/package/<set>-<language>/`.
- Manifest: `/tmp/probe/package/manifest.json`, `manifest.md`.
- Rejection test work copy: `/tmp/probe/package-rejection/gps-swiss`.
- Mapping evidence for the twelve pairings: `/tmp/film-run2-<set>-<short>/{batch-input,authorization,direction}.json`.

Known duplicate, recorded and not collapsed mid-package: `apps/renderer/src/languages/demo-scene.generated.json`
and `demo-gps-scene.generated.json` have identical content, the same `scene_id` and the same `scene_sha256`.
The GPS films in this package were rendered from `demo-gps-scene.generated.json`.

## Reading check on the swiss spacing film: the two statement rows

Checked at full resolution on the delivered `spacing-swiss-motion.mp4` (frame 300, cropped at 150-220%
and read edge by edge), after the package was written. Two questions, both answered:

**Are the two rows different strings, or one string reordered?** Different strings. The content set carries
them as `scene.statements[0]` and `scene.statements[1]`:

- `[0]` "سنة 1885 قاس إبنغهاوس النسيان: بعد ساعة يبقى نصف الجهد، وبعد شهر نحو الخمس. وتحليل Cepeda وزملائه 2006: 839 قياسا في 317 تجربة، والفجوة المثلى 20-40% من مدة التأجيل."
- `[1]` "تحليل تلوي لـ Cepeda وزملائه 2006: 839 قياسا في 317 تجربة، التذكر مع التكرار المتباعد مقابل الحشو."

So row 2 is a shorter, differently worded sentence, not row 1 scrambled.

**Is the second row's mixed Arabic-Latin-digit run being reordered?** No. Both rows render in correct
right-to-left visual order with the colon in the right place: in each row the rightmost token is the sentence
start, and the sequence reads "…وزملائه 2006: 839 قياسا في 317 تجربة…" from right to left, with 2006 to the
right of the colon and 839 to its left. The same mixed run renders the same way in `spacing-iso-infographic.mp4`,
so it is not a per-language accident. What makes row 2 look scrambled is reading a right-to-left line from
the left, plus the fact that its first line ends at the left edge with "قياسا في" while its second line starts
at the right edge with "317". No bidi defect was found in either film.

What the check does confirm is the duplicate already parked for the owner: row 1 and row 2 both carry
"839 قياسا في 317 تجربة" with the Cepeda 2006 citation, because `statements[0]` contains that clause and
`statements[1]` is a second sentence built around it. That is a content-set defect visible in the delivered
output, not a rendering one.

## After delivery: why the heatpump set is still unpaired

Asked to extend the package to eighteen by writing directions for the heatpump content, I did not write
them, because the twelve directions in this package turned out not to be directions in the sense that
would make six more meaningful. All twelve are one fixture re-saved under a new `direction_id`: the same
three options, the same selected option, placeholder beat text (`point0 point1 point2 point3 point4`), a
`visual_language` graphic that differs only in the language string, and an 8-second interval on films
that run 17.8 to 32.6 seconds. The production route reads only the direction's id, canonical digest and
source hash, never its content. A receipt therefore proves which direction document was in hand, not
that the film follows it. Writing six more of the same for heatpump would satisfy the mechanism and say
nothing about the third content set, which is the one thing extending to eighteen is supposed to
demonstrate.

A direction grounded in what the heatpump content actually says cannot be written from what exists on
this box: saving one requires a promoted Advanced Hero plan with an alignment, and the only promoted
plan here is the GPS source. That is the Hero route, which returns `model_missing`. The six heatpump
films stay unpaired and unrendered, and the defect is recorded in
`docs/operations/visual-language-gate-audit.md` ("A direction that binds identity, not intent") with
what would fix it.

## The interval gate, and what a receipt proves

Built after delivery, on request, as a gate rather than a note: `direction_interval_problem` in
`src/clipforge/hero/visual_language_production.py`, called from `plan_render`, refuses a film whose
direction carries no visual-language graphic for the film's language, or whose graphic interval does
not span the whole film. It runs before anything renders, in the same path that refuses a wrong file.

Run over the twelve delivered films, 09:20:48 UTC 9 December 2026:
`.venv/bin/python scripts/check_direction_intervals.py /tmp/probe/package/*/` - **12 of 12 directions
fail the coverage rule.** Every one of them carries a graphic covering 0..8000000 us against a film
that runs 17,800,000 us (534 frames) to 32,633,333 us (979 frames). The planted check, same day:
`.venv/bin/python scripts/production_render_visual_language.py ... --direction /tmp/film-run2-gps-swiss/direction.json ...`
refuses at `plan_render` with "the direction's swiss-motion graphic covers 0..8000000 us of a film that
runs 18966667 us (569 frames at 30 fps): the direction does not cover the film it authorizes", before a
single frame is rendered.

So, in plain words: **the receipt proves custody, not intent.** It proves the exact direction document
was in hand and did not change between authorization and render. It does not prove the film follows that
direction, because the direction states nothing to follow. The films themselves are not wrong - they
render from the scene and the props, which carry the content. What is wrong is the document that claims
to have directed them.

The six heatpump films stay unpaired and the package stays at twelve. Writing six more directions of the
same kind would grow the package by the mechanism this section indicts.
