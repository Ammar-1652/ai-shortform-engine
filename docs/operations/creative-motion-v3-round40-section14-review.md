# Round 40 section 14: review of the encoded output, six languages

Section 14 asks for the encoded artifact to be inspected, not the props or the source, and for
visible defects to be repaired before a scene is called reviewed. This records what was looked at,
what each frame shows, and the defects found.

## What was inspected

One frame from each of the six spacing films, from the head render pass at commit `4930ae1`
(`/downloads/stills-caption2/`): swiss-motion frame 965, iso-infographic 916, dark-keynote 935,
blueprint 948, pictogram-motion 900, whiteboard 948. Also the whiteboard and keynote repair stills
(`/downloads/stills-fix2/`) and the boxed-insert pair at frame 150 (`/downloads/stills-box/`).

Not inspected: a multi-beat sweep of any film, the encoded audio, and motion at frame granularity.
The eighteen-film measurement pass at `4930ae1` measured frame counts, caption counts and violations
for every film in one run; that is evidence about structure, not about meaning. Where a judgement
below depends on motion, it says so.

## Defects found, per language

### pictogram-motion (frame 900) - the language's defining element is missing
The four solid blocks are plain yellow rectangles with nothing drawn in them. This language is
defined as flat two-tone pictograms on a grid; in this frame the pictograms are empty boxes, so the
frame shows a layout with no symbols in it. The forgetting curve above is drawn properly, which makes
the empty blocks more conspicuous. The `20-40%` dimension glyph is a small bracket with its label
detached below it. The caption is four lines and sits close to the bottom edge; the safe area needs
checking against the caption band rather than by eye.

### whiteboard (frame 948) - named object not drawn, dimension unreadable
The box labelled "منحنى النسيان" (forgetting curve) contains a small triangle, not a curve: the label
names an object the drawing does not show. The `فجوة 20-40%` box carries a dimension glyph too small
to read as a dimension, so the box relies on its text. Arrowheads terminate inside their target
boxes, which is the repair from `1b4bddd` holding in the encoded frame.

### swiss-motion (frame 965) - the same fact twice, and a contradiction inside one film
Statement row 1 and statement row 2 both give Cepeda's numbers (839 measurements, 317 experiments),
and row 2 restates the spaced-versus-crammed comparison that row 1 already made. Two rows, one fact:
the page spends its second statement repeating the first.
Worse, row 1 attributes the optimal gap of 20-40% of the delay to Cepeda 2006, while the film's own
caption says "وفي 2008: 1354 مشاركا، وأفضل فجوة بين جلستين نحو 20-40% من مدة التأجيل". One film, two
attributions for one figure, and the 2006 review states no percentage ratio at all (audit entry,
locators recorded). This is the parked misattribution showing up in the encoded output, not only in
the content file.

### iso-infographic (frame 916) - the projection promises a system the content does not have
Five stations descend a dashed route in 30-degree projection, numbered 01 to 05, each with a glyph
and a label. The projection says "these parts relate spatially"; the content is five separate facts
(a curve, an hour, a month, a comparison, a gap). The depth is doing decorative work here, which is
exactly what section 14 asks about. The glyphs beside each station are small and carry less
information than their labels.

### dark-keynote (frame 935) - a card titled one thing and filled with another
Card 04 is titled "التذكر" (recall) but its body is the meta-analysis comparison, 47.3 against 36.7
with the two study labels. The title names the concept; the content is a different fact. The card's
inner label "التكرار المتباعد" wraps to two lines and sits tight against "بالمئة تذكر", which is
legible but crowded at full frame and would not survive the box scale.

### blueprint (frame 948) - dense, and the finding as first written was wrong
Five windowed cards, a hatched panel, a dimension with its label, a two-row table of 47.3 and 36.7,
a title block with TITLE, SHEET, SCALE and REV, and a three-line caption. Everything in it is
relevant, and the dimension measures a real gap between two panels rather than decorating.

Correction, 2026-12-09. This entry first said the smallest type in the frame was the part that
carries the evidence, naming the table rows and the title block together. That was wrong. The film's
figures, 47.3 and 36.7, are drawn large and orange in the body of the sheet. What sits in the smallest
type is the title block, which is sheet metadata: it names the drawing and records a revision, and
neither belongs to the fact the film is about. It is furniture. Its loss at the box scale of 0.5208
is acceptable. Whether the whole composition is legible at a small box is the boxed-insert question,
which is the owner's, not a blueprint defect.

Two layout proposals for the block were rendered on the spacing film and discarded: a short sheet
code in the TITLE row (clean, 0 violations, but the code wraps to two lines and the sheet stops
naming the film in words), and a block across two cells (0 violations, but it drops the 20-40% plate,
the film's headline drawing, so a fact leaves the sheet). The shipped 18 px state stays.

## Repairs made in this round

| defect | repair | state |
| --- | --- | --- |
| whiteboard arrowheads overshooting their target box | arrowheads terminate inside the box; the ink gate measures painted ink, not element boxes | pushed, `1b4bddd` |
| keynote pointer parked in frame with nothing to point at | removed; the cursor appears only when it clicks | pushed, `1b4bddd` |
| obstacle gate measured element rectangles, not the ink a drawing paints | gate measures the union of element rect and SVG bounding box | pushed, `1b4bddd` |
| a language given a box drew at full frame and overflowed it | laid out at its own frame and fitted; scale published as `data-language-scale` | pushed, `943fba6` |

## Defects found here and not repaired

Each of these needs a decision about the content set or the scene model, not a styling fix, so none
was changed on this pass:

1. pictogram-motion draws no pictograms in the inspected frame. Either the scene model does not carry
   pictogram identities for these nodes, or the language is not reading them.
2. whiteboard names a forgetting curve and draws a triangle.
3. swiss-motion repeats one fact across two statement rows.
4. The 20-40% gap is attributed to Cepeda 2006 in swiss-motion's statement row and to 2008 in every
   film's caption. One of them is wrong in the encoded output. The owner has not ruled on the source
   question, so this stays open rather than being edited.
5. iso-infographic's projection implies a relation the content does not have.
6. dark-keynote's card 04 title does not describe its content.
7. Nothing in this review checks readability inside a box in motion. At 0.5208 the type is 52% of
   its designed size; per-language box layout would address it and is the owner's scope decision.

## What this review cannot say

Whether the motion communicates the idea across a whole film, whether the beat timing helps, and
whether a simpler treatment would serve any of the six: each needs the film watched end to end, and
none was watched end to end in this pass.

## Limitations of this round, looked at and left

These were rendered, looked at, and left as they ship. They are not open tasks. They are one
question: the grammar of these languages is too narrow to express this content legibly at small
sizes, and widening it is per-language layout work, which belongs to the next tranche together with
the boxed-insert scope.

### whiteboard: the curve reads as a triangle
The glyph is already at the maximum its card's drawing zone allows (a larger glyph re-rendered
byte-identically, sha256 eae50bd6290b). The board has a fixed extent: cards start at y 330, because
the title band is already at its minimum, and the caption must end inside the band at 1544. That
leaves 1120 px for three rows of cards and two gaps.

- shipped: 3 x 330 + 2 x 65 = 1120. The shipped card spends it exactly.
- 390 px card: 3 x 390 + 2 x 65 = 1300 before the caption moves, and in the render the block ended 86 px
  past the foot of its band. The curve read as a curve, and the render failed its own gates (843
  violations, 841 of them caption-region overflow). It cannot ship.
- 354 px card with 28 px gaps is the largest that fits. Looked at: the rows nearly touch, the
  connectors between rows are cramped, and the curve is a triangle again, because the zone is the
  card minus a 158 px lettering box and 24 px of height does not buy enough. No gates were run on
  this render.
- one card per row: 2703 violations, 1860 label collisions; the leaders assume two columns.

A taller card is not available inside this board. A two-row board or three narrower cards is a new
layout, not a re-derivation.

### iso-infographic: the projection is decorative, and a time baseline is a new composition
The five stations descend a dashed route in 30 degree projection while the content is five
separate facts. Swapping the projection for a flat one renders a blank frame: the station number
step throws on a settled block whose left face, the depth face, has collapsed to zero width. The
composition is built around a descending chain with the label and fact plate in a column beside each
block. A time baseline puts five blocks side by side across 912 px, so there is no column for the
labels. It would need its own label placement (above or below five slots about 180 px wide) and its
own gates. It was not built.

### Directions that do not direct the film, and the content the languages cannot carry

One next-tranche question, four parts. The first three are grammar width and were recorded earlier:
the boxed insert, whiteboard tall, and iso's time baseline. The fourth is the one that makes the other
three worth fixing, because without it a direction can be issued for a film it does not describe:

- **A direction whose beats and evidence are the content set's own sentences.** Today's twelve
  directions are one fixture re-saved under new ids: placeholder beat text, an 8-second graphic
  interval on films that run 17.8 to 32.6 seconds, and no statement of what the film is for. The
  production path reads the direction only for its id, digest and source hash, so the receipt proves
  custody, not intent. The fix is a direction built from the content set's own statements and
  evidence, and a production path that reads them.
- **A gate that refuses a direction that does not cover its film.** Built in this round
  (`direction_interval_problem`, called from `plan_render`): a direction whose visual-language graphic
  for the film's language does not span the whole film is refused before anything renders. All twelve
  delivered films fail it, which is the finding stated with numbers rather than adjectives.

The three grammar parts and this one are the same question - what the languages can express and what
a direction must state - and they should be answered together.
