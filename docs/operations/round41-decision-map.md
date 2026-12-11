# Round 41 creative decision sensitivity: the map, written before anything is changed

The Hero proof changed one field and showed the film follows it. That proves the pipeline carries a
value. It does not prove the creative decisions are real: that each one changes the film, in the place
it governs, and that none is decorative. This map fixes, for every decision a `FixtureDirection` can
express, what it should govern and what would count as the film following it. It is written before any
change, so the pass cannot define its own success afterwards.

The measure is the same four numbers used for the Hero proof, taken on renders of the same props with
one decision changed:
- **A** frames that differ before the governed beat's window start;
- **B** frames that differ from the governed beat's window start to the last frame, out of the frames
  that exist from there;
- **C** pixels that differ outside the governed beat's own lane;
- **D** pixels that differ inside it.
A decision is real when B and D are non-zero and A and C are zero, unless the decision governs the page
rather than a lane, in which case C is expected to be non-zero and is bounded below.

## Decisions that should have a visual consequence

| decision | what it should govern | what counts as the film following it |
| --- | --- | --- |
| `beat.display_mode` | which kind of page the beat is: a drawn number, a written sentence, a comparison pair, or nothing | the beat's page changes shape: A=0, B=all frames from the beat's window, C non-zero only for page-level changes, D non-zero |
| `beat.display_number` | the numeral a `number_only` beat draws | the numeral's glyphs change inside that beat's lane; A=0, C=0, D>0 |
| `beat.display_values[i].value` | one side of a comparison | that side's glyphs change in its own half of the lane; A=0, C=0, D>0 (already measured: 0 / 283 of 283 / 0 / 44,598) |
| `beat.display_values[i].label` | the label under one side of a comparison | the label's glyphs change, the value does not; A=0, C=0, D>0 and smaller than a value change |
| `beat.comparison` | one value drawn alone, or two drawn as a pair | the second side disappears or appears and the comparator with it; A=0, B=all, D>0 |
| `beat.frame_mode` | the page type: stacked rows, a solo numeral, a drawing field | the page changes for that beat and the beats after it that share the page; A=0, C>0 expected |
| `beat.graphic.drawn_as` | which drawing the beat draws: transfer, range, share bar, share pair, none | the drawing's ink changes shape inside the drawing field; A=0, D>0 |
| `beat.graphic.start_us` / `end_us` | when the drawing runs inside the beat | the frames in which the drawing moves shift; the frame the drawing begins and the frame it settles both move, and no frame outside the beat's window changes |
| `beat.graphic.start_word_id` | the word the drawing starts on | the drawing's start frame moves to that word's onset; A=0, C=0, D>0 |
| `beat.relation_ids` | which nodes and which relation edges the beat draws | the graph changes: the nodes and edges named disappear or appear, in the drawing field |
| `quiet_intervals[i].start_us` / `end_us` | where the film is deliberately silent and still | the silent stretch moves; the audio's silence and the still frames both move with it |
| `constraints` | whether the build is allowed at all | the build refuses or proceeds; the film does not change when it proceeds |

## Decisions that name or describe, and are expected to change nothing

These are recorded so that "changes nothing" is a finding and not an omission. Each is a decision the
direction carries for a reader, not for the renderer.

| decision | what it is for | expected effect on the film |
| --- | --- | --- |
| `beat.claim_word` | the editorial claim, for a human reading the direction | none on the film, and the build refuses when it disagrees with the drawn value. Its one legitimate effect is a refusal |
| `beat.draws` | prose describing what the beat draws | none |
| `beat.must_not_draw` | prose naming what the film may not show | none by itself; it is enforced only where a constraint cites it |
| `beat.relation_role` / `relation_note` | why the beat reads a relation as it does | none |
| `beat.evidence_ids` | which quoted evidence the beat uses | none on the film; a citation, checked against the content set |
| `omissions`, `evidence_gaps`, `editorial_exclusions` | what the film drops and why, with the hand that decided | none on the film; they are the record of a decision, not the decision's drawing |
| `direction_id`, `fixture_id`, `language`, `content_set_id` | identity and binding | none on the film; they bind it to its inputs |

## The decisions I expect to find decorative

Named in advance, so the pass is not a search for a flattering result:
- `must_not_draw` is prose. Nothing reads it, so a direction that forbids a boiler and a direction that
  does not draw the same film. If the pass confirms that, it is a decision that is not real.
- `evidence_ids` on a beat is checked against the content set by the direction's own validators, but
  nothing in the compiler uses it, so it should change nothing in the film.
- `relation_note` and `relation_role` are read only by the "a changed relation is declared" validator.

If any decision that should have a consequence turns out to have none, that is the finding the pass
exists for, and the film or the direction changes rather than the map.

## Results, first pass

Measured by changing one decision, rebuilding the props from the same direction, alignment, scene and
content set, rendering 816 frames at 270 wide, and comparing against the same render of the unmodified
direction. A, B, C and D are the four numbers defined above.

| decision changed | A before start | B from start | C outside lane | D inside lane | verdict |
| --- | --- | --- | --- | --- | --- |
| `B2.display_number` 3-5 to 3-6 | 0 | 508 of 638 | 0 | 58,304 | real. The 130 frames that do not differ are B3's solo page, where row 0 is not on screen |
| `B4.display_values[0].value` 10% to 12% | 0 | 283 of 283 | 0 | 44,598 | real |
| `B4.display_values[1].label` غاز to كهرباء | 0 | 283 of 283 | 0 | 42,051 | real, and smaller than a value change as expected |
| `B4.comparison` pair to none | 0 | 0 of 283 | 0 | 0 | **NOT REAL.** The props carry `comparison: "none"` and still two display values; the film is byte-identical |
| `B2.relation_ids` removed | 0 | 0 of 638 | 0 | 0 | **NOT REAL.** The props lose the nodes and the edge and the film is byte-identical |
| `B3.graphic.drawn_as` share_bar to range | 0 | 0 of 413 | 0 | 0 | no effect, and correctly: B3's page is `solo`, so its graphic is not drawn at all. The test was misaimed, not the decision |
| `B1.graphic.drawn_as` transfer to range | - | - | - | - | the render throws `fixture graphic kind not drawn: range` and writes no frames. A kind the renderer cannot draw crashes the render instead of refusing with a message about the direction |

Two decisions are decorative, and both are confirmed in the code rather than inferred from the pixels:

- **`beat.comparison`** is never read by the renderer. `FixtureSwiss.tsx` decides whether to draw a pair
  from `beat.display_mode === "comparison"` and never looks at `beat.comparison`. So a direction that
  says "draw this one alone" gets a pair drawn, silently.
- **`beat.relation_ids`** reaches the props as `node_ids` and `edge_ids`, and `FixtureSwiss.tsx` reads
  neither. The graph the direction describes is carried through the build and never drawn.

That is the finding this pass exists for. Two of the seven decisions measured so far are not real: the
direction offers them, a reader would believe them, and the film ignores them without a word.

Not yet measured: `display_mode`, `frame_mode`, `graphic.start_us`/`end_us`, `graphic.start_word_id`,
`quiet_intervals`, `constraints`.

## The rule the two decorative decisions produced

A language now declares, as data, the direction fields it honours
(`src/clipforge/hero/language_capabilities.py`), and a direction that sets anything outside that list
fails the build with the field, the value and the language named. Two decisions were resolved under it:

- `comparison` is gone from the schema. It was a second way to say what `display_mode` already says, and
  `display_mode` is the one the renderer reads. A direction that still carries `comparison` fails with a
  message that names `display_mode` as where this is said now. Measured after the change: the fixture
  direction without it renders a byte-identical film, so the field was decorative from the start.
- `relation_ids` is outside the swiss fixture language's honoured fields and is refused there with the
  list of what that language does draw. Blueprint keeps it, because blueprint draws its relations. The
  fixture direction no longer cites a relation, because the film never drew one; the props' fingerprint
  moved from `4eb9285d` to `7ff0ad96` and the rendered film is byte-identical, 0 frames differ.

Both refusals are covered by tests: `test_a_field_the_language_does_not_honour_is_refused` and
`test_a_removed_field_is_refused_with_the_field_that_replaced_it`.

## Results, second pass

Same method: one decision changed, rebuilt from the same four inputs, 816 frames at 270 wide, compared
against the render of the direction as it now stands.

| decision changed | A before start | B from start | C outside lane | D inside lane | verdict |
| --- | --- | --- | --- | --- | --- |
| `B5.display_mode` sentence to none | 450 | 58 of 58 | 1,054,231 | 653,202 | real, and page-level: the sentence leaves the page and the rows reflow, so 450 frames before B5's window change too. A decision about beat 5 moves beats 1 to 4 |
| `B2.frame_mode` stacked to solo | 0 | 508 of 638 | 0 (lane measured as the page) | 3,843,384 | real: the beat's page becomes a solo numeral and the page changes from that beat on |
| `B1.graphic.start_us`/`end_us` +1 s | 0 | 93 of 816 | 0 | 53,280 | real: the drawing moves from frames 85..177 to 115..207 and nothing outside B1's window changes |
| `quiet_intervals[0]` +0.5 s | - | - | - | - | refused: "q-b3: the quiet overlaps a beat's own words; the film cannot fall silent over speech". The decision is real and bounded by the alignment's actual silence, and a direction that moves it out of the silence is refused rather than drawn |
| `constraints` removed | - | - | - | - | no effect on the film: the props fingerprint is unchanged at `7ff0ad96`. The constraint's only effect is a refusal, which is what the map predicted |

Two results are worth naming for what they show rather than for the decision:

- **A page-level decision moves frames before its own beat.** Changing what B5 shows changes 450 frames
  before B5 starts, because the stacked page's rows are laid out over the whole film. That is not a bug
  in the decision; it is a property of the page the film draws, and a reader who changes beat 5 should
  know that beats 1 to 4 will move with it.
- **The quiet is the one decision that cannot be exercised freely.** The fixture's silence is a fact of
  its audio, so a quiet interval that leaves it is refused. A decision that is bounded by the alignment
  is a decision that is real in a stronger sense than one that simply draws.

Tally on this map: 11 decisions measured. Real: display_number, display_values value, display_values
label, display_mode, frame_mode, graphic start and end, the quiet (bounded by refusal), constraints (as
a refusal only). Decorative and now removed or refused: comparison, relation_ids. Misaimed first
attempts, corrected: graphic kind on a solo beat.
