# Round 39 section 9: six visual languages, rendered

Six native visual languages now render through one Remotion composition (`VisualLanguage`) at 1080x1920, 30 fps, with
Arabic in every frame. They share one set of foundations: language tokens read from the upstream STYLE.md files, a
semantic scene model, a deterministic grid, isometric projection, a snap ease, hand-drawn stroke geometry and path
drawing.

## What each language is

| language | what it is | what it does not yet do |
| --- | --- | --- |
| swiss-motion | Modular grid, giant rule numeral, flush-left headline, statement rows with hairlines, one signal-colour counter column, entrances by clip-reveal on the beat. | No camera vocabulary beyond a static page, no knife-cut deletions, no spread-to-spread pan. |
| whiteboard | Warm board, sheen, multiply ink, deterministic hand-drawn strokes that draw on in order, arrowheads that terminate inside their target box. | No lettering font in stroke order, no dry-marker texture, no props (markers, eraser, magnets). |
| iso-infographic | Upstream 30-degree projection formula verbatim, three tones per face from one hue, painter sorting, numbered stations joined by a visible ground route, labels in their own band. | No composite objects, no strata, no people, camera is a 60 px lift rather than a pan vocabulary. |
| dark-keynote | Near-black stage with radial lift and 48 px hairline grid, original rounded windows, one luminous accent, a cursor whose click snaps the windows into order. Each card carries its claim centred in the body, its translation and a two-digit position marker, and a short last row is centred rather than left with a hole (ledger 10.22, 10.25, 10.26). | No 2.5D camera, no strip-rendered rotation, no light-as-reveal masking, no notification cards, no problem colour. |
| blueprint | Drafting sheet with grid, a machine section drawn stroke by stroke, a 720 mm width dimension with witness lines and arrowheads, a rotated 340 mm height dimension, an Ø180 bore callout on a leader from the bore's own edge, centre lines and a title block. The revision cloud was removed in ledger 10.23: it crossed the section with no meaning. | No exploded-assembly motion, no hatching, no multi-view projection, no callout balloons. |
| pictogram-motion | Cream ground on a one-cell grid, flat two-tone pictograms, hero umbrella on a sun disc that opens on its beat, beat-quantised entrances. | No pattern model, no figure model, no motion blur, no environment masks. |

## Files

This table records the first section 9 renders and is kept as the record of that run. The films that
ship today are the section 10 ones: every language is 182 frames, and their receipts, hashes and
contact-sheet hashes are in `docs/operations/creative-motion-v3-round39-section10-consolidated.md`.

Rendered 2026-12-08 between 09:22 and 09:24 EET by
`node scripts/render-visual-language-batch.mjs /tmp/vl/videos /opt/google/chrome/google-chrome <props...>`, one bundle
for three films per invocation.

| language | frames (measured with ffprobe) | bytes | sha256 |
| --- | --- | --- | --- |
| swiss-motion | 150 | 276,643 | `3c6ed4b80573d66654a3869759ff3b497bad8eb6dfd2acf3dfed3f378daac064` |
| whiteboard | 160 | 242,920 | `3a61604dea53b5dd53cb22041c2467f72dc2c3208033e86c175ef3ab627d2ac5` |
| iso-infographic | 240 | 1,288,766 | `19bf148785cd7a75cbd9e7e18b43bb658e4a646a53e6bd783b62511849357fb6` |
| dark-keynote | 198 | 467,763 | `0621893298aca24c9501c2d01bfa203f92d34162596843bd8257ae198b95547e` |
| blueprint | 150 | 177,557 | `e679f4c7ed5b657e875ac0eb4f7bf5ad2282c9c747b6d43bbe23c93e62a528af` |
| pictogram-motion | 150 | 123,613 | `ded83e994bba5169aa92ca92068392815b71f6e9ab3762fc3483bddba1599135` |

Contact sheets: `<language>-contact.png` per language (six frames each, 3x2), plus `index-all-six.png`, one settled frame
from each film.

Lineage: each film is rendered from a props file that carries the language id and a semantic scene (title, nodes, edges,
statements). The props files used for this delivery are `/tmp/vl/*-props.json`; their sha256 is recorded per film in
`render-report.json`. There is no knowledge-release id, no direction id and no authorization record behind these renders,
because none of the six is admitted to the production hero path yet.

## What this is not

Section 10 asks for a ten-step production proof per style: knowledge retrieval, visual language selection, semantic
composition, executable capability binding, treatment decisions, geometry validation, authorization, Remotion rendering,
encoded visual verification and creative inspection. Only steps 3, 8 and 10 are satisfied here, and step 10 only by my
own inspection of the stills and sheets. There is no recipe, no release membership, no treatment policy and no
authorization behind any of these films, so nothing here claims production readiness.
