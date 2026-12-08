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
