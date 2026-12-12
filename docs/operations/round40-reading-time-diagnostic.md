# Reading time of the twelve films: a diagnostic, 8 December 2026

Lemo's reading-time rule applied to our own captions, before adopting it into the gate:
a caption must stay fully on screen for at least `cjk/4.5 + other/15 + 1.5` seconds continuously
(`core/render/readcheck.mjs` at `439b98af08b04400f8fd8a8dd19cd773c0c96532`, MIT).

Available time is the contiguous stretch in which that caption's text is painted and its box is
inside the frame, read from the measure reports. Measured with
`measure-visual-language-captions.mjs` after the harness began recording each caption's text
(commit f2c7aff): rep193-202 for ten films at 21:56-22:02, rep203/204 for swiss at 22:04.

Each film's evidence is one small file under `reading-time-reports/`, written by
`scripts/reading_time_report.py` from a measure report: the caption pieces, their first and last
frame, the time available, the time the text needs, and the command line that produced the report.
The full per-frame reports are not archived; they are rebuilt in one command from the props, which
is what the command line in each extract is for:

    CLIPFORGE_CAPTION_FONT_DIR=/home/sandbox/fonts-staged \
      node apps/renderer/scripts/measure-visual-language-captions.mjs PROPS OUT /opt/google/chrome/google-chrome
    PYTHONPATH=src python3 scripts/reading_time_report.py PROPS OUT docs/operations/reading-time-reports/<film>.json

| language | stem | caption | first frame | last frame | available | required | verdict |
|---|---|---|---|---|---|---|---|
| dark-keynote | GPS | statement | 79 | 181 | 3.43 s | 3.7 s | UNDER |
| dark-keynote | spacing | statement | 79 | 181 | 3.43 s | 11.3 s | UNDER |
| blueprint | GPS | statement | 97 | 181 | 2.83 s | 3.7 s | UNDER |
| blueprint | spacing | statement | 97 | 181 | 2.83 s | 11.3 s | UNDER |
| iso | GPS | statement | 71 | 181 | 3.7 s | 3.7 s | pass |
| iso | spacing | statement | 71 | 181 | 3.7 s | 11.3 s | UNDER |
| pictogram | GPS | statement | 63 | 181 | 3.97 s | 3.7 s | pass |
| pictogram | spacing | statement | 63 | 181 | 3.97 s | 11.3 s | UNDER |
| whiteboard | GPS | statement | 106 | 181 | 2.53 s | 3.7 s | UNDER |
| whiteboard | spacing | statement | 106 | 181 | 2.53 s | 11.3 s | UNDER |
| swiss | GPS | statement-0 | 0 | 181 | 6.03 s | 3.7 s | pass |
| swiss | GPS | statement-1 | 0 | 181 | 6.03 s | 4.7 s | pass |
| swiss | GPS | statement-2 | 0 | 181 | 6.03 s | 4.43 s | pass |
| swiss | spacing | statement-0 | 0 | 181 | 6.03 s | 11.3 s | UNDER |
| swiss | spacing | statement-1 | 0 | 181 | 6.03 s | 8.43 s | UNDER |
| swiss | spacing | statement-2 | 0 | 181 | 6.03 s | 7.57 s | UNDER |

**Eleven of the sixteen caption pieces are under their reading time.** Every spacing film is under
it: the sentence is 147 characters and needs 11.30 s, and no film in the set gives a caption more
than 6.03 s, because the caption is revealed at frame 63-106 of 182 and then held. The GPS sentence
needs 3.70 s and keynote (3.43), blueprint (2.83) and whiteboard (2.53) are under it.

Two limits of this measurement, stated so the number is not read for more than it is:

- Five of the six languages paint exactly one caption sentence through that element (the text is
  empty before its reveal, then the sentence, held to the end), so each of those films contributes
  one row, not three. Swiss is the only language with three statement elements.
- The rule's 15 characters per second for non-CJK script is generous for Arabic. If anything the
  real reading time is longer, so these failures are understated.

The floor is not the open question: the films are shorter than their own script, so this is a
section 11 duration problem (duration and reveal schedule derived from the caption), not a gate
setting. Nothing has been wired into the gate.

## Two lines of section 11 work, reconciled

The round-40 work and the branch it was built on forked at `ca00e6d`, and each side finished
section 11 on its own. The merge `b34a83e` joins them. The comparison, so nobody has to redo it:

| branch commit | its patch on this line | verdict |
| --- | --- | --- |
| `278dfe0` builder: do not print a frame count the reading schedule decides | `432753c` | identical patch (`git patch-id` `0abc748aeae7`) |
| `7548f06` section 11: the film's duration and caption reveals derived from the text | `93b9fda` | identical patch (`bf70f8cfc208`) |
| `bfa6729` reading time: one small extract per film instead of 11 MB of frames | `456e2f6` | identical patch (`225ca7b07f8a`) |
| `2d264c5` docs: the twelve measure reports behind the reading-time numbers | - | empty commit, no diff; the reports themselves arrived in `bfa6729` |

So there is one implementation, not two: the branch's three content commits were already on this
line under different hashes, and its fourth carries no content. Nothing had to be chosen between.

The extract files are a different matter, and there both sets stand:

- `reading-time-reports/{language}-{set}.json`, twelve files, one per film of the two earlier content
  sets. 182 frames each, one caption, and each records the command that produced it.
- `reading-time-reports/round40-{set}-{language}.json`, eighteen files, three content sets including
  the heat pump. 529 to 1011 frames, three captions each, length from the reading schedule.

They measure different films: the first twelve are the fixed-length films the diagnostic above is
about, the second eighteen are the schedule-length films section 11 now produces. Neither replaces
the other, so both stay.

The eighteen carried an empty `command` field, so the number in each could not be re-run from the
file alone. That is backfilled: every file now records the props build and the measure run that
produced it, and the props command was verified by rebuilding it and comparing the result with the
file the extract measured. Eight of the eighteen reproduce exactly (all six spacing extracts,
blueprint-gps and blueprint-hp). The other ten do not: the generated scene artifact changed after
they were measured (their `scene_sha256` is 42f49249…, today's build produces 49eeb774…), so those
ten carry `props_command_reproduces_props: false` and a note that their numbers are historical.
Any figure taken from them, here or in the twelve-film table, is labelled at the point of
citation rather than only in the extract.

**Since then the scene artifacts were regenerated.** `headline_quantity` and `comparison_ar` changed
all three content sets, so every artifact carries a new `scene_sha256` and none of the eighteen
extracts rebuilds against the current tree, including the six spacing ones that did. That is
deliberate: the round ends with one measurement pass over all eighteen films, and until that pass
replaces them, every figure above is historical.
