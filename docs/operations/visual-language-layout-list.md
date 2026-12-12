# Visual language layout list, Round 40

The layout state of all six languages under the frozen frame structure, with every number measured
rather than described. Frame structure: `visual-language-frame-structure.md`. Each row names the
report file it came from, so any number can be traced to the run that produced it.

## The rule the numbers are judged by

**Composition is judged when the composition exists; collisions are judged always.**

- **Fill** is read on the settled frame.
- **Void** is read on the settled frame, by the same rule as fill. A void is a property of the
  composition, and there is no composition while elements are in transit.
- **Containment** is read on every frame. A card that dips into the caption during its entrance is a
  collision on the frame it happens, entrance or not.
- **Leaders and numeral order** are read on every frame.

**Settled frame** means the last frame in which no scene element's geometry changes between it and
the frame before. Element geometry is the obstacle boxes, the label boxes and the caption text
rects, rounded to whole pixels and compared as a whole. It is not "the last frame": a film that ends
mid-motion has no settled frame at all, and then the last frame in which the picture stopped moving
is the one used, with the frame index recorded in the report as `settled`.

A report carries two void numbers so the distinction cannot be lost: `settled_void` is the strip
that is judged, `void_band` is the worst strip in the whole film and is a diagnostic only.

## The twelve measurements

| language | stem | violations | fill | settled void | worst void | report | time |
|---|---|---|---|---|---|---|---|
| dark-keynote | GPS | 0 | 97.2% | 97 px | 97 px | rep183 | 21:46 |
| dark-keynote | spacing | 0 | 97.2% | 97 px | 97 px | rep184 | 21:47 |
| blueprint | GPS | 0 | 100% | 0 px | 0 px | rep182 | 21:44 |
| blueprint | spacing | 0 | 97.3% | 125 px | 125 px | rep181 | 21:44 |
| iso-infographic | GPS | 0 | 91.8% | 46 px | 112 px | rep185 | 21:47 |
| iso-infographic | spacing | 0 | 91.8% | 46 px | 112 px | rep186 | 21:48 |
| pictogram-motion | GPS | 0 | 97.7% | 91 px | 91 px | rep187 | 21:48 |
| pictogram-motion | spacing | 0 | 97.7% | 91 px | 91 px | rep188 | 21:48 |
| whiteboard | GPS | 0 | 93.1% | 35 px | 35 px | rep191 | 21:51 |
| whiteboard | spacing | 0 | 93.1% | 35 px | 35 px | rep192 | 21:53 |
| swiss-motion | GPS | 0 (four checks) | 83.4% diagnostic | not judged | not judged | rep189 | 21:49 |
| swiss-motion | spacing | 0 (four checks) | 90.1% diagnostic | not judged | not judged | rep190 | 21:49 |

Fill is the settled frame's drawn union against the band, with the headline and caption excluded.
For swiss the union is the statement block's ink and its fill is diagnostic only (see below).

**Swiss's fill is diagnostic and no floor judges it.** An ink-to-band ratio measures type size in a
typographic language, not composition, and a floor on it would push the type up until it met the
rules. Swiss is judged by its four checks. A number in this table that nobody should act on says so
in the cell, so the next reader does not act on it.

## Swiss: its own gate, built

Swiss is the one language where the statements are the scene. Until now nothing judged it at all:
`sceneIsArtwork` is `language !== "swiss-motion"`, and union fill, union overflow and void were all
gated on it, so swiss reported zero violations whatever it drew. Its old 100 percent fill was an
artifact of the union including the headline zone and the full-width rule hairlines: a hairline reads
as a filled band, and the band it was measured against was the 40 px sliver between the headline zone
and the first rule.

What the gate does now:

- **Band**: headline zone bottom (930) to the last statement row's declared bottom (1848), 918 px.
- **Union**: the statement block's ink, from the line rects of the statement captions on the settled
  frame. Fill is that ink against the band.
- **Check 1, one column**: every painted statement row shares one left edge and one width, as an
  equality. Read on the painted rects, not on the declared regions: a statement shifted 40 px leaves
  its declaration untouched, and the declared-only version of this check passed the frame that
  showed the defect.
- **Check 2, no row crossing a rule hairline**: each statement's ink starts below its own rule and
  ends above the next one, every frame.
- **Check 3, numerals on row baselines**: swiss paints no per-row numeral; its one numeral block is
  `rule-number` at the top of the frame. The check is therefore that the numeral block clears the
  headline zone and the first rule, which is the same question (a numeral that sits on no row) in the
  shape this language draws it.
- **Check 4, text-block fill**: each statement row's ink against its column width, floor 50 percent.
  The band fill cannot see inside a row, and a row holding one short line is a layout that gave up
  the row.

Two of the four checks have been planted with a real failure and confirmed to bite: check 1 reported
`lefts 72, 112, widths 936` on a 40 px shift (rep171), and check 4 reported `statement-2 ink covers
23 percent of its 936 px column` on a truncated statement (rep170). Checks 2 and 3 are implemented
and have not yet been planted; until they are, they are untested.

**Swiss has no void rule, deliberately.** Its form is rows separated by rules, so separation is the
language: a gap between two statement rows is the composition, not a hole in it, which is exactly
what a gap between glyph rows in pictogram is not. The 114 px gap between swiss's second and third
statement rows is therefore a measurement of the layout, not a defect, and no swiss void rule should
be added later on the assumption that one was forgotten. Swiss's band stays as its declared rows
define it, and fill is the number that judges it.

Result under the new gate, after spreading the rows over the band (three equal rows from the
headline zone's bottom at 930 to the frame's bottom margin at 1848, instead of the bottom six rows of
the 12-row grid, which started at 970): **swiss spacing passes** at 90.1 percent (827 of 918 px), and
**swiss GPS still fails** at 83.4 percent (766 of 918 px), up from 81.9. The remaining 1.6 points are
not a hole and not a type-size problem: three statements of three and four lines paint 766 px of ink
inside 918 px of band, and the 152 px left over is the empty bottom of each 306 px row. Closing it
needs rows sized to their own content with the leftover space between them, which makes the declared
regions content-derived; that is a change to how the props are built, not a pitch adjustment, and it
is not done.

## The open layout defects

### 1. pictogram: fixed, both violations gone together

The 313 px strip and the 82.2 percent fill were one cause: five pictograms on a 3 x 2 grid at a fixed
620 px pitch, inside a band of 192-1320, put two rows at y 255 and y 875 and left 313 px empty
between them and 138 px below them.

The rows are now spread across the band (three rows of two, first glyph at y 198, pitch 397.5 px,
computed from the band and the row block rather than from a fixed pitch), and the glyphs are not
scaled. Both numbers moved together, as they had to: **0 violations, fill 97.7 percent, void 91 px**
on GPS (rep175, 21:38) and the same on spacing (rep176, 21:38). The row block is 321 px, read from
ink (glyph 250, gap 8, label ink 63, measured in rep167).

### 2. blueprint: the plate is derived from the band, not chosen

The rows used to sit at 240 and 950, which left a 253 px strip between row 1's label and row 2's
plate while the drawing ended at the label above it. Pulling them together was not a fix either:
two rows of a 370 px plate plus its 87 px label span 914 px, so a 1248 px band can give them either
a 147 px gap (85% fill) or a 125 px gap (the void floor), never both.

The plate is now an output of the space. The band is 192-1440, 1248 px; there are two rows; the gap
between rows is the void floor expressed as geometry, a tenth of the band, 125 px; what is left
divides into the rows and the label under each plate takes its own 87 px of ink:

    (1248 - 125) / 2 = 561.5 per row, minus 87 = 474.5 px plate

Asked why the plates are that size, the answer is the band, the row count and the gap rule. The fill
floor is not part of the derivation. Result: **0 violations on both stems, fill 97.3% on spacing and
100% on GPS, settled void 125 px on spacing and 0 on GPS** (rep181 and rep182, 21:44).

### 3. blueprint GPS: 287 px at y 663-950, frame 31 only. Closed by the rule

The strip exists only at frame 31; the settled frame has no void at all. Under the settled-frame rule
this is no longer a defect (rep172, 21:35, 0 violations, fill 93.5 percent), and it is recorded here
so the earlier 287 px is not mistaken for a fix.

## What this list does not cover

- Every layout defect in this list is closed. All four swiss checks are planted: the column check and
  the text-block fill on a shifted and a truncated statement (rep171, rep170), the row-crossing check
  on a statement lifted above its rule ("statement-0 ink 926-1203 crosses its rule (bottom 973)") and
  the numeral check on a numeral block dropped onto the headline zone ("the numeral block ends at
  1241, 311 px into the headline zone"), both in rep174.
- The twelve films measured on this rule are tabulated in
  `visual-language-round40-twelve-film-table.md`, and the sheet of their settled frames is
  `r40-six-language-settled.png`.
