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

## The one-field sensitivity

`beats[3].display_values[1].value`, `أكثر من 40%` to `أكثر من 45%`, is the field. Three things the report
has to keep apart, and does:

- **The pre-registered field is unreachable.** The definition fixed `display_values[0].value` before any
  film existed; that field cannot be changed alone now, because the same numeral sits in `claim_word` and
  the compiler refuses the disagreement. The definition's test is not weakened, it is unavailable.
- **The substitute was chosen by the agent, and was not pre-registered.** It was picked because it is drawn
  in B4's comparison row and is not a spoken word, and it was recorded in this file in the same commit as
  its numbers. That is weaker than the definition's own field, which was fixed before the run, and it is
  written here rather than glossed: this sensitivity is not a pre-registered test.
- **The numbers**, below.

Both cuts rendered at 270 wide, 816 frames, compared frame by frame at 480x270:

- frames before B4's window start that differ: **0**
- frames from B4's window start to the last frame that differ: **283 of 283**, every frame
- pixels that differ outside B4's own rows (26-337): **0**
- pixels that differ inside B4's own rows: **40,803**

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

## A second sensitivity: the frame type, not the ink

Because the frame type is a direction field, changing it is a one-decision change to the film's structure.
`beats[2].frame_mode` from `solo` to `stacked`, everything else identical, both cuts at 270 wide:

- frames before B3's window start that differ: **225**
- frames from B3's window start to the last frame that differ: **413 of 413**
- pixels that differ outside B3's own rows (196-273): **2,659,623**
- pixels that differ inside B3's own rows: **1,458,451**

This one fails the "nothing outside the changed beat's place" criterion, and the reason is structural
rather than a leak: the frame type governs the whole frame, not one beat. Declaring B3 `stacked` adds a
row to every stacked frame, so the frames before B3 change too. That is what "the frame type follows the
active beat" means in practice - it is a property of the frame, and a change to it is a change to the
film's layout from the start. Recorded because it is the honest result, not because it is the answer the
numeral sensitivity gave.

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

## What is not claimed here

`source_led` stays false: the fixture's words are a labelled synthetic script, not statements about the
world, so no numeral in it has a source locator. `creatively_reviewed` and `human_approved` stay false:
they need a person who watched this file at this digest, and nobody has.
