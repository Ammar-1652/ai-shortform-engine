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
  strings were right; the renderer's bidi reordered the numeric run. `BoardBeats.ltrNumerals` isolates a
  numeric range at the draw site, so the committed document stays plain and the glyphs read in its order.
- The gps arithmetic stated a product and a result on separate lines with no operator between them. The
  direction now carries the operator ("= 38 ميكروثانية × سرعة الضوء" under the 11.4 km value), which is
  an editorial change and re-derives the direction: the gps authorization and receipt point at the new
  digest.
- The heatpump swatches drew a 3x..5x band on a 0..5x column, so its length read 2x against the 1x
  reference under a label saying 3–5. The column now carries ticks at 1, 3 and 5, so the band's place
  says what its label says and its length is not the only cue.

`scripts/verify_board_frame_text.py` is the check that reads the frame: every numeric range must appear
in the committed order and its reverse must not, and every equals sign the direction carries must be
visible. It refuses the pre-fix spacing frame and the two planted defects (a reversed range, a dropped
operator), and passes the fixed frames.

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
