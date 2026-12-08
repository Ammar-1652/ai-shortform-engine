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
