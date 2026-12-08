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
| `obstacle_clearance` (new) | a caption closer than 72 px to a block, a leader or a glyph | yes - swiss at 27.6 / 29 / 29 px, measured today, previously reported and unjudged |
| `void_band` | an empty band inside the drawing taller than 10 percent of the band | not for an artwork language - the iso frame held a 60 percent empty bottom third for hours and this never fired, because the band ends where the caption region begins |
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
3. The 72 px clearance floor is judged for every language.

The rest of the list stays as it is: each row above names a frame that would fail it, and the ones
that have not failed yet are the ones whose failure needs a language that does not exist in the set
today (a masthead with no zone, a reversed range), or a layout that has not been attempted.
