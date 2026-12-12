# Round 41 board films: the authorization and the receipt, per cell

Three whiteboard films were built in this round from a direction document by `scripts/build_board_props.py`
and drawn by `BoardBeats.tsx`. Until now nothing bound a film to the direction it came from: the round's
report could state a frame count and no file could be checked against it, because no record carried the
direction's digest, the content set's digest, the props fingerprint and the frame count together.

This directory holds that record for the three cells that have a real direction.

## What was issued, and how

Each authorization was issued by running the authoritative builder and reading its props:

    .venv/bin/python scripts/authorize_board_film.py \
        --direction configs/editorial/visual-language-gps-whiteboard-direction-v1.json \
        --content configs/editorial/visual-language-gps-v1.json \
        --out docs/operations/round41-board-films/gps-authorization.json

| cell | direction | frames the direction asks | props fingerprint | content set digest |
| --- | --- | --- | --- | --- |
| gps | `round41-gps-whiteboard-direction-v1` | 622 | `461343eb5fb7b50e…` | `c830068fe46f0d1b…` |
| spacing | `round41-spacing-whiteboard-direction-v2` | 572 | `c2c3ddc6470553ce…` | `274efb1e688b1b22…` |
| heatpump | `round41-heatpump-whiteboard-direction-v1` | 378 | `225c7c8ea9805f95…` | `6d5141725adaa709…` |

The three frame counts are the sums of the directions' own beat windows, and they match the lengths
`docs/operations/round41-integrity-report.md` recorded for the three films, which is the only check
available on a box that does not hold the film.

## What these receipts claim, and what they do not

The receipts in this directory were first written on a box that did not hold the films, and said
`rendered: false` with no hash. They were rewritten on 2026-12-12 by a box that rendered the three films
from this tree: each now carries the film's sha256 recomputed from disk, its frame count as the verifier
read it from the encoded file, and a sensitivity report measured on two renders of the same props, one
direction field changed. `source_led`, `creatively_reviewed` and `human_approved` are still false: the
claim-coverage report finds no statements in these content sets, so it evidences nothing, and nobody has
watched these files and written down what they saw. The seven statuses are kept separate and each
carries its own evidence or its own reason for refusal.

The films themselves are not committed; the receipt carries the hash of the file that was delivered.

## The four defects a frame scan found, and what changed

The first close delivered 396x704 films. The owner scanned the final frames at 4x and found four things,
all of them real at the size delivered:

- The heatpump closing line read "الترويج" where the source says النرويج: at 396 the two dots of ن merge
  into one dot. The string was right and the delivered size was not. The deliverable is now 1080x1920;
  396 is not a size these films are delivered at again, and no frame is called good without being read
  at the size it is handed over in.
- The spacing ranges drew "40%–20" and "10%–5" over a source that says 20–40 and 5–10. The committed
  strings were right; the renderer's bidi reordered the numeric run. The run is now drawn as one string in
  its own box with `direction: ltr`, `unicode-bidi: bidi-override` and `display: inline-block`, at the
  draw site for every numeric run rather than per component, so the committed document stays plain and
  the glyphs read in its order. A per-glyph flex row and a plain isolate were both tried first and both
  drew the same reversed crop; only bidi-override held.
- The gps arithmetic stated a product and a result on separate lines with no operator between them. The
  direction now carries the operator ("= 38 ميكروثانية × سرعة الضوء" under the 11.4 km value), which is
  an editorial change and re-derives the direction: the gps authorization and receipt point at the new
  digest.
- The heatpump swatches drew a 3x..5x band on a 0..5x column, so its length read 2x against the 1x
  reference under a label saying 3–5. The column now carries ticks at 1, 3 and 5, so the band's place
  says what its label says and its length is not the only cue.

`scripts/verify_board_frame_text.py` is the check that reads the frame's ink. It thresholds the PNG,
splits the ink into connected components, takes every thin horizontal bar with glyphs on both sides as a
range dash, and matches the glyphs beside it against digit bitmaps drawn from the font file with PIL. The
digits come back in the order the ink lies, left to right, so a run the engine laid out backwards comes
back backwards. Every run read off the frame must match a range the direction commits, in the committed
order; a run that matches only backwards is refused naming the beat and the label. Every equals sign the
direction carries must also be visible in the frame's text.

The reading that came before it used tesseract to order the digits, and it could not fail on this defect:
with a digit whitelist the Arabic letters beside the digits are read as digits, so tesseract returned
"3-5" on a frame that plainly drew "5-3". A reading that cannot disagree with the thing it checks is not
a check, and it was replaced.

What the check refuses, each shown on a render rather than argued:

- a reversed range in the heatpump label (`3–5` relabelled `5–3`): refused, naming `b2-efficiency` and the
  label, with the ink read as 5-3 at x 939-960;
- a spacing label with the percent sign dropped (`20–40%` drawn as `20–40`): refused on the drawn strings;
- a spacing label with the percent sign dropped *and* the range reversed (`40–20`): refused, naming
  `b4-gap`, with the ink read as 40-20. The percent handling is a heuristic - the sign's two rings are
  separate components and the far ring matches a zero - so it is checked at the place it was improvised:
  the order still comes off the ink without the sign there to anchor it.

The heatpump film delivered at 13:08 on 2026-12-12, `heatpump-whiteboard-1080-fc0aed8c.mp4`, drew `5–3`
in its final frame. The build delivered was not the build the frames directory showed; the frames that
were read at the time already drew `3–5`. The three films in this directory now are re-rendered from the
component that isolates the run at the draw layer, and the receipts carry their hashes.

The heatpump cell stays a diagnostic preview under the owner's Round 41 decision. Its authorization is
issued so the mechanism is exercised on it, and no production claim follows from it.

## What completes a cell on a box that holds the film

    .venv/bin/python scripts/verify_board_film.py \
        --authorization docs/operations/round41-board-films/gps-authorization.json \
        --direction configs/editorial/visual-language-gps-whiteboard-direction-v1.json \
        --content configs/editorial/visual-language-gps-v1.json \
        --film /path/to/gps-whiteboard.mp4 \
        --report /tmp/gps-verification.json

    .venv/bin/python scripts/board_sensitivity.py \
        --frames-a /tmp/sens/gps-original --frames-b /tmp/sens/gps-changed \
        --width 270 --height 480 --lane 0,0,270,480 --window-start <beat window start> \
        --out /tmp/gps-sensitivity.json

    .venv/bin/python scripts/build_board_receipt.py \
        --authorization docs/operations/round41-board-films/gps-authorization.json \
        --film /path/to/gps-whiteboard.mp4 \
        --verification /tmp/gps-verification.json \
        --sensitivity /tmp/gps-sensitivity.json \
        --out docs/operations/round41-board-films/gps-receipt.json

`scripts/prove_board_refusals.py` plants six defects against the verifier and fails if any of them passes.

## A sentence's credit is a band object, not a line of its words (2026-12-12)

This is a change in how a direction is read, not only in how a credit is drawn, and it belongs stated
that way.

Before: a sentence could put its source under its own words by giving that line the citation's
treatment (`line_styles[].color = "citation"`). The line stayed in the sentence's stack, so it was
charged as a line of the sentence and drawn by the line component, and the caption band carried a
graphic's credit and nothing at all for a sentence. A check that asked the band whether a credit had a
declared region found none and passed: the credit existed, was visible, and nothing measured where it
was.

Now: a line the direction marks as a citation is the beat's credit, and a credit is the band's object.
`build_board_props.py` moves it into the beat's `caption` and records which line it was
(`caption_line`); the lane keeps its height, so the band occupies the strip that line already had and
the sentence's words keep the rows they were approved in. `BoardBeats` draws the words above the band
and `BoardCaption` draws the credit, at the line's own size, leading and alignment, so the picture is
the same object in the same place drawn by the component that owns it.

The ambiguity is refused at the document rather than resolved in the renderer: a direction whose
citation line is not the last line, that marks more than one, or that carries both a caption and a
citation line for one beat, fails the build with a message naming the beat. Two homes for one credit is
the defect this round keeps finding, so it is a refusal and not a preference.

The check reads the direction now, not only the props. `scripts/check_caption_regions.py` requires a
band object and a declared region for every beat whose direction marks a citation line, and its plant
strips that object out of the gps props and requires the rule to name `b4-fix`. On the gps film the
repair moved the credit's own pixels and nothing else: every row above the credit is byte-identical
between the two renders, and 1,303 pixels of 2,073,600 differ inside the credit's rows (1778-1812),
max channel delta 49.

## An authorization names a committed tree

An authorization names the committed tree that carries the change it authorizes, and the change is
committed before the authorization is issued. One was issued here naming a working tree whose repair was
not yet committed: honestly issued before the render, and a weaker document for it, because nobody else
could check the tree it described.

## A board direction is read through an adapter, and the adapter says so (2026-12-12)

`scripts/check_beat_timeline.py` guards a film's drawing against the beat windows its direction declares.
It validated its direction as a `BeatTimelineDirection`, and only the spacing direction satisfies that
model: the heatpump and gps directions carry `reference_unit`, `representation_choices`, `care_notes`,
`derived_figures` and `refusals` as provenance-shaped keys the model forbids, and they lack
`authored_by`, `refusals` and `provenance_note` as it requires. So beat-timeline guarded one film of
three, and the other two had no measured ledger at all.

The rule itself needs three facts per beat - its id, the ids it declares drawing, and its budget - and
nothing else. So a board direction is read through `read_board_direction`, which reads exactly those
three and refuses a document that does not carry them, by name, rather than skipping it. The check's
output says which adapter ran and what it read; evidence coverage is not run for a board direction and is
not reported as passed, because it is the statement film's contract and a board direction has no such
contract. Writing `refusals`, `authored_by` and `provenance_note` onto the two directions so a model
would accept them would have produced three documents that satisfy a schema and two that were written to
satisfy a schema, which is the thing this round exists to stop.

Two ledgers were measured from the mounted compositions to make the guard possible:
`visual-language-heatpump-whiteboard-ledger-v1.json` (378 frames, 4 drawn objects, first drawing at 125,
pitch 114) and `visual-language-gps-whiteboard-ledger-v1.json` (632 frames, 6 drawn objects, first at 149,
pitch 128). Both are measured by `scripts/beat_ledger.py` from the browser's own per-frame report, and
neither is read from a direction.

**Finding, with a decision attached, not a fix.** The heatpump and gps directions do not satisfy
`BeatTimelineDirection`. What each would need to: drop or move `reference_unit` and
`representation_choices` (heatpump) and `care_notes`, `derived_figures`, `refusals` and
`representation_choices` (gps) out of the direction and into its provenance document, and add
`authored_by`, `refusals` and `provenance_note` to the direction itself. Those three are editorial
statements about what the film refuses to say and who wrote it, and they are the owner's to write, not an
agent's to invent so a schema goes green. Until they are written, the board adapter is the guard.
