# The twelve films on the final rule, Round 40

Twelve films: six languages, two stems. Every row was measured on 8 December 2026 with the same
command, under the frozen frame structure and the settled-frame rule, after the last layout change
of the evening:

    CLIPFORGE_CAPTION_FONT_DIR=/home/sandbox/fonts-staged \
      node apps/renderer/scripts/measure-visual-language-captions.mjs PROPS OUT /opt/google/chrome/google-chrome

Whiteboard ran with `CLIPFORGE_MEASURE_CHUNK=20` because its composition kills the measurement page
on a long-lived run; the other ten ran unchunked. Fill and void are read on the settled frame (the
last frame in which no scene element's geometry changes against the frame before), containment on
every frame. Each row names its report file and the minute it finished.

| language | stem | violations | fill | settled void | frames | report | time |
|---|---|---|---|---|---|---|---|
| dark-keynote | GPS | 0 | 97.2% | 97 px | 182 | rep183 | 21:46 |
| dark-keynote | spacing | 0 | 97.2% | 97 px | 182 | rep184 | 21:47 |
| blueprint | GPS | 0 | 100% | 0 px | 182 | rep182 | 21:44 |
| blueprint | spacing | 0 | 97.3% | 125 px | 182 | rep181 | 21:44 |
| iso-infographic | GPS | 0 | 91.8% | 46 px | 182 | rep185 | 21:47 |
| iso-infographic | spacing | 0 | 91.8% | 46 px | 182 | rep186 | 21:48 |
| pictogram-motion | GPS | 0 | 97.7% | 91 px | 182 | rep187 | 21:48 |
| pictogram-motion | spacing | 0 | 97.7% | 91 px | 182 | rep188 | 21:48 |
| whiteboard | GPS | 0 | 93.1% | 35 px | 182 | rep191 | 21:51 |
| whiteboard | spacing | 0 | 93.1% | 35 px | 182 | rep192 | 21:53 |
| swiss-motion | GPS | 1 (union_fill) | 83.4% (diagnostic) | not judged | 182 | rep189 | 21:49 |
| swiss-motion | spacing | 0 | 90.1% (diagnostic) | not judged | 182 | rep190 | 21:49 |

Eleven of the twelve are clean. The one failure is swiss GPS's fill, which is diagnostic and not a
pass/fail measure for that language: an ink-to-band ratio measures type size in a typographic
language, not composition, and a floor on it would push the type up until it met the rules. Swiss is
judged by its four checks, all of which are planted and confirmed to bite, and its statement rows
now spread over their band.

Every other number above moved for a reason recorded in `visual-language-layout-list.md`: whiteboard's
headline zone ends at 309 so the hand-drawn card strokes clear the band; pictogram's rows spread over
its band as three rows of two; blueprint's plate is derived from its band and row count rather than
chosen; iso, keynote and the rest were already inside their bands and their numbers did not move.
