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
