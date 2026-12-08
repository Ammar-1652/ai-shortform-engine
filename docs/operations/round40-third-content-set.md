# The third content set: heat pumps

Section 12 asks for a third, substantially different content set "to establish that each language is
not dependent on the original demo structure". This is that set: how a heat pump moves heat instead
of making it, from the IEA's 2022 report. It is deliberately unlike the two earlier sets. GPS is a
device-and-signal chain, spacing is a measurement story, and this one is a device whose headline fact
is a comparison (efficiency against a gas boiler) plus two adoption shares, one global and one in a
single cold country. Nothing in it reuses the GPS node shapes or the spacing curve.

## Where every figure comes from

All three statements quote IEA (2022), *The Future of Heat Pumps*, Executive Summary
(https://www.iea.org/reports/the-future-of-heat-pumps/executive-summary, CC BY 4.0):

- "heat pumps currently available on the market are three-to-five times more energy efficient than
  natural gas boilers" - carried as a range of 3 to 5, not as a point value, because that is what the
  source says;
- "around 10% of space heating needs globally were met by heat pumps in 2021";
- "In Norway, 60% of buildings are equipped with heat pumps, with Sweden and Finland at over 40%".

The claim that a heat pump moves heat rather than generating it by combustion is the report's own
"How a heat pump works" section. No number is invented and no measurement is attributed to the
source that it does not state. The content set lives at
`configs/editorial/visual-language-heatpump-v1.json` and compiles to
`apps/renderer/src/languages/heatpump-scene.generated.{ts,json}` through
`scripts/generate_visual_language_scene.py`.

## What the six languages did with it

Built with `--caption-schedule reading` and measured with the same command as the twelve-film table
(8 December 2026, 22:46-22:54; reports `rep213-hp-*`):

| language | frames | duration | statements | under | violations | fill | verdict |
|---|---|---|---|---|---|---|---|
| dark-keynote | 801 | 26.7 s | 3 | 0 | 0 | 97.2% | clean |
| blueprint | 833 | 27.8 s | 3 | 0 | 3999 | 100% | headline collisions, 1 union overflow |
| iso-infographic | 793 | 26.4 s | 3 | 0 | 1 | 81.2% | under the fill floor |
| pictogram-motion | 785 | 26.2 s | 3 | 0 | 1 | 97.7% | 488 px settled void |
| whiteboard | 814 | 27.1 s | 3 | 0 | 1 | 61.3% | well under the fill floor |
| swiss-motion | 801 | 26.7 s | 3 | 0 | 0 | 90.1% (diagnostic) | clean |

This is the answer to the question section 12 was asking. Keynote and swiss carry the new content
without a change, because they lay out whatever nodes they are given and their bands are filled by
that layout. The other four do not: blueprint's plate pushes into the headline zone (3998 collisions
between the masthead and its cards on every frame after the plate grows), iso leaves 19% of its band
empty, pictogram leaves a 488 px gap because its rows are on a 320 px grid sized for the GPS node
count, and whiteboard's cards fill only 61% of its band with four nodes instead of five. Those are
real composition defects against this content, and they are the work section 12 asks for: a language
that only composes the demo it was built on is exactly the dependency the clause is about.

One content decision was needed to get this far and is recorded rather than hidden: the Arabic title
was three lines at the keynote masthead's declared size and overflowed its zone by 16 px into the
cards (rep212, frame 800, 2293 collisions). The title is now two lines, "كيف تنقل المضخّة الحرارية
الحرارة". The type size was not touched.

## The composition assignment for the eighteen films

Section 12's list is per language: three content sets and at least two materially different
compositions, and one composition may serve more than one set as long as both appear in that
language's three. The assignment is fixed here so the pair is visible in the table rather than
inferred from the output:

- composition A: the GPS set and the heat-pump set;
- composition B: the spacing set.

So each language's three films are GPS-A, spacing-B, heat-pump-A: eighteen films, two compositions per
language, and the spacing set carries the second composition because it is also the set section 13's
production proof will use. Composition B is not built yet; the films above are all composition A.

## What remains for section 12

1. Composition B per language (six films), materially different from A: different spatial structure,
   not a recolour of the same layout.
2. The four composition-A defects above repaired against the heat-pump content.
3. Encoding: nothing is encoded yet, so section 14 has no artifact to inspect.

## Defects the parent found in the heat-pump frame, recorded before fixing

Read on the blueprint still of the heat-pump set (22:56), in the parent's order:

1. **The masthead is painted inside the fourth card.** 3999 headline collisions, every frame after
   the plate grows. Blueprint draws a drafting title block as its masthead; with four nodes the plate
   reaches the block's band and the block lands on the card and its label. Fix in the blueprint
   layout, not by shrinking the type: the plate's derivation has to leave the masthead band clear, the
   same way it already derives its plate height from band, rows and gap.

2. **The objects are archetype slots, not subjects.** The card labelled مضخّة حرارية draws the plain
   wireframe cube that means "four satellites" in the GPS set, and the efficiency card draws the clock
   dial that means "atomic clocks" there. The vocabulary at `apps/renderer/src/vocabulary/objects.ts`
   maps a subject onto a small set of archetypes (`unit`, `instrument`, `plate`, `receiver`, `bar`,
   `curve`, `interval`, `tally`), and a language draws the archetype. A viewer who saw both films
   would see one cube mean two unrelated things, which is the fixed-artwork defect one level up. The
   fix is a subject vocabulary a language can draw: a heat pump is a fan, a coil and a refrigerant
   loop, and `unit` must stop being the only way to say "device".

3. **The dimension annotations are English in an Arabic film, and one contradicts its own card.**
   `Blueprint.tsx:324` renders `item.quantity.unit`, which is the English string from the content set
   ("times a gas boiler", "percent", "percent of buildings"), and the RTL test at line 305 reads the
   English scope, so the annotations stay left-to-right. Worse, the efficiency card's label reads
   "كفاءة 3-5 أضعاف" while its annotation reads "3 times a gas boiler": `SceneQuantity` carries a
   single `value`, so the range the source gives was flattened to its lower bound for the annotation
   and kept as a range in the label. Two renderings of one fact, disagreeing in the same frame.

   The rule this needs, and the gate that enforces it: if a frame carries the same fact twice, both
   renderings come from one value, and neither may be a hand-typed string. That means a localized
   unit on the quantity (not an English `unit` field used as display text), a way for the quantity to
   carry a range rather than only a point, and a check that compares the number the label shows with
   the number the annotation shows, refusing the frame when they differ.

### 3, fixed and proven

The quantity now carries an optional `unit_ar` and an optional `value_max`, so a source that states a
range travels as a range and the callout speaks the film's language. `Blueprint.tsx` prints
`unit_ar` and the range, isolates only the number (the way every Arabic statement in this project
isolates its numerals), and takes its RTL test from the localized unit instead of the English scope.
A new check in the measure reads both renderings of a fact on the same frame - the card's label and
its dimension callout - and refuses the frame when their numerals differ.

Planted, then confirmed on the real content (8 December 2026):

- plant, with `value_max` removed from the efficiency quantity (`rep215-plant-bp`, 23:02):
  762 `numeral_disagreement` violations, first one reading "the label for efficiency shows 3|5 and
  its dimension callout shows 3: one fact, two renderings, disagreeing";
- real content (`rep216-hp-blueprint`, 23:03): zero `numeral_disagreement`. The remaining 3999
  violations in that report are defect 1, the masthead inside the fourth card, which is not fixed yet.

Defects 1 and 2 are still open and come before composition B.
