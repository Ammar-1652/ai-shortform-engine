# Round 40 integration ledger

One place that points at every record this round produced, says what each one proves, and says what it
does not. Branch `round-38-v3-lemo-handoff`, PR #40 draft, PR #39 untouched, nothing merged, nothing
published. Written 9 December 2026 at head `d6765a7` (the head moves with this document's own commit).

## The round's records

| record | what it holds | what it proves | what it does not prove |
|---|---|---|---|
| `creative-motion-v3-round40-brief.md` | the brief as received, verbatim | what was asked | nothing about the work |
| `round40-section6-capability-comparison.md` | what the upstream implementations actually solve | where the comparison stands | not a claim about our renderer |
| `round40-third-content-set.md` | the heatpump content set, every figure and its source, and what each language did with it | the third set exists, is sourced, and is measured | that any language carries it well; four of six showed composition defects against it |
| `round40-reading-time-diagnostic.md` | reading time of the twelve films | the caption schedule's arithmetic | not a creative judgement |
| `visual-language-round40-twelve-film-table.md` | the twelve films on the final rule | the twelve as delivered | not the authorization lineage; see the delivery package |
| `visual-language-gate-audit.md` | what each measure would look like if it failed, plus the defects found in the checks themselves | that the checks can fail | not that every check has been planted |
| `creative-motion-v3-round40-section14-review.md` | the creative review of the encoded output, and the limitations looked at and left | what was seen in the films, and the four-part next-tranche question | not a per-film defect log |
| `round40-delivery-package.md` | the twelve receipts, the manifest, the rejection test, the matrix, the interval gate | the authorized route end to end, and what it does not prove | not the Hero proof; not intent, only custody |
| `creative-motion-v3-round39-archive-manifest.md` / `.json` | the Round 39 films as delivered, hashed 8 December | what the Round 39 archive held that day | not that the authorization caused those bytes; not a caption-clean claim |
| `creative-motion-v3-round39-section10-consolidated.md` | the Round 39 evidence, including 10.10's archive reconciliation | the Round 39 lineage | nothing about Round 40 |
| `creative-motion-v3-round39-six-languages.md` | the six languages as rendered in Round 39 | the Round 39 films | nothing about Round 40 |
| `creative-motion-v3-round38-ledger.md` | the tranche ledger that the round numbers descend from | the earlier state | nothing about Round 40 |

## Code the round added or changed

| path | what it does |
|---|---|
| `scripts/production_render_visual_language.py` | plan, authorize, render, verify, receipt — the authorized route |
| `src/clipforge/hero/visual_language_production.py` | `plan_render`, `verify_output`, `direction_interval_problem` |
| `scripts/measure_visual_language_pass.sh` | runs the matrix, one film per call, under a per-film cap |
| `apps/renderer/scripts/measure-visual-language-captions.mjs` | the caption and layout measurement the matrix reports |
| `scripts/generate_visual_language_scene.py` | compiles a content set into a scene artifact |
| `scripts/reject_wrong_film_test.py` | proves the receipt refuses a film that is not the one rendered |
| `scripts/build_package_manifest.py` | builds the delivery manifest from run directories and files |
| `scripts/check_direction_intervals.py` | reports the direction-coverage rule over a set of run directories |

## Evidence on disk, not in git

The films, run directories, matrix reports and logs are evidence and stay where they are: the workspace
does not commit media. `/tmp/probe/pass-v5/{films,props}` (matrix), `/tmp/probe/package/<set>-<language>/`
(run directories, receipts, plans, authorizations, executions, mp4s), `/tmp/probe/package/manifest.json`,
`/tmp/probe/package-rejection/gps-swiss` (rejection-test work copy), `/tmp/film-run2-<set>-<short>/`
(the twelve direction documents and their 8 December batch inputs), and
`/tmp/cf-ar/stack/work/projects/project-1/sources/source-1/advanced-hero/plans/2dc59662-...` (the only
promoted Advanced Hero plan on this box).

## Section 15, in one line each

Delivered: exact-head validation, input and output hashes, twelve pre-render authorizations, twelve
verified output receipts, twelve films, coverage records, contact sheets, and the blockers. Partial: the
integration ledger is this document; the defect record is the section 14 review plus the gate audit, not
a per-film log. Not done: the Hero audiovisual proof, blocked on `hero align` returning `model_missing`,
and the six heatpump films, which stay unpaired because their directions cannot be written from what
exists here. The delivery package states each of these with its evidence.

## Round 39 archive reconciliation

Asked to reconcile the Round 39 archive manifest as a written comparison. Nothing Round 39 was modified,
regenerated or re-manifested; this is a reading of what exists.

**What the archive holds.** `ClipForge-Round39-Videos.zip`, delivered to the owner: twelve MP4s named
`gps-01..06` and `spacing-01..06`, 182 frames each, 1080x1920, 30 fps, no audio, plus a document
describing them. The zip is not on this box, and neither are the twelve MP4s: a search of the whole
filesystem for `gps-01-swiss-motion.mp4` and for any `*Round39*` path returns nothing. What is here is the
manifest, the section 10 consolidated record, and the twelve contact sheets under
`docs/operations/assets/round39/` (JPEG, which `.gitignore` excludes, so they exist on disk and not in
history).

**What the manifest claims.** Twelve rows, each with the file's sha256 as measured from disk on
8 December, 182 frames, 1080x1920, `30/1`, zero audio streams, one authorization id and one direction id.
It says plainly what it is not: a Round 39 authorization was issued after the render and bound dimensions
and frame count rather than lineage, and the caption claim behind those films rested on a two-frame
sample (frames 91 and 181), with the full-frame re-measurement finding `spacing-01-swiss-motion.mp4`
drawing its statements up to 33.3 px outside their declared region on frames 0 to 42.

**Where they differ, and what can be checked here.** Checked today, 9 December: the manifest's Markdown
table and its JSON twin agree on all twelve rows — filename, sha256, frame count, authorization id and
direction id — with zero discrepancies (`creative-motion-v3-round39-archive-manifest.{md,json}`). The one
real mismatch in the archive's history is recorded in section 10.10: the archive carried
`gps-04-dark-keynote.mp4` at `c36a8c63...` while the document inside the same archive listed
`00837807...`; the archive was canonical, the document was three minutes stale, and the manifest carries
the archive's hash. What cannot be checked here is the archive itself: with no zip and no MP4s on this
box, the twelve hashes are unverifiable today and stand as measurements taken on 8 December, not as a
match against files anyone can inspect now. Round 40 changed nothing under the Round 39 paths: no commit
in `af537d1..HEAD` touches them, and no Round 40 artifact reuses a Round 39 film — the sets differ in
frame count (182 against 534-979) and in every hash.

## What this ledger cannot say

It cannot say the Round 39 archive matches its manifest today, because the archive is not here. It cannot
say the twelve Round 40 films were directed, because the directions state nothing to follow — that is the
finding recorded in the gate audit, and the receipt proves custody, not intent. And it cannot say the
round is complete: the Hero audiovisual proof is not made, and the four-part next-tranche question is the
owner's to answer.
