# Visual language layout list, Round 40

The layout state of all six languages under the frozen frame structure, with every number
measured rather than described. Frame structure and gate semantics: see
`visual-language-frame-structure.md`. Each row names the report file it came from, so a number can
be traced back to the run that produced it.

## The twelve measurements

Six languages, two stems (GPS = the gps sentence, spacing = the spacing scene), measured with
`measure-visual-language-captions.mjs` under `CLIPFORGE_CAPTION_FONT_DIR=/home/sandbox/fonts-staged`.
Fill is the settled frame's drawn union against the band; void is the tallest empty horizontal strip
inside the band; band is headline-zone bottom to caption-zone top.

| language | stem | violations | fill | void | report | time |
|---|---|---|---|---|---|---|
| dark-keynote | GPS | 0 | 97.2% | 97 px | rep155 | 21:14 |
| dark-keynote | spacing | 0 | 97.2% | 97 px | rep150 | 21:11 |
| blueprint | GPS | 1 (void 287) | 93.5% | 287 px | rep143 | 21:06 |
| blueprint | spacing | 1 (void 253) | 90.8% | 253 px | rep144 | 21:06 |
| iso-infographic | GPS | 0 | 91.8% | 112 px | rep145 | 21:06 |
| iso-infographic | spacing | 0 | 91.8% | 112 px | rep163 | 21:29 |
| pictogram-motion | GPS | 2 (fill, void) | 81.5% | 313 px | rep129 | 20:56 |
| pictogram-motion | spacing | 2 (fill, void) | 82.2% | 313 px | rep166 | 21:29 |
| whiteboard | GPS | 0 | 93.1% | 35 px | rep161 | 21:26 |
| whiteboard | spacing | 0 | 93.1% | 35 px | rep162 | 21:28 |
| swiss-motion | GPS | 0 (not judged) | 100% | 605 px | rep164 | 21:29 |
| swiss-motion | spacing | 0 (not judged) | 100% | 605 px | rep165 | 21:29 |

## The open layout defects

### 1. pictogram: a 313 px hole through the middle of the drawing, on both stems

Measured at y 562-875 at the settled frame and at frame 63, so it is not an entrance artifact. The
drawn union is 940 x 927 px (70-1010, 255-1182) inside a band 1128 px tall, so the composition stops
200 px short of the band's bottom and leaves a strip wider than a third of the band empty between the
glyph rows. That same geometry is why the fill is 81.5% / 82.2% against the 85% floor: one cause,
two violations.

The glyph rows are placed on a 320 px grid (`grid = 320` in `Pictogram.tsx`) and the row gap is a
fixed consequence of it. Filling the band means spreading the rows over the band's height, not
scaling the glyphs up or shrinking the band.

### 2. blueprint spacing: a 253 px strip at y 697-950, settled

The lower part of the drawing ends at 697 and the next drawn element starts at 950. Present at the
settled frame, so it is a layout gap, not an entrance.

### 3. blueprint GPS: 287 px at y 663-950, frame 31 only

The worst frame is an entrance frame; the settled frame has no void at all. This is the only one of
the three void violations that is a transient, and it exposes a rule question below.

### 4. swiss: no gate applies at all

`sceneIsArtwork` is `language !== "swiss-motion"`, and union fill, union overflow and void are all
gated on `sceneIsArtwork`. Swiss therefore reports 0 violations whatever it draws: its 100% fill and
its 605 px empty strip (y 365-970) are measured but not judged. The 100% is the reason the shared
fill measure cannot be pointed at swiss as it stands: its union includes the headline zone and the
rule hairlines, which span the band, so a full-width hairline reads as a filled band.

Swiss needs its own gate, with four checks, none of which exists yet:

1. **Statements in one column.** All statement regions share one left edge and one width; a statement
   that starts a second column is a violation. `declared_regions` already carries the three
   statement boxes (`statement-0..2`, all `left 72`, `width 936`), so this is checkable as an
   equality, not a tolerance.
2. **No row crossing a rule hairline.** Every statement's ink stays on its own side of the rule
   above it; a row whose ink crosses the hairline is a violation. Needs the hairlines reported as
   geometry, which they are not yet.
3. **Numerals on row baselines.** Each statement's numeral sits on its row's baseline rather than
   floating in the row. The numeral gate already exists for the dash-joined pair and can be extended.
4. **Text-block fill.** The share of each statement row its text occupies, with a floor, because the
   band fill measure cannot see inside a row.

Until those exist, swiss's clean result must not be read as a pass.

## The rule question this list turns up

Fill is judged on the settled frame; void is judged on the worst frame of the whole film. Blueprint
GPS is clean when settled and 287 px empty at frame 31, and it is reported as a violation because of
the worst frame. The reasoning written into the gate for fill applies equally to void: an entrance
is not a composition. Either void is settled-frame only, like fill, or it stays every-frame and
blueprint GPS is a real violation to fix. The containment measure is deliberately every-frame and
should stay that way: an element colliding with the caption during an entrance is a real collision.
This is a decision for Ammar, not something to settle inside the gate.
