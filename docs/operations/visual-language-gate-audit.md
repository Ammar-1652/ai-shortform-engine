# Gate audit: what each measure would look like if it failed

Every figure the visual-language measure reports, with the frame that would fail it and whether it
has ever failed here. A measure that cannot fail while the layout is derived from the thing it
measures is decoration: it either gets a real formulation or it goes.

Written 2026-12-09 at commit 1430f9e, after `union_fill` was found to be a tautology: it is the
union of the drawn elements' boxes against the band the drawing was fitted to, so a drawing fitted
to a band fills that band by construction. It reported 0.939 on a frame with 532 empty rows.

## Judged measures

| measure (violation kind) | a failing frame looks like | has it failed here? |
| --- | --- | --- |
| `region` | caption ink outside the box its layout declared: a word past the right margin, a line below the reserved band | yes - the iso label ran past the frame on the spacing set (`f8600dd`), and the caption overflow was measured before the label wrap |
| `obstacle` | a caption painted over a block, a leader or a glyph | yes - the keynote caption drew over the block faces in the later frames (recorded in `Keynote.tsx`) |
| `label_collision` | a label on another label or on the artwork | yes - and it also found a dimension callout that carried no `data-label`, so the sweep never saw it until the subject was registered |
| `headline_collision` | a headline landing on the first row of cards | yes - the iso headline zone exists because of it |
| `no_headline_zone` | a language paints a masthead but declares no headline zone, so its band top is a default it did not choose | no - needs a language that paints a masthead without declaring the zone |
| `numeral_disagreement` | a callout whose numerals are not the numerals its label states | yes - 916 violations in a film that had already been reported clean |
| `numeral_order` | a range written `20-40` that paints as `40-20` for the reading direction | no |
| `no_union`, `no_leaders`, `no_captions` | the composition reports nothing to measure: an empty render, a crashed component, a language that paints no subject | yes - all three at once on `bbba1f0`, when a throw during the entrance killed the render and the report came back with no drawn scene |
| `union_overflow` | artwork outside the band it was fitted to, usually by a stroke | yes - 9 px, then 2 px, on the last block's face at `2d9d7c7`, until the band was fitted 20 px short of its foot |
| `unequal_leaders` | leaders of different lengths, so the eye cannot read them as one set | no |
| `obstacle_clearance` | a caption closer to a distinct element than the cap height of the smaller of the two types, hard minimum 20 px | yes - swiss at 27.6 / 29 / 29 px against a 32 px cap height, fixed by moving its band top to 894 and its row padding to 37; now 34 / 34 / 34 |
| `frame_margin` (new) | a text box inside 72 px of a frame edge, margin furniture excluded | **proven on a film at frame 63.** The plant (pictogram caption column right 96 to 40) produced exactly one violation of this kind: "frame 63, id text-right, a text box sits 40 px from the right frame edge, inside the 72 px frame margin". The other 858 violations in that run were `region`, the statement overflowing its declared region by 56 px on the right, which is the edit's expected side effect and also shows the region gate is live. Reverted, same run: 0 violations, edges 114.7 / 442 / 96 / 99.5, floor 21, clearance 72. Until that run it sat **logic-proven, film-unproven** through a whole night of green reports: `frame-margin.test.mjs` showed a 40 px right edge producing one violation naming its frame (312) and 72.0 exactly passing, while this box could not launch a browser (15516 zombies against a 15672 process limit). The history line stays because the useful part of the record is how long it stood unproven while everything else was green |
| `void_band` | an empty band inside the drawing wider than the limit its own language declares, in px | **yes, on a film, 9 December.** iso heat-pump drew a 147 px strip between two stations and the language declared 100: "an empty band 147 px tall between y 1052 and 1199, over the 100 px the language declares between its own elements" (05:42). Restoring the declaration to 160 on the same film returned 0 violations (05:43). The rule it replaced - 10 percent of the band - never fired on the iso frame that held a 60 percent empty bottom third, and it fired on the staircase step itself, which is the design |
| `no_void_limit` | a composition that publishes no limit on the air between its own elements | no - needs a language that renders without the declaration; until 9 December the absence would have been silent, because the rule was a share of the band computed by the harness alone |
| `swiss_column`, `swiss_no_column` | statement rows not sharing one column | no |
| `swiss_row_crossing` | statement ink crossing its own rule or the next one | no |
| `swiss_numeral_baseline`, `swiss_no_numeral` | the numeral block ending inside the headline zone or the first rule | no |
| `swiss_text_fill` | a statement row whose ink covers less than half its column | no |
| `no_swiss_band`, `no_swiss_union` | swiss declares no statement rows, or paints no ink on the settled frame | no |

## Figures that are reported and not judged

| figure | what it actually says | verdict |
| --- | --- | --- |
| `union_fill` | the union of the drawn elements' boxes against the fitted band | tautology. A drawing fitted to a band fills the band. Renamed `band_box_fill`, and a screenshot ink measure over the whole frame replaces it as the coverage claim |
| `swiss_fill` | ink height against the statement band, 0.85 floor | real, and it is the only fill figure for that language, but the floor is a diagnostic: the violations come from the four swiss checks |
| `min_obstacle_clearance` | the closest a caption came to any obstacle | was unjudged until the 72 px floor landed |
| `settled_void` | the largest empty band on the settled frame | judged for artwork only, through `void_band`, and blind below the band |
| `leader_length_spread` | the range of leader lengths | judged, through `unequal_leaders`, at 2 px |
| `obstacles_measured`, `captions_measured`, `frames_measured` | how much was measured at all | these are the anti-decoration figures: a zero here is a violation, which is how `no_union`, `no_leaders` and `no_captions` work |

## What this changes

1. `union_fill` becomes `band_box_fill`, named for what it measures, and its band travels with it in
   the report.
2. A screenshot ink measure over the whole 1080 x 1920 frame, at a frame that carries a caption,
   replaces it as the coverage claim: lowest inked row, and the share of the bottom third that
   carries ink. That is the measure that would have failed the iso frame with 532 empty rows.
3. Clearance is judged in two tiers, and the tiers are derived rather than chosen. The first floor
   was 72 px everywhere, which is the frame margin applied to a gap inside the page: a category
   error, and it made a 306 px swiss row impossible to compose (three rows would have needed 1051 px
   in a 918 px band). The frame margin stays 72 px and structural; the separation between two
   distinct elements is the cap height of the smaller of the two types, with a 20 px hard minimum.

The rest of the list stays as it is: each row above names a frame that would fail it, and the ones
that have not failed yet are the ones whose failure needs a language that does not exist in the set
today (a masthead with no zone, a reversed range), or a layout that has not been attempted.

## The two clearance tiers, as they stand after 9 December

**Frame margin: 72 px, every language, structural.** Read from the text boxes (caption ink rects and
label boxes), per frame, worst value per edge, with declared margin furniture excluded. The swiss
counter column is furniture by the component's own words, "The one signal-colour element: a counter
column in the right margin", so it is a documented exception carried on
`data-margin-furniture="counter"` rather than a violation. Tightest text-box edge per language,
left / top / right / bottom: iso 86.3 / 227.4 / 84 / 140.8; blueprint 141 / 654.5 / 120 / 235.2;
swiss 72 / 915 / 72 / 153.8; dark-keynote 106.2 / 1502 / 96 / 183; pictogram 114.7 / 442 / 96 /
99.5; whiteboard 93.2 / 548 / 84 / 95.2. A layout that ends on its margin is compliant: 72.0 is the
declared margin, not a violation.

**Separation between two distinct elements: the cap height of the smaller of the two types**, read
from the type the language actually draws (canvas ascent of H, or of alif in Arabic, at the
element's computed font), with a hard minimum of 20 px so a language with tiny type cannot argue its
way to zero. A hairline or a glyph box draws no type and contributes no cap height; reading an
inherited font-size on a textless div as one put a 12 px floor on a 32 px caption and passed a film
that should have failed.

**A meta line may not set the floor going forward.** The pair is the structural neighbour; where that
neighbour is the caption, the caption's cap height is the floor. The two rows measured before this
rule keep their verdicts and are recorded with the caption pairing beside the meta floor, so the pass
visibly does not rest on a meta line:

| language | pair measured | floor | clearance | against the caption's own cap height |
| --- | --- | --- | --- | --- |
| blueprint | statement vs label-meta | 20 px (meta cap 20) | 52.8 px | 23.8 px daylight against 29 |
| dark-keynote | statement vs card-meta | 20 px (meta cap 12) | 81 px | 52 px daylight against 29 |

## The film measurements of 9 December

**Swiss, re-measured against the corrected declaration.** 0 violations; clearances 34 / 34 / 34
against floors 32 / 31 / 31. The `frame_ink` probe used band top 894 and height 318, which is
`captionRegions[0]` from the 294 declaration, so the `11e8b71` props fix measures the band the film
draws rather than a band it declares on its own. DOM text edges left 72.0, top 915, right 72.0,
bottom 153.8; `bottom_third_share` 0.764; `caption_band_share` 0.86.

**Both figures were measured at `4b3d922`.** Between that commit and this one the render path did
not change: no language component, no props builder and no renderer script was touched, and the two
files that were, `tokens.ts` and `scene.ts`, gained `quantityInk` and `quantityText` as exports with
no call site, so the drawn output is identical. Checked with `git diff --stat 4b3d922..HEAD --
apps/renderer/src/languages scripts/build_visual_language_props.py apps/renderer/scripts`, which
lists only the two test files, those two additive exports and the frame-margin test conversion. They
are therefore recorded against `4b3d922` with the render path unchanged since, not presented as
measurements of this commit.

## Recorded rejections

**One quantity hex for all six languages.** `#CC6A22` topped out at 3.06:1 (swiss 3.06, blueprint
3.07), the large-text threshold, and it survives only if every language is then forced to draw the
value at display size: a composition rule invented to rescue a colour. Rejected in favour of one hue
at two lightnesses, `#602D0B` on light grounds (9.21:1 at worst, 37 deltaE from every light-ground
ink and signal) and `#EBAD84` on dark grounds (blueprint 5.88, 32.8 deltaE from blueprint's gold
signal). `tokens.test.ts` holds the hue, both floors, the distinctness, and the rejected hex as a
failing fact so it cannot return as a simplification.

**The single quantity ink also collided with a language accent.** The first light ink, `#A2511A`,
sat 15 deltaE from iso's signal `#C4661F`, so a value drawn in the quantity ink on iso would have
read as iso's own accent, which is what the two-ink decision exists to prevent. The distinctness
test caught it before any film used the colour.

## The value line

No component printed a value before this round. Four languages used a quantity only to scale
geometry (iso block height, blueprint bar and comparison, pictogram icon count, whiteboard bar),
swiss and keynote never read one, and `scene.ts` has said since the scene contract was written that
`unit_ar` exists because "the annotation prints this, never the English unit" while no annotation
printed it. A bar whose length encodes 47.3 and never prints 47.3 is the decorative-encoding defect
in its plainest form: the value has to be readable as a value, and the ink is what marks it as one.

**The rule, once for all six.** The value line states the scene's headline quantity, the one the
film's claim turns on. Where the headline is a comparison, the line states both sides with their
scope, because the comparison is the quantity rather than two values competing for one line.
Supporting shares never get the value line: a line reading 0.5 would print the least interesting
number in the film at the largest size in the film. The number leaves the prose label, so it appears
once, in the value line. The ink is `quantityInk(language)`: `#602D0B` on a light ground, `#EBAD84`
on a dark one, never the language's own accent.

**Where the line sits.** Inside the element that already carries the claim: the label hull for iso,
blueprint, pictogram and whiteboard, the card for dark-keynote, and the third statement row for
swiss. The line takes its space from slack, never from the type size and never from the separation
floor. A language where it does not fit comes back with numbers rather than a smaller font.

**Swiss: the third statement row.** The band keeps three rows of 318 px, two statements and one
value, so swiss keeps its grammar; what it loses is one statement, and that is the price of the film
stating its own number. At the language's headline size of 96 px the line box is 103.68 px, and with
the row's 37 px top padding it uses 140.68 px and leaves 177.3 px. The display size of 320 px is not
available: its 345.6 px box does not fit a 318 px row.

**The tightest figure in the change.** A comparison in swiss's third row leaves 39.72 px of air above
and below the value block against the 32 px caption cap height the separation rule uses, which is
7.7 px of margin. Every other placement in the change clears its floor by more. It is named here
rather than left for a reader to derive, because a comparison row is the one case where the value
line is two rows instead of one and the case most likely to go wrong at a different type size.

**The unit string, checked by code point.** `efficiency.quantity.unit_ar` was reported as reading
أضلاع where it must read أضعاف. It reads أضعاف: U+0623 U+0636 U+0639 U+0627 U+0641, in composed NFC
form (U+0623, not U+0627 U+0654), equal to the expected sequence both as written and after NFD, with
no presentation forms (U+FB50-FDFF, U+FE70-FEFF) and no Arabic-Indic digits anywhere in the three
content sets. A literal `rg` cannot settle this class of question because a decomposed hamza or a
presentation form is visually identical and matches nothing, so the check is the code points, and
the guard is `test_every_number_in_the_prose_is_isolated` plus the schema's own round trip. The
report was a transcription error and nothing was changed.

**Rejected: a display figure in the masthead slack.** The masthead zone (600 to 894) holds 87 px
that is not one gap. The masthead's own box starts at 670.67 and its two lines at 96 px and line
height 1.08 are 207.36 px, so 70.67 px of the slack sits above the masthead and 15.97 px sits
between its ink bottom and the zone bottom. A value line at the body size of 44 px is a 61.6 px box
and needs the 32 px caption cap height as separation, so 93.6 px of contiguous slack, and the
largest contiguous slack in the zone is 70.67 px. It would fit only at note size 26 px (36.4 px box,
19 px cap, 55.4 px needed), which is smaller than the language's own body type and spends the type
budget the rule forbids.

**Open.** A comparison cannot yet be stated as one value line in the film's language: the contract
carries both numbers (`value`, `value_second`) and the Arabic unit, but the sides are named only in
the English `comparison` string ("spaced versus massed"). The air distribution in swiss's third row
is undecided and cannot be settled from numbers: a top-aligned 96 px line leaves 177.3 px of void,
which is the empty-lower-third shape this round exists to remove. Both need a decision and a still.

## Where the value line sits, per language (pending decisions)

The invariant carries across the six languages; the geometry does not. The line sits inside the
element that already carries the claim, it is drawn in the quantity ink, the number leaves the prose,
and it is drawn only at a size its language declares (`assertDeclaredSize`). What each language has
for that element is different, and copying swiss's third row into the other five would be the
fixed-artwork defect wearing a new hat.

Every figure below is arithmetic on the constants the components declare. No render was made on this
box: film rendering is dead here (15,516 zombie chrome processes against a hard 15,672 process
limit, `unshare` refused), so nothing in this section is a measurement except pictogram's 199 px,
which the component already carries from a settled frame.

**Inline unit, not stacked.** A stacked unit costs 31.2 px in every language and reads as a stray
fragment under the figure. Inline at note size on the value's own baseline costs nothing beyond the
value's line box, because the box already contains it. Heights: 96 px value 103.68 (was 134.88),
92 px 99.36 (was 130.56), 88 px 95.04 (was 126.24), 84 px 90.72 (was 124.32), 46 px 49.68 (was
83.28), 44 px 47.52 (was 78.72), 42 px 45.36 (was 76.56). A comparison is two of those rows.

| language | element that carries the claim | the line's size | space used | air above / below |
| --- | --- | --- | --- | --- |
| swiss-motion | third statement row, 318 px, 1530-1848 | headline 96 | 207.36 (comparison) | 110.64 total, 55.32 each side |
| iso-infographic | caption region above the foot caption, never below it | body 46 | 49.68 | 40 to the caption; 71.92-177.52 above, by caption length |
| blueprint | label band first, then above the caption | body 42 | 45.36 single, 90.72 comparison | label route: plates lose 28.68-32.36 each; caption route: 40 each side, void below 251.78-297.14 |
| pictogram-motion | label under the glyph, below the measured 199 px | body 42 | 45.36 | the 72 px caption floor holds; row pitch 383 to 360.32 (3 rows) |
| whiteboard | card label box, 105.2 px usable | body 44 | 47.52 | one-line label fits with 12.08; two-line label overflows by 33.52 |
| dark-keynote | the card's claim block, 312 px, centred | body 44 | 47.52 | 62.57 each side for a two-line label, 40.81 for three, 19.05 for four (refuses) |

**The freed prose, counted.** The number leaving the label returns space only where the label wraps
to fewer lines. In blueprint, whose label band is a function of the line count
(`labelBandFor = 12 + 38 x lines` at 15 characters a line), the GPS label goes from 19 to 16
characters and stays on two lines, the heat-pump label from 27 to 23 and stays on two, and the
spacing label from 53 to 38 and drops from four lines to three, freeing 38 px of band. So the freed
prose pays 38 px of a 102.72 px need in the one set where it pays at all, and nothing in the other
two. It closes the gap outright for the spacing set and not for GPS or heat-pump, whose labels were
never long enough to wrap to three lines.

**Blueprint's plate cost, restated.** Adding the value line to the claim row's band leaves
`(1248 - bands - 117) / 2` for each plate: 477.5 to 448.82 for a single value in the GPS or
heat-pump set, and 439.5 to 445.14 for the spacing comparison after its 38 px of freed band. The
160 px floor is not breached, so the language would accept it silently, which is why it is a decision
and not an implementation detail. The caption route costs the drawing nothing: the caption moves
down by the line's height plus the separation and stays inside the 382.5 px of void that was already
there.

**Two open items.** Whiteboard's card holds a one-line label and a value line with 12.08 px to spare
and overflows by 33.52 with a two-line label, and growing the card by that much puts the last row at
1550.56 against a caption at 1544. Whether the label wraps to one line cannot be settled by
arithmetic here: it needs the font, and the fonts are not on this box. Second, removing the number
from the GPS and heat-pump labels leaves a fragment that restates the unit ("ميكروثانية يوميا",
"أضعاف كفاءة غلاية الغاز"), so those labels need new words from the owner rather than a mechanical
deletion.

## The render isolation wrapper

The dead box was the harness. Every render leaks chrome children, PID 1 in the container does not
reap orphans, and a night of films ended with 15,516 zombies against a 15,672 process limit with no
browser able to start. `scripts/run-render-isolated.py` is the fix: a PID namespace per render would
be cleaner and is refused here (`unshare: unshare failed: Operation not permitted`), so the wrapper
sets `PR_SET_CHILD_SUBREAPER`, puts the render in its own process group, kills that group when the
render ends and reaps until no children remain. It stays outside the group so it survives the kill,
mirrors the render's death signal, and handles SIGTERM and SIGINT in a `finally` so a harness stop
does not leak either.

**Proven against a real render killed in flight, not only a stand-in.** On the clean box, under the
wrapper: chrome came up at 14 s, and at the kill there were 11 chrome processes and a node process
live. SIGTERM at 24 s, the wrapper exited 143, and afterwards chrome 0, crashpad 0, node 0, zombies 0,
no wrapper left, and no report file, which is how the kill is known to have landed mid-render rather
than before chrome started. The process count read 65 to 66 on that run; it was repeated rather than
explained away, and the repeat read 65 to 65 with a full process-list diff before and after showing
only kernel worker churn and the diff's own `ps`. Nothing chrome-related reparented to PID 1 and the
render left no zombies. The two bash zombies on that box come from its own process substitutions.

**The one figure not reproduced is the +1 on the first run.** The second run is the clean reading and
the first is recorded beside it rather than dropped, because a count that moved once and not again is
the same shape as a gate that passed by luck.

**The plant.** `tests/test_render_isolation.py` runs the producer without the wrapper first and
requires it to leave a live child; without that the wrapper test would pass against a wrapper that
did nothing. Measured here: plain producer 15,618 to 15,619 with the orphan surviving, the same
producer under the wrapper 15,619 to 15,619 with zero orphans, a tree that kills itself leaving zero
children and the wrapper exiting -9, and a SIGTERM to the wrapper leaving no child behind.

## What the gates learned on 9 December

Seven entries, each a defect a green report could not see, with the figure that made it visible.

**Measure the ink, not the boxes that contain it.** Boxes nest and ink does not, so a containment check
written over boxes passes on exactly the cases that break. The instances, in the order they landed: the
ink-in-box gate; a band that reserved line boxes rather than the ink they hold; pictogram's clamp, which
put the box at the band's top while the ink ran past its foot; label boxes inside the band while the
block that held them was not (pictogram spacing: labels inside, block 24.0 px past the band's top);
blueprint's value line drawn from 1458 to 1591.6 under a band ending at 1440, 151.6 px past the foot,
invisible to a row check because the row and the band disagreed by construction. The measure that
replaced each of them is the same one: the drawn rect of the element, against the region the
composition declared.

**The constant written twice.** iso's caption zone top lived as a literal in `Isometric.tsx` and again
in `CAPTION_REGIONS` in `scripts/build_visual_language_props.py`, and the two could drift without
either side noticing. Open: the zone top should be read from the ink in one shared helper.

**A silent clamp.** pictogram's block was clamped to the band's top, so every px of overflow landed at
the foot, where the caption zone begins: 808 violations reported as 2, and the 6 px past the top plus
31 px past the foot were never compared with each other. A clamp that hides overflow is worse than the
overflow, because the drawing still renders and only the numbers changed.

**The anchoring inversion.** `anchoredSide` read `flex-start` as "left" without inverting it for RTL, so
every Arabic film in the eighteen reported a block drawn at the right as hanging from the left: nine
films, one violation each, all of them the derivation and none of them the composition. Planted in both
directions, because a derivation that answers "right" for everything would be the same bug wearing the
fix. Its twin had the same shape from the other side: the harness recomputed flex-start instead of
observing the side from the ink against its row, so the two copies could only ever agree. Agreement
between copies is exactly what a bug shared by both copies produces.

**A declaration that cannot be contradicted is a comment.** Every per-language claim - anchor side,
value-line placement, band foot, caption zone, and now the air between elements - is checked against
drawn geometry with numbers attached, and planted in both directions in the run that shows it passing.
The caption-slack mode earned this one: it read as "by design" until the number said iso's ink sat 12.9
px below the band's foot against a 20 px floor.

**Layout that depends on the length of unrelated content.** iso's statement column was anchored at
`bottom: 160`, a fixed offset, with the value line above the caption in the same column, so the value
line's position was decided by how long the caption happened to be. On the spacing film's longest
caption its ink ran 39.9 px past the band's foot into the drawing (1400.1 against 1440); on the shorter
captions the same line sat 12.9 px below the foot, under the floor. One film, two findings - `block_fit`
50.8 px past the foot and `containment` 12.9 px under the floor - and one cause. The column is now
anchored to the foot of the region declared for it, less the descender the caption's ink draws below its
last line box (measured 19.2, declared 20), which puts the caption's ink inside its own region and gives
the value line the room its placement already promised. iso spacing re-measured clean at 05:35: 947
frames, 844 captions, 0 violations.

**A share of the band is a proxy.** The void rule was "an empty strip taller than 10 percent of the
band": a number about the frame rather than about the composition. It never fired on a frame that held a
60 percent empty bottom third, and on the heat-pump film it fired on iso's staircase step - 147 px
between two stations, identical between every pair of stations, because four stations in a 1248 px band
leave more air than five do. The limit now belongs to the language, in px, in `MAX_EMPTY_STRIP`
(`tokens.ts`), published by the composition as `data-max-empty-strip` and read off the render, with
`no_void_limit` a violation when a composition publishes none. The figures are a recorded baseline
and not a design intent, in the same sense as `band_box_fill`: the widest strip each language drew on a
settled frame of the eighteen films, with its film and frame named at the constant, rounded up to the
next 10 px (swiss 560 from 529, iso 160 from 147 on heat-pump frame 792, keynote 110 from 97, blueprint
100 from 91 on spacing frame 978, pictogram 90 from 78 on gps frame 533, whiteboard 40 from 35). So what
fires is a hole wider than the language has already drawn, which means the number cannot find a strip
that is too wide today, only one that gets wider. Two of the baselines are named at the constant as
composition questions rather than accepted because a film did it: swiss's 529 px, the same on all three
films and not judged by this check at all because a statement-row composition is not a drawing, and
iso's 147 px, which follows the station count and was checked against two other scenes (99 and 112). Planted in both directions: iso declaring 100 on the heat-pump film reported the
147 px strip at 05:42, and restoring 160 on the same film returned 0 violations at 05:43.

**A derivation that absorbs its input, and a refusal that names its numbers.** The three-line-label
question was answered by measurement rather than by reading the code, on synthetic fixtures built from
the blueprint spacing props with one label replaced:
- 72 characters (three-plus lines): clean. The label draws a 245 px box from 1043.4 to 1288.4 under a row
  of plates ending at 1031; the band grew from the text and the plates took 331 px. This is the positive
  case: the derivation spends the band it has on the label it was given.
- 158 characters (eleven lines): clean. The label draws 539 px from 749.4 to 1288.4, the plates shrank to
  184 px, still above the 160 px floor, and the strip between rows stayed at 91 px under the declared 100.
- 262 characters: the composition refuses, and the refusal now reaches the report with its numbers:
  "blueprint layout refused: 2 rows of 61+1045.63 px label bands and 117 px gaps leave 12 px for a plate
  in a 1248 px band; the minimum is 160", reported as `refused_layout` at 06:17. Before that fix the same
  fixture reported `no_union`, `no_leaders` and `no_captions` and not one number: the throw killed the
  render and the reason died with it. A round whose argument is that a measurement has to be able to fail
  usefully cannot leave its loudest failure silent, so the refusal is drawn as an empty frame carrying
  its own text and the harness reads it.

**Two rules that looked unattributed and are not.** The stills showed a gold horizontal rule low in the
pictogram frame and an orange rule under the whiteboard caption, and neither was named in the report.
Both are the languages' own marks: pictogram's is the closing mark of its text column, drawn under the
last line at the column's width (`Pictogram.tsx`, "the gold rule is the closing mark of the text column"),
and whiteboard's is the accent underline the caption's own span carries ("accent reserved for the
underline", `Whiteboard.tsx`). Recorded here because a still with an unexplained mark in it is exactly
where a defect hides, and the answer has to be a line of code rather than a shrug.

## Two more, found after this audit was written

Both were found by looking at a still, not by a check, and neither is the defect the still seemed
to show. They are here because the same shape will come back.

**The fit was applied to the container, not to the thing that draws.** Whiteboard fits each card's
glyph zone to the room the lettering leaves, and the fit was correct: it computed a rotated bounding
height, compared it with the zone and scaled by the ratio. Then it applied that scale to the div that
holds the drawing and handed the svg inside the unfitted width and height. The div was the right size
and the drawing painted outside it, so the comparison bar's ink ran 44 px below the box that had been
fitted for it and its bottom edge was drawn through the card's label. A box-based check saw two boxes
touching at an edge for 979 frames. The lesson is the one the ink gate keeps teaching from the other
side: a measurement is only as good as the element it is applied to, and a container is not a drawing.

**An animated element whose visibility doubles as its progress has no defined end state.** Keynote's
pointer glyph set its opacity to its entrance progress. Entrance progress reaches 1 and stays there,
and nothing else ever touched the opacity, so the pointer parked at the last position it was given and
sat in the settled frame of the film - on the middle card, in white, for the rest of the composition.
The defect is not that it was drawn; it is that the film had no way to say when it should stop being
drawn. An element that enters should carry its own exit, or the composition should be written so the
element's presence is a function of the frame rather than of how far into its entrance it got. No
check in this gate would notice the next one: the pointer was not a label, not a caption, not text, and
it collided with nothing the checks measure.
## The boxed insert: what it does, and where it stops

A visual language can now be given a box. Absent, it owns the frame as it always did; present, the
composition is laid out at its own 1080x1920 inside a viewport at that box and fitted by a uniform
scale, centred, with nothing cropped and nothing reflowed. The scale is published on the wrapper as
`data-language-scale`, so a report can state it instead of guessing.

What it does not do is make a small insert readable. A 936x1000 box in a 1080x1920 frame fits at
0.5208, and every type size in the composition is then drawn at 52% of the size it was designed and
measured at. The geometry gates still pass at that size, because a uniform scale preserves every
clearance the layout was measured for - which is exactly why passing them proves nothing about
legibility. The type was not resized to compensate, and no language lays itself out for a box yet.

Open work, and a decision rather than a task: legible inserts need each language to lay out for the
box rather than be scaled into it, and that only makes sense once a smallest supported box size is
chosen. Until then, an insert at this scale is honest evidence that the box is honoured and that the
composition survives the reduction, and it is not evidence that a viewer can read it.

## A statement the source contradicts, left standing on purpose

demo-gps's third statement says a position "lands within a metre or two". The source that now
supports the set's other claims - NIST, How Do You Measure Your Location Using GPS? - puts it at
"within 4.9 meters (16 feet)", with the note that modern phones using additional signals and
post-processing can do better. The citation made the claim checkable and the check disagrees with it.

Two resolutions, and this document does not choose between them:

- restate the statement to the sourced figure, so the film says what its own source says; or
- find a source that supports metre-level accuracy - dual-frequency or post-processed receivers,
  which is what "modern phones with advanced electronics" means in the NIST sentence - and cite
  that instead, keeping the statement.

Until one of them is chosen, the statement is a known defect in the content set, not a rendering
defect, and no gate in this repository will catch it: every check here compares the film to its
scene, and none compares the scene to the world.

## A figure attributed to the wrong paper

The spacing film's first statement reads: "Cepeda et al.'s 2006 meta-analysis: 839 assessments in 317
experiments, the best gap 20-40% of the delay." The 20-40% figure is not in the 2006 paper.

What the 2006 paper says, in its conclusion (Psychological Bulletin 132(3), 354-380, p. 371): that
the optimal interstudy interval increases with the retention interval, that the ratio of the two
decreases as the retention interval grows, and, in the authors' own words, that "we cannot say with
certainty how long the ISI should be to optimize long-term retention". Read at
https://wixtedlab.ucsd.edu/publications/wixted/Cepeda_et_al_(2006).pdf.

The ratio is stated in the 2008 paper, in its abstract (Psychological Science 19(11), 1095-1102,
p. 1095): "when measured as a proportion of test delay, the optimal gap declined from about 20 to 40%
of a 1-week test delay to about 5 to 10% of a 1-year test delay". Read at
http://www.yorku.ca/ncepeda/publications/CVRWP2008.pdf.

The film's third statement already carries that figure with the right paper behind it. So the defect
is narrow and exact: statement 1 hands the 2008 ratio to the 2006 review, whose evidence list it
cites, and the scene's own note says in as many words that the ratio comes from the 2008 paper. The
content set contains both the right attribution and the wrong one, and the wrong one is the one the
caption reads first.

Named, not repaired: which figure the first statement should carry, and whether it should carry one
at all, is a content decision. The lesson for the gate is the one this round keeps relearning: a
scene can cite a real paper and still misattribute a number to it, and no check here compares a
statement's claim to the source behind it. That comparison is not automatable today, which is why it
belongs in this document rather than in a test.
## A figure written from memory, under a fixture that called itself source-grounded

While building the integration fixture I wrote a spoken sentence into it - "the best gap between two
sessions was about ten to twenty percent of the delay" - from memory, and it would have shipped
underneath a fixture whose whole purpose was to demonstrate that claims are grounded in sources. Ten
to twenty percent is in neither Cepeda paper. The 2006 review states no ratio at all and the 2008
paper states 20 to 40% of a one-week delay falling to 5 to 10% of a year.

It was caught because the same sentence was compared against a film caption and the two disagreed,
and one of them had to be wrong. That is the entire mechanism, and it is not a check: two artefacts
that happened to state the same fact disagreed, and a person looked.

This belongs in the same class as the seven gates that passed while the artwork was wrong. A number
written from memory and a check that measures the wrong box are the same mistake at different ends of
the pipeline: something asserted confidently, verified against nothing, and then repeated by every
artefact downstream. The remedy here was to regenerate the speech from a sentence that quotes the
paper's abstract, and to record in the fixture's TimeMap which sentence changed and why.

## What a claim-versus-source check could and could not do

This round found three ways a scene can be grounded in appearance and wrong in fact: a source with no
locator (now refused by the schema), a statement whose source does not support it (the 20-40% ratio
attributed to the 2006 review), and a statement whose source contradicts it (4.9 metres against "a
metre or two"). None of them is caught by anything in this repository, and no check was built this
round: it is scope, not a task.

What such a check could do, honestly:

- Require, per statement, the passage the statement rests on - a quoted span and its locator - so the
  evidence is a quotation rather than an index into a list. That is a contract change, and it is
  mechanical: a statement without a quotation is refused, the way a source without a locator now is.
- Compare the numbers. A statement that carries a quantity can be checked against the numbers in its
  own quoted passage: 4.9 against "a metre or two" is a mismatch a machine can see, and so is 20-40%
  attributed to a passage that contains no percentage. This catches a whole class - wrong figure,
  wrong attribution - without understanding anything.
- Refuse a quantity whose passage contains no number at all, which is exactly the 2006 case.

What it could not do:

- It cannot tell whether a quotation is used in good faith. A paper that says "spacing does not always
  help" can be quoted accurately and cited to support the opposite.
- It cannot check that the quotation exists in the source unless something fetches the source, and
  fetching is the one step that cannot be guaranteed: links rot, papers sit behind paywalls, and the
  repository has no network contract for research at render time. A check that trusts a stored
  quotation verifies only that the quotation is stable, not that it is real.
- It cannot judge whether the source is any good, whether it is current, or whether the statement
  over-reaches what the paper measured. That judgement stays with a person, and the honest version of
  the check says so in its own report rather than implying the claim is now verified.

The narrow, buildable version is therefore: every statement carries a quoted passage and a locator,
every number in the statement appears in the passage, and the report states plainly that this proves
attribution and arithmetic and nothing about truth.

## What the transcript contract now permits, and what a constructed transcript is not

The transcript contract gains exactly one new engine value, `constructed`. It exists so an
integration fixture can carry a transcript that a program authored from a TimeMap, without any
document claiming that an ASR engine produced it.

What it permits: a `Transcript` whose `engine` is `constructed`, carrying a construction block -
the TimeMap file's sha256, the construction rule, the sample rate, each segment's measured span and
the word count - and carrying no engine identity at all. Every ASR identity field is forbidden, not
left null: a null field is a slot that invites someone to fill it. A validator refuses evidence that
disagrees with the segments, and refuses construction evidence on any other engine. The transcript
sidecar mirrors the same split, and a sidecar written before this change carries no `engine` key,
defaults to `faster-whisper` and validates unchanged.

What it is not: a fixture's alignment is authored, not measured. No engine listened to the audio,
no model chose a word boundary, and no detected language exists to read. A reader can recompute the
evidence block from the fixture's own files, and that is all the block claims.

Consumers decide, rather than falling through:

- Hero forced alignment refuses a constructed transcript with a reason and the TimeMap digest,
  because it selects its acoustic model from the transcript's detected language and no engine
  detected one. It proceeds only when the caller declares the language explicitly.
- Candidate mining accepts it: it reads words and the declared spans, and asserts nothing about how
  they were measured.
- `transcript show` labels it constructed instead of printing a language.
- `transcript verify` reports it in words: "CONSTRUCTED, not transcribed ... the alignment is
  authored, not measured by any engine."
- The transcription cache never treats a constructed sidecar as a hit, so a constructed transcript
  can never be reused as if it were a transcription result.
- A constructed transcript's producing job must be kind `transcript`; a job claiming `transcribe`
  fails, because that is a claim that an engine ran.

Proved three ways on the fixture: verify passes and says constructed; the same transcript with
`detected_language` planted fails with that field named; and a real faster-whisper transcript,
including a legacy sidecar with no `engine` key, still validates untouched.

### The consumer list, so the next reader knows where this stops

- **Refused: hero forced alignment.** `hero/service.py::_select_aligner` raises
  `ConstructedTranscriptRefused` with the TimeMap digest and the reason: alignment chooses its
  acoustic model from the transcript's detected language, and no engine detected one here. It
  proceeds only when the caller declares the language, and then the language is declared, not
  detected.
- **Accepted: candidate mining** (`candidates/inputs.py`). It reads the words and the spans the
  transcript declares and records the transcript file's own digest. Nothing in candidate planning
  asserts that a model measured those spans.
- **Accepted: `transcript show`.** Display only, and it prints a `provenance: CONSTRUCTED from a
  TimeMap, not transcribed` line in place of a language.
- **Accepted: `transcript verify`.** Reports the constructed evidence in words and passes.
- **Accepted, and deliberately never a hit: the transcription cache.** A constructed sidecar cannot
  satisfy `cache_identity_matches`, so a constructed transcript can never be reused as if it were a
  transcription result.
- **Accepted: transcript job verification** (`jobs/service.py`). A constructed transcript's
  producing job must be kind `transcript`; a job claiming `transcribe` fails, because that claims an
  engine ran.
- **Not affected: hero integrity** (`hero/integrity.py`). It compares the hero manifest's own
  `asr_audio_sha256` to the current ASR audio, not to the transcript, so it reads no transcript
  identity at all.

### One place the fixture's provenance differs beyond the transcript

The fixture path **declares** its language (English) and does not detect it. That declaration is
recorded as declared in the receipt a reader sees, not only in the code path that passes it. If a
later stage of the fixture turns out to need a detected language rather than a declared one, that
stage stops and is reported; planting a `detected_language` to get past it is exactly the failure
the second proof exists to catch.

## Where the human-reviewer boundary is actually enforced

`reviewer_role` is a label on a stored decision. These are the checks behind it, so the next reader
knows which of them a role name actually has to pass.

- `src/clipforge/review/final_gate.py:164` - `approval_code` returns `final_approval_required` when
  `review.reviewer_role != "human_reviewer"`. An operator-role approval cannot satisfy final delivery
  approval, whatever its decision says.
- `src/clipforge/schemas/operator.py:23` - an operator entry whose `execution` is `human_decision`
  must be owned by `human_reviewer`; the record fails validation otherwise.
- `src/clipforge/storage/migrations.py:641-642` - `reviews.reviewer_role` carries a CHECK constraint
  limiting it to `codex_operator` or `human_reviewer`.
- `src/clipforge/review/doctor.py:35` - reports that `human_reviewer` is required for final playback
  approval.
- `src/clipforge/hero/selection.py::approved_candidates` - does **not** check the role: any approved
  decision builds a Hero draft. That is the draft path, and a draft is not delivery; the human
  boundary sits at the final gate above. `review_digest` (same file) folds `reviewer_role` into the
  digest for non-human reviews, so an operator approval cannot be substituted where a digest is
  compared.

So the boundary is enforced in code where delivery happens, not only declared. The place it is not
checked is draft construction, by design, and a draft carries no delivery claim.

## The advanced plan needs an alignment artifact, not the transcript's declared spans

Asked and answered by reading the code, not by trying it: the plan stage cannot consume word spans
the transcript declares.

- `hero/advanced_service.py:979` reads `<hero run>/candidates/<candidate_id>/alignment.json` as a
  `ForcedAlignmentDocument` and hash-matches it to the Hero draft.
- `hero/advanced_service.py:987-988` refuses any word whose `alignment_quality` is not `forced`:
  "advanced Hero refuses provisional timing".
- `schemas/hero.py:72,179` types that field as `Literal["forced"]`, so the contract cannot express a
  declared span as an alignment at all.
- `hero/service.py:392` says the same on the Hero plan path.
- `hero align` is what writes that file (`hero/service.py:457-488`), and it needs the alignment model.
  `hero/align_worker.py:65-70` sets `HF_HUB_OFFLINE`, `TRANSFORMERS_OFFLINE` and
  `HF_DATASETS_OFFLINE` whenever downloads are not allowed, which is this campaign's policy.

So a fixture whose word timings are authored cannot reach an advanced plan without either an
alignment model or a second constructed-artifact contract for alignments. The second is not built:
it would be a new contract, and that is the owner's decision, not a worker's.

## A harness that can lose a film to the machine

On 2026-12-09 the eighteen-film pass at `7b6ad09` reported three whiteboard films as unmeasured.
They had not failed as films. Each died at frame 503 with "Protocol error (Runtime.callFunctionOn):
Target closed", and the box was holding 669 leftover chrome processes with 0 MB available of about
2 GB: the renderer page was closed for it. The same three films measured clean once the stray
browsers were killed.

The failure mode is the dangerous part. The pass script's only symptom for this is a film that did
not measure, and a film that did not measure looks like a film that failed. One refactor that turned
"missing" into "no violations found" would report a film clean without having measured it, which is
the exact defect this round exists to remove, one layer further down.

`scripts/measure_visual_language_pass.sh` now refuses to start in that state. Before the first film
it reads available memory and counts live renderer processes, and if memory is under 700 MB or more
than 40 renderers are alive it exits 3 with the numbers and a sentence saying the failure would be a
fact about the machine, not about the film. Defunct processes are not counted: 669 of them were
sitting on the box and none of them held memory.

## The authorized route was broken for every film at HEAD, and the matrix could not see it

The authorized production route is the round's central rebuild: plan the immutable inputs, issue the
authorization, render with it in hand, verify the encoded file, write the output receipt. Running it
at `5ca1290` on the GPS swiss film stopped at the renderer with "composition renders 569 frames, the
authorization expects 182". The script derived the authorized length from the beat rule
(`required_film_frames`: one beat per node and statement plus a tail, 182 frames for this scene),
and since the reading schedule (section 11) a film is as long as its text needs, 569 frames here. No
film at HEAD could go through the authorized route.

The eighteen-film matrix never caught it because measuring a film and authorizing a film are two
different paths. The matrix drives the composition and reads its own duration; the route computes a
number from a rule that no longer describes the composition. A check can pass because it is not the
check anyone believes it is, which is the same class as the gates in this document that passed
because they measured the wrong box.

The renderer's refusal was the only thing between this defect and a set of authorizations that
describe nothing: a film authorized at 182 frames and rendered at 569 would have carried an
authorization for a film that does not exist. The refusal held; nothing else would have.

Fixed in `c0f3052`: a film whose captions follow the reading schedule takes its length from the
frame-by-frame preflight measurement of those exact props, a preflight that does not cover its own
composition is refused, the beat rule stays as the floor, and the renderer still refuses any film
whose duration differs from the authorization. Proof run: swiss-motion on the GPS set, planned 569
frames, authorized 2026-12-09 08:21:54 UTC, rendered 08:22:56 UTC, ffprobe 569 frames at 1080x1920.

## An authorization digest is only meaningful within the basis that produced it

The twelve authorizations issued on 8 December (`/tmp/film-run2-*`) record the film's direction as
a digest of the raw `direction.json`. The current production script digests the validated
`DirectionDocument`, which has gained default fields since `4591ab0` ("a visual-language direction
owns its semantic scene"). The same file therefore has two digests: for the spacing iso direction,
`33b6c069138d` on the raw file as recorded on 8 December and `2a2e0fd9fecb` on the validated model
now. Every authorization issued before the model changed referred to a digest of something else.

The rule: a superseded authorization is refused, never matched loosely, and the basis of the digest
is part of what an authorization records. The old authorizations are not reused. The new route
computes its own digests and issues fresh authorizations, and the pairing of each film to its direction
was re-established from the 8 December batch input and authorization on four independent checks
(recorded digest of the raw file, staged file hash, input fingerprint, direction id), with the
directory name excluded as evidence.

## Known duplicate: one home for each constant

`apps/renderer/src/languages/demo-scene.generated.json` and `demo-gps-scene.generated.json` have
identical content and the same `scene_sha256` (`d3d0a9826b...`, scene `visual-language-demo-gps-v1`).
One is a copy that nothing distinguishes. The package passes `demo-gps-scene.generated.json` and the
manifest names it. The duplicate is recorded to be collapsed, not collapsed now: deleting a file in
the middle of a package is how a manifest stops matching.

## A direction that binds identity, not intent

Found while writing the heatpump directions. The twelve direction documents in the delivered package
are one fixture re-saved with a new `direction_id`. Compared across all twelve
(`/tmp/film-run2-<set>-<language>/direction.json`): same three options `option-a/b/c`, same
`selected_option_id` `option-b`, every beat's `display_text` a placeholder (`point0 point1 point2
point3 point4`), one `visual_language` motion graphic whose parameters are byte-identical between
languages except the `visual_language` string, and an interval of `output_end_us = 8000000` (8 s) in
all twelve although the films run 17.8 s (534 frames) to 32.6 s (979 frames) at 30 fps. GPS and
spacing directions for the same language differ only in `direction_id` and `provenance`.

The production path never reads any of that. `scripts/production_render_visual_language.py` loads the
direction, takes `direction_id`, `canonical_digest(direction)` and `source_sha256` (:63, :97-:105), and
`visual_language_production.py` checks the direction only for identity (:173, :196). Nothing reads
`motion_graphics`, `beats`, `evidence` or `interval`.

So a receipt proves which direction document was in hand and that it did not change; it does not prove
the film follows that direction, because the direction states nothing to follow. The pairing is real
and hash-bound; the intent it binds is empty. This is the same class as the 182-vs-569 defect: an
authorization that describes nothing, passing a check that is not the check anyone believes it is.

Consequence for the heatpump set: six more directions written the same way would be the same fixture
with new ids. That satisfies the mechanism and proves nothing about the third content set, so the six
heatpump films stay unpaired and unrendered. A direction actually grounded in what the heatpump
content says cannot be written from what exists here: `save_direction_brief` validates a brief against
the promoted candidate's alignment words, time map and visual scenes
(`src/clipforge/hero/direction_service.py:282-345`), and the only promoted Advanced Hero plan on this
box is the GPS one (`/tmp/cf-ar/stack/.../plans/2dc59662-...`, source-1). A heatpump direction needs a
heatpump source promoted and planned first, which is the Hero route that returns `model_missing`.

What would fix it, for the next tranche: a direction whose beats and evidence are the content set's own
sentences, and a production check that refuses a direction whose graphic interval does not cover the
film it authorizes. Both are code, not judgement, and both are checkable the same way the rejection
test is.
