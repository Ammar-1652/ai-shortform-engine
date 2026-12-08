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
| dark-keynote | GPS | 0 | 97.2% | 97 px | 97 px | rep155 | 21:14 |
| dark-keynote | spacing | 0 | 97.2% | 97 px | 97 px | rep150 | 21:11 |
| blueprint | GPS | 0 | 93.5% | 0 px | 287 px | rep172 | 21:35 |
| blueprint | spacing | 1 (void_band) | 90.8% | 253 px | 253 px | rep173 | 21:35 |
| iso-infographic | GPS | 0 | 91.8% | 46 px | 112 px | rep145 | 21:06 |
| iso-infographic | spacing | 0 | 91.8% | 46 px | 112 px | rep163 | 21:29 |
| pictogram-motion | GPS | 2 (union_fill, void_band) | 82.2% | 313 px | 313 px | rep167 | 21:31 |
| pictogram-motion | spacing | 2 (union_fill, void_band) | 82.2% | 313 px | 313 px | rep166 | 21:29 |
| whiteboard | GPS | 0 | 93.1% | 35 px | 35 px | rep161 | 21:26 |
| whiteboard | spacing | 0 | 93.1% | 35 px | 35 px | rep162 | 21:28 |
| swiss-motion | GPS | 1 (union_fill) | 81.9% | not judged | not judged | rep168 | 21:33 |
| swiss-motion | spacing | 0 | 88.7% | not judged | not judged | rep169 | 21:33 |

Fill is the settled frame's drawn union against the band, with the headline and caption excluded.
For swiss the union is the statement block's ink (see below), not the drawn rules.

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

Result under the new gate: **swiss GPS fails** at 81.9 percent (752 of 918 px) against the 85 percent
floor, and **swiss spacing passes** at 88.7 percent (814 of 918 px). Swiss's void is not judged: the
strip between the numeral block and the first rule, and the 114 px gap between the second and third
statement rows, are real measurements of this layout but no swiss rule judges them yet.

## The open layout defects

### 1. pictogram: a 313 px hole through the middle of the drawing, on both stems

Present at the settled frame, so it is a layout defect, not an entrance. The drawn union is
940 x 927 px inside a band 1128 px tall: the composition stops 200 px short of the band's bottom and
leaves a strip between the glyph rows. The same geometry is why the fill is 82.2 percent against the
85 percent floor. One cause, two violations.

The glyph rows sit on a 320 px grid (`grid = 320` in `Pictogram.tsx`). Filling the band means
spreading the rows over the band's height, not scaling the glyphs up and not shrinking the band.
**Not yet fixed.**

### 2. blueprint spacing: a 253 px strip at y 697-950, settled

The lower part of the drawing ends at 697 and the next drawn element starts at 950. Settled, so it
is a real gap. **Not yet fixed.**

### 3. blueprint GPS: 287 px at y 663-950, frame 31 only. Closed by the rule

The strip exists only at frame 31; the settled frame has no void at all. Under the settled-frame rule
this is no longer a defect (rep172, 21:35, 0 violations, fill 93.5 percent), and it is recorded here
so the earlier 287 px is not mistaken for a fix.

## What this list does not cover

- The pictogram row spread, the blueprint spacing gap and swiss's two unplanted checks are open.
- The six-language sheet and the twelve-film table on the final rule are not in this document.
