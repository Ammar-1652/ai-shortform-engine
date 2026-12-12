# Round 41 Hero audiovisual proof: the artifacts

The standard these files are measured against is `docs/operations/round41-hero-proof-definition.md`, written
before any of them existed. This directory holds the artifacts so the chain can be checked from a clone
rather than from the box that built it.

- `round41-heatpump-synthetic-v1.fixture.json`: the burst schedule. 63 words in 5 beats, one tone burst per
  word, one pitch per beat, 27,200,000 us, labelled synthetic and not speech.
- `round41-heatpump-synthetic-v1.wav`: the audio the schedule was built from, sha256
  `23f647154e0037eb004b6b2cc7a72aaf778d1531947b7415ee810fadcaa42d20`. `scripts/build_alignment_fixture.py`
  regenerates it and re-derives every onset from the encoded file; the build is deterministic and produces
  this digest again.
- `round41-heatpump-synthetic-v1.declared-alignment.json`: the Hero-shaped alignment, built by
  `scripts/build_declared_alignment.py` from that audio and the burst schedule, with the detected intervals
  hashed into the document. Worst |declared - measured| = 1451 us against a 2000 us tolerance.
- `film-A.mp4`: the delivered film, 816 frames, 1080x1920, 27,200,000 us, sha256
  `f3f4b09cc45d11775eee2131997b405ec0b02248e643f74ad38839cf2c55378b`. Rendered from
  `/tmp/probe/demo2/props-A.json` (fingerprint 480d787f) by
  `apps/renderer/scripts/render_fixture_film.mjs`, and it passed all seven checks in
  `scripts/verify_fixture_film.py`.
- `audiovisual.json`: the per-beat measurement from `scripts/check_audiovisual_offset.py`.

## What the audiovisual check measured, and what it refused

| beat | audio onset | picture starts at frame | offset |
| --- | --- | --- | --- |
| B1 | 0 us | 0 | 0.0 ms |
| B2 | 5,920,000 us | 178 | +13.3 ms |
| B3 | 13,440,000 us | 403 | -6.7 ms |
| B4 | 17,760,000 us | 533 | +6.7 ms |
| B5 | 25,280,000 us | 758 | -13.3 ms |

All five inside the 66.7 ms tolerance. The two beats that read -386.7 ms and -280.0 ms under the
whole-frame metric in the definition (B2 and B5) read +13.3 ms and -13.3 ms here, because this reading
asks each beat about its own row band rather than about the whole frame. The definition's suspicion was
right: the whole-frame number was the previous beat's last movement, not this beat's arrival.

The plant: one cut was built with B3's picture delayed nine frames, 300 ms at 30 fps, with the audio
untouched and every later beat left in place. The check read B3 at +293.3 ms and refused it, and read the
other four at +13.3, +6.7 and -13.3 ms, inside tolerance. A tolerance that cannot be shown to fail a
300 ms shift is not a tolerance.

## What region each number was measured over

The lane reading is only one basis if every beat is measured over its own rows. It is, and the rows are
in the report (`band_rows`, at 270x480):

| beat | rows measured | why those rows |
| --- | --- | --- |
| B1 | 0-479, the whole frame | B1 is the film's first beat, so there is no earlier state for its rows to gain ink over and its onset is frame 0 by construction. Its number is 0.0 ms by definition, not by measurement. |
| B2 | 31-269 | the rows whose ink rises inside B2 |
| B3 | 196-273 | the rows the solo number's ink occupies. B3 is a `solo` frame - the number and nothing else, no index, no title, no rules, which is the frame type's stated design - so its own rows are the number's rows, not a lane in a stack. |
| B4 | 26-337 | the rows whose ink rises inside B4 |
| B5 | 26-412 | the rows whose ink rises inside B5 |

So four of the five are on one basis and B1 is the exception, stated rather than averaged in.

Two things the frames show that the numbers do not, both by design of the frame types rather than
regressions: B3 draws no index numeral and no title because `solo` is defined as the number and nothing
else ("a beat declared alone against nothing has to look alone"), and B1's diagram is gone by B2 because
the frame type follows the active beat - `graphic` gives B1 one open drawing field, `stacked` gives B2
rows, and nothing carries a drawing forward. Whether the counter should survive a solo frame, and whether
a drawing should persist into the next beat, are design decisions and not defects; they are named here so
they are decisions rather than surprises.

## The one-field sensitivity, run as the definition pre-registered it

`beats[3].display_values[0].value` from `10%` to `12%`, the field the definition fixed before any film
existed. The numeral has two homes in the direction - the editorial `claim_word` and the drawn
`display_values[0].value` - and both moved together: one creative decision expressed in two fields, not two
decisions. Moving only one is refused by the compiler, and that refusal is what stops the two drifting
apart; it does not stop the numeral moving.

Both cuts at 270 wide, 816 frames each, compared frame by frame at 480x270:

| criterion | pre-registered | measured |
| --- | --- | --- |
| frames before B4's window start that differ | 0 | **0** |
| frames from B4's window start to the last frame that differ | 283 of 283 | **283 of 283** |
| pixels that differ outside B4's own rows | 0 | **0** |
| pixels that differ inside B4's own rows | 44,598 | **44,656** |

The first three land exactly on the pre-registered numbers. The fourth is 58 pixels above the definition's
figure, 0.13 percent, on the same criterion and the same rows.

The audio did not change: this is a direction-level change, the wav and the declared alignment are
untouched and the wav is byte-identical to the committed one, sha256
`23f647154e0037eb004b6b2cc7a72aaf778d1531947b7415ee810fadcaa42d20`. In this test cut the picture says 12%
while the spoken fixture still says 10%, which is what a direction-level sensitivity is - the film moves
and nothing else does. The cut is a test artifact, not a delivery.

### A secondary observation, chosen after the fact

`beats[3].display_values[1].value`, `أكثر من 40%` to `أكثر من 45%`, was run first and is kept here as a
secondary observation rather than as the test: the field was chosen by the agent after the definition's
field looked unreachable, and it was recorded in the same commit as its numbers rather than pre-registered.
Its four numbers were 0, 283 of 283, 0 and 40,803. It is honest and it is useful; it is not the
pre-registered test, and the section above is.

## The frame type, and two decisions about it

The frame type is declared by the direction, per beat: `beats[].frame_mode`, one of `stacked`, `solo` or
`graphic`. The compiler carries it into the props unchanged and `FixtureSwiss.tsx` draws whatever it is
told, so the film's structure is direction-derived rather than renderer policy.

Two decisions, taken by the owner on 2026-12-12, recorded here as decisions:

- **B3 stays `solo`.** A beat declared alone against nothing should look alone; the reason is written in
  the component before the film existed, and the slate is what carries the fixture label, which is the one
  thing that must never disappear. The index numeral is not added back to a solo frame.
- **A drawing does not carry forward.** The frame type follows the active beat: `graphic` gives B1 one open
  drawing field, `stacked` gives B2 rows, and nothing carries a drawing from one beat's frame into the
  next. That is coherent and documented, and it is the intended behaviour rather than a loss.

### Changing the frame type, measured

`beats[2].frame_mode` from `solo` to `stacked`, everything else identical, both cuts at 270 wide:

- frames before B3's window start that differ: **225**
- frames from B3's window start to the last frame that differ: **413 of 413**
- pixels that differ outside B3's own rows (196-273): **2,659,623**
- pixels that differ inside B3's own rows: **1,458,451**

This is not a failure of the localisation criterion, it is the strongest single piece of evidence in this
round for the owner's own success criterion: one field changed in the Direction and the film visibly
restructured. A frame type governs the whole frame, so a change to it cannot stay in one beat - declaring
B3 stacked adds a row to every stacked frame, which is why frames before B3 move too. The criterion that a
change stays in its own place applies to the numeral, and there it holds exactly: 0, 283 of 283, 0.

## Two things this work found

1. `beats[].graphic.start_us` does not reach the frame. Moving it 300 ms later changes the props
   (`graphic_start_frame` 427 to 436) and leaves the film byte-identical, because
   `apps/renderer/src/languages/FixtureGraphic.tsx` draws from `anchorFrame ?? startFrame` and the anchor is
   the claim word's own onset. A direction field that reads as "when this graphic starts" is silently
   overridden whenever an anchor exists. That is why the plant had to be built at the film rather than at
   the direction.
2. The declared 1.2 s quiet after B3 refuses any late shift of B3's words: shifting them 300 ms makes the
   last word land inside the quiet and the compiler refuses with "the quiet overlaps a beat's own words".
   The refusal works; it also means a direction-level plant of this size is not expressible on this fixture.

## What this proof establishes, and what it does not

It establishes that a declared creative decision reaches the picture and can be measured: the numeral's
change moved 283 of 283 frames from B4's window, 0 frames before it, 0 pixels outside its rows, and the
audio stayed byte-identical; and the frame type, also a direction field, restructured the film when it
changed. The direction-to-execution chain is real on this film and the measurement of it is repeatable.

It does not establish that any real content has been produced. The fixture is synthetic - tone bursts
instead of speech, a scripted claim instead of a sourced one - so the film proves the machine, not a story.
`source_led` is false for exactly that reason, and no number in this film can be traced to a source.

Three facts about the measurement that belong apart, because they are three different things:

1. The whole-frame reading and the lane reading disagreed on B2 and B5. That disagreement is why the
   instrument changed: the whole-frame number was timing the previous beat's last movement.
2. A substitute sensitivity field was run first and was not pre-registered. It is kept, labelled, as a
   weaker test.
3. The pre-registered sensitivity was then run as written and met its prediction on three numbers exactly
   and the fourth to 0.13 percent. That is the test.

## The props round trip, fixed

`build_fixture_props.py` used to write `quiets` and `fingerprint` beside the compiled props, and
`FixtureProps` forbids unknown fields, so the builder's own document could not be loaded through its own
model - the rebind field's shape again, a writer producing documents its model rejects.

Fixed the way the round fixes that: the model learns what the writer legitimately produces. `quiets` is a
typed, required field on `FixtureProps` - the compiler computes it, the renderer reads it, and a props file
without it is refused rather than rendered with no silences. The stored fingerprint is gone from the props
file: the receipt recomputes it from the props on disk, which is the only value worth having, and a stored
copy was a second home for one number.

`scripts/check_props_roundtrip.py` holds it: compile, serialise, load through the model, and the loaded
object equals the compiled one. Two plants, because a round trip that has never been shown to fail is a
claim about the check: a props file carrying an extra key is refused (ValidationError), and a props file
missing `quiets` is refused (ValidationError). Both are exercised on every run.

### The fingerprint moved, and the film did not

The props fingerprint for this direction moved from `480d787f` to `d7af8001` on 2026-12-12, and the
cause is the model change above: the fingerprint is a hash of the props document, and the document
changed shape when `quiets` became a typed field. Nothing about the picture changed. The film was
re-rendered on this tree from the new props and came back byte-identical at
`f3f4b09cc45d11775eee2131997b405ec0b02248e643f74ad38839cf2c55378b`, 816 frames, 27,200,000 us, and
`scripts/build_fixture_receipt.py` recomputed this directory's receipt from the file on disk instead of
copying the number out of a document.

## What is not claimed here

`source_led` stays false: the fixture's words are a labelled synthetic script, not statements about the
world, so no numeral in it has a source locator. `creatively_reviewed` and `human_approved` stay false:
they need a person who watched this file at this digest, and nobody has.
