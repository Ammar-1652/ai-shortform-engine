# The Round 41 capability matrix: eighteen cells, one row each

One row per cell of the tranche: three topics by six visual languages. Each row carries the seven statuses
separately, each with the clause it rests on, and each unreachable row says which of two things is missing
and what would make it reachable. This is a work list as much as a verdict.

## What this file does not establish

- It does not establish that eighteen films exist. Three do. The other fifteen have no film, and each row
  says why.
- It does not establish that the three films that exist are good. `creatively_reviewed` and
  `human_approved` are false on all three, and they are the owner's to give, not an agent's.
- It does not establish that anything here rests on a source. `source_led` is false on all three: the
  content sets carry denominators and citations, and a citation on a frame is not the same as a claim
  traced to a source by this engine.
- It does not carry the matrix generator's per-cell states as rows. `apps/renderer/scripts/report_matrix.mjs`
  renders one settled frame per cell from a generated scene through `Whiteboard.tsx`, and a
  direction-derived whiteboard film is drawn by `BoardBeats.tsx`. They are different renderers, so a green
  generator cell is not evidence for a row here. The generator's own record is kept at the end of this
  file, labelled as what it is.

## How a row is read

A status is claimed only where the evidence named in its clause exists. `rendered` means the encoded film
is on disk and its digest was recomputed from it. `technically_checked` means `verify_board_film.py`
passed against that file. `artifact_integrity_verified` means the digests were recomputed rather than
copied, and the fixture rebuilds. `direction_derived` means a one-field change in the direction moved the
picture where the direction says and nowhere else, measured on two cuts. `source_led`, `creatively_reviewed`
and `human_approved` are false everywhere in this tranche, for the reasons each row states.

Every receipt named below is in `docs/operations/round41-board-films/`, and each pair is compared field by
field by `scripts/check_board_receipt_agreement.py`, which is a gate check.

## The eighteen cells

| # | cell | rendered | checked | integrity | direction-derived | source-led | reviewed | approved | frames | digest |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | spacing × whiteboard | yes | yes | yes | yes | no | no | no | 572 | `7830701f3506` |
| 2 | heatpump × whiteboard | yes | yes | yes | yes | no | no | no | 378 | `d346af9c15a8` |
| 3 | gps × whiteboard | yes | yes | yes | yes | no | no | no | 632 | `35f06099c471` |
| 4 | spacing × swiss-motion | no | no | no | no | no | no | no | - | - |
| 5 | heatpump × swiss-motion | no | no | no | no | no | no | no | - | - |
| 6 | gps × swiss-motion | no | no | no | no | no | no | no | - | - |
| 7 | spacing × iso-infographic | no | no | no | no | no | no | no | - | - |
| 8 | heatpump × iso-infographic | no | no | no | no | no | no | no | - | - |
| 9 | gps × iso-infographic | no | no | no | no | no | no | no | - | - |
| 10 | spacing × dark-keynote | no | no | no | no | no | no | no | - | - |
| 11 | heatpump × dark-keynote | no | no | no | no | no | no | no | - | - |
| 12 | gps × dark-keynote | no | no | no | no | no | no | no | - | - |
| 13 | spacing × blueprint | no | no | no | no | no | no | no | - | - |
| 14 | heatpump × blueprint | no | no | no | no | no | no | no | - | - |
| 15 | gps × blueprint | no | no | no | no | no | no | no | - | - |
| 16 | spacing × pictogram-motion | no | no | no | no | no | no | no | - | - |
| 17 | heatpump × pictogram-motion | no | no | no | no | no | no | no | - | - |
| 18 | gps × pictogram-motion | no | no | no | no | no | no | no | - | - |

A dash is a fact, not a gap in the record: there is no film, so there is no frame count and no digest to
put there, and writing one from a plan would be the defect this round keeps finding.

## The three cells that exist, with their own numbers

### 1. spacing × whiteboard

- Direction `round41-spacing-whiteboard-direction-v2`, content set `visual-language-spacing-v1`, props
  fingerprint `c2c3ddc6470553ce`, 572 frames at 1080x1920, film `7830701f3506`.
- Sensitivity: `beats[3].graphic_data.spans[0].to_share`, 0.4 to 0.45, one field, two cuts at 270 wide.
  A = 0 frames before the beat's window differ; B = 206 of 207 from its window start; C = 0 pixels differ
  outside the beat's own lane; D = 136,133 inside it. Verdict `measured`, judgement `real`.
- `creatively_reviewed` false: nobody has watched this file at this digest and written down what they saw.
- `human_approved` false: the owner has not approved this file at this digest.
- `source_led` false: the curve's points and the pooled pair carry their denominators on frame, and a
  citation is not a locator this engine can follow back to the source sentence.

### 2. heatpump × whiteboard

- Direction `round41-heatpump-whiteboard-direction-v1`, content set `visual-language-heatpump-v1`, props
  fingerprint `225c7c8ea9805f95`, 378 frames at 1080x1920, film `d346af9c15a8`.
- Sensitivity: `beats[1].graphic_data.spans[0].to_share`, 1.0 to 0.9, one field, two cuts at 270 wide.
  A = 0; B = 252 of 253; C = 0; D = 275,927. Verdict `measured`, judgement `real`.
- The same three refusals as row 1, for the same reasons.

### 3. gps × whiteboard

- Direction `round41-gps-whiteboard-direction-v1`, content set `visual-language-gps-v1`, props fingerprint
  `546d49c9ed68`, 632 frames at 1080x1920, film `35f06099c471`.
- Sensitivity: `beats[2].graphic_data.value`, 11.4 to 11.5, one field, two cuts at 270 wide. A = 0;
  B = 364 of 365; C = 0; D = 226,666. Verdict `measured`, judgement `real`.
- The same three refusals as row 1, for the same reasons.

## The fifteen cells that do not exist, why, and what would make each reachable

All fifteen are missing two things, and the two are worth naming separately because they are different
pieces of work:

- **No direction exists.** The tranche has three directions, all whiteboard:
  `round41-spacing-whiteboard-direction-v2`, `round41-heatpump-whiteboard-direction-v1`,
  `round41-gps-whiteboard-direction-v1`. There is no direction for any other language, for any topic.
- **No path exists from a direction to a film in those languages.** `BoardBeats.tsx` is drawn only when
  `language === "whiteboard"` and the props carry board beats (`VisualLanguageComposition.tsx`, the
  `whiteboard && board?.length` branch). The other five languages are drawn from a generated scene's
  statements, not from a direction, and no builder turns a direction into one of those films. A direction
  written for, say, blueprint today would have nothing to compile into.

Per row, one line each:

| cell | missing | what would make it reachable |
| --- | --- | --- |
| spacing × swiss-motion | no direction; no path | a swiss-motion direction for spacing, and a swiss-motion board component or a direction-to-scene compiler |
| heatpump × swiss-motion | no direction; no path | as above, for heatpump |
| gps × swiss-motion | no direction; no path | as above, for gps |
| spacing × iso-infographic | no direction; no path | an iso direction for spacing - and its stations must carry times, which the generator refuses when they do not |
| heatpump × iso-infographic | no direction; no path | as above, for heatpump |
| gps × iso-infographic | no direction; no path | as above, for gps |
| spacing × dark-keynote | no direction; no path | a dark-keynote direction for spacing, and a dark-keynote board component or compiler |
| heatpump × dark-keynote | no direction; no path | as above, for heatpump |
| gps × dark-keynote | no direction; no path | as above, for gps |
| spacing × blueprint | no direction; no path | a blueprint direction for spacing, and the path that draws board beats in the blueprint language |
| heatpump × blueprint | no direction; no path | as above, for heatpump |
| gps × blueprint | no direction; no path | as above, for gps |
| spacing × pictogram-motion | no direction; no path | a pictogram direction for spacing, and a pictogram board component or compiler |
| heatpump × pictogram-motion | no direction; no path | as above, for heatpump |
| gps × pictogram-motion | no direction; no path | as above, for gps |

The work list in two lines: **five board paths** (one per non-whiteboard language, each either a board
component or a direction-to-scene compiler), then **fifteen directions**. The paths come first because a
direction written before its path exists is a document nothing can execute, which is exactly what the
Round 39 archive turned out to be.

## What the generator measured, and why its rows are not these rows

`apps/renderer/scripts/report_matrix.mjs` renders the `VisualLanguage` composition for each of six
languages against each of three generated scenes, twice per cell (full frame and a 936x1000 boxed insert),
decodes both PNGs and counts ink in the region the cell is about. One settled frame per render: no film,
no direction. Its states are `full frame`, `compact claim` (named as the fallback it is) and `refused`, and
a cell whose region carries less than 60 sampled pixels of ink is blank, never a pass.

    node apps/renderer/scripts/report_matrix.mjs --json /tmp/matrix.json --markdown /tmp/matrix.md

What that generator established, from commits `b3a655d`, `4748b68` and `7c2c42a`: 1 boxed insert
(`swiss-motion` on gps), 10 compact claims, 5 cells where no box was drawn, 2 refusals (`iso-infographic`
on gps and on heatpump, whose stations carry no times), and the correction that five heatpump cells had
been reported as drawing in full while their box produced no box at all.

None of that is a row above. A generator cell is one settled frame from a scene through a different
renderer; a row here is a film built from a direction. The generator answers "can this language draw this
topic's content at all", and the answer is worth having. It is not the same question as "does this film
exist, and does a direction drive it".
