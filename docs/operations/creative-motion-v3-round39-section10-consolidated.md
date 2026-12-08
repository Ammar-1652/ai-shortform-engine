# Section 10: visual language films, the caption contract, and what the evidence supports

Two controlled content sets, six visual languages each, twelve films. Every film has a render
authorization that binds its plan digest, direction digest, catalog fingerprint, knowledge release,
source asset hash, renderer dependency hash and scene digest, and every receipt was verified against
the MP4 on disk in this round. This document records the lineage, the numbers, the coverage each
language actually carries, and the two environment limits that bound what any of it proves.

## 10.1 The two content sets

Both sets are data. A content set is compiled twice in one run by
`scripts/generate_visual_language_scene.py`: a JSON artifact that downstream tooling reads, and a
TypeScript module carrying the same sha256, with `--check` refusing drift. The props builder reads
the JSON, never the TypeScript.

- **GPS set** (`configs/editorial/visual-language-demo-gps-v1.json`), scene `visual-language-demo-gps-v1`,
  scene sha256 `ab7664f91bdb04ff5677fe3c41b10e8a40e40c3eaa42f9b886540b1e7aaaac1e`. Five nodes, three statements: four satellites each carrying
  an atomic clock, the 38 microsecond daily offset, and the corrected position.
- **Spacing set** (`configs/editorial/visual-language-spacing-v1.json`), scene `visual-language-spacing-v1`,
  scene sha256 `4595ee21eee341a93fd9ea9caff460ffcaa63e7337b55cef4d70c07eb22aea34`. The spacing effect, Arabic primary with Latin names and
  numerals inside two of the three statements. The claims and their sources:
  - Ebbinghaus, *Memory: A Contribution to Experimental Psychology* (1885/1913), ch. 7, read at
    psychclassics.yorku.ca: an hour after learning, "one half the amount of the original work had to
    be expended"; after 24 hours about one third was remembered, after 6 days about one fourth, after
    a month "fully one fifth".
  - Cepeda, Pashler, Vul, Wixted & Rohrer (2006), *Psychological Bulletin* 132(3), 354-380: 839
    assessments in 317 experiments from 184 articles; massed versus spaced final recall 36.7%
    against 47.3% over 271 comparisons in 254 studies with 14,811 participants, t(540)=6.6, p<.001.
    Only 23 effect sizes were available for that contrast, so the paper reports accuracy and not a
    pooled d, and no d is quoted for it here.
  - Cepeda, Vul, Rohrer, Wixted & Pashler (2008), *Psychological Science* 19(11): 1,354 participants,
    26 gap-by-delay conditions; the optimal gap was about 20 to 40% of a one-week test delay, falling
    to about 5 to 10% of a one-year delay.

## 10.2 The path a film takes

content set -> generated scene artifact (JSON + module, shared digest) -> props (language, beat
frames, scene, declared caption regions) -> Remotion render -> caption fit measurement in the
browser -> render authorization. The authorization refuses a film whose caption report is for
another language or shows a caption outside its declared region.

What the Round 39 caption check actually establishes: the browser measurement sampled two frames per
film, the middle frame and the last one. An empty violations array therefore means those two frames
were clean, not that the film was. Round 40 section 9 replaced the sample with full-frame coverage
and made coverage part of the evidence; the re-measurement in 10.11 is what that found.

## 10.3 GPS set: receipts

| language | authorization | direction | frames measured / authorized | MP4 sha256 | receipt = film | caption report | contact sheet sha256 | content set coverage |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| swiss-motion | `142e6335-9a94-46a4-b5b9-ccfc49463738` | `direction-film-swiss-final9` | 182 / 182 | `9c00236720a12ea38aa99d0f4a2ed56e338787cedd7922d278945ded3b15a339` | yes | two-frame sample (frames 91 and 181), not a caption-clean claim | `5adabbcc2b992b2fc83e131c632ac9f2...` | all three statements (a caption row each) |
| whiteboard | `7c4b6472-e384-473b-a687-98b8db1d052b` | `direction-film-whiteboard-final11` | 182 / 182 | `8a8f8dc5b209ceb6eb2ebc68f78c2200ecb1aa9085a1fb02f717c88d98294c21` | yes | two-frame sample (frames 91 and 181), not a caption-clean claim | `69c071692c4b2a82028c7fd2c9d6d79e...` | statement 1 of 3 (`statements[0]`) |
| iso-infographic | `02a95241-43be-4c6e-b1c6-b7e47b244f17` | `direction-film-iso-final17` | 182 / 182 | `1aa23277ae5e3c4b78938c9b4375fc99a108a42bf730814e7b3e3f93f4e83b84` | yes | two-frame sample (frames 91 and 181), not a caption-clean claim | `12b151a79dfaae2bcb43063057bbaa22...` | statement 2 of 3 (`statements[1]`) |
| dark-keynote | `268e77fc-6785-45e5-8624-27b45a07b34d` | `direction-film-keynote-final21` | 182 / 182 | `c36a8c6312c2679ee0eff0fa013a5b9aef16590679aea37e6748f17afdc87954` | yes | two-frame sample (frames 91 and 181), not a caption-clean claim | `85233f63707023899a356ac06ad3b2c5...` | statement 1 of 3 (`statements[0]`) |
| blueprint | `510c8859-8135-457f-8ee7-cd026eb80c29` | `direction-film-blueprint-final19` | 182 / 182 | `140fa9e6121907ce612d87368d76b0606273689b4627ab5f82ab04bb22d05217` | yes | two-frame sample (frames 91 and 181), not a caption-clean claim | `b9dc65f18b47688822e5a18b23cddd65...` | statement 1 of 3 (`statements[0]`) |
| pictogram-motion | `0a7099ce-fe49-4f2f-a341-f4b40a9dd70d` | `direction-film-pictogram-final10` | 182 / 182 | `73cf0685c17be3afbeeb0c2549b2b04838f8aa893f8de7a8d1e5e8ac063456fc` | yes | two-frame sample (frames 91 and 181), not a caption-clean claim | `da29534467186c1945df72319861610f...` | statement 1 of 3 (`statements[0]`) |

## 10.4 Spacing set: receipts

| language | authorization | direction | frames measured / authorized | MP4 sha256 | receipt = film | caption report | contact sheet sha256 | content set coverage |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| swiss-motion | `72a66856-3c26-40e8-b57e-2f98c26d12f9` | `direction-film-swiss-spacing-6` | 182 / 182 | `3e04f613cc4467e41631a5af6cb9c6961f84ebfd7634faab83e405184aa1f498` | yes | two-frame sample (frames 91 and 181), not a caption-clean claim | `520d3b60c6d39bce0843a127f1729f6a...` | all three statements (a caption row each) |
| whiteboard | `7fec4910-ed93-43ec-a97a-ba4cde6da73e` | `direction-film-whiteboard-spacing-9` | 182 / 182 | `53492cc47915d4cc4ccd418aef2a55db814fff1928a5e72006024d5676344975` | yes | two-frame sample (frames 91 and 181), not a caption-clean claim | `c0adb9ecf7751a6d4d579cb139521797...` | statement 1 of 3 (`statements[0]`) |
| iso-infographic | `7f228166-bc4b-41e2-83a4-da9e0af78d55` | `direction-film-iso-spacing-15` | 182 / 182 | `8b481ccecb78ec49b3e781df3814f58c4fde403f43a5d9c489213f2ef43b3eb5` | yes | two-frame sample (frames 91 and 181), not a caption-clean claim | `90cd3464482c989674980c9e07f287d5...` | statement 2 of 3 (`statements[1]`) |
| dark-keynote | `9f188996-66de-442b-a772-0807ee5e8b7b` | `direction-film-keynote-spacing-18` | 182 / 182 | `84e96cd2e34637184640615508a2eac66d3699195244c3401bd4a9583ed3ccf2` | yes | two-frame sample (frames 91 and 181), not a caption-clean claim | `dc19eb6ff3af663eab4d8e4e3b20ddb5...` | statement 1 of 3 (`statements[0]`) |
| blueprint | `0cab6314-1f7f-4b5e-8397-fae58e537faa` | `direction-film-blueprint-spacing-17` | 182 / 182 | `c3b8f3bcc53c88cd22dbb295f948a411b2d055bacbbf9b6cf0964371cdfa654e` | yes | two-frame sample (frames 91 and 181), not a caption-clean claim | `de21d8dec0b12efdde47559d3884bb6a...` | statement 1 of 3 (`statements[0]`) |
| pictogram-motion | `c3b3c95c-a6fd-4582-9737-a616ae210056` | `direction-film-pictogram-spacing-8` | 182 / 182 | `0a7b7e6aa28f146c2eeebbd1e89462326ba2f6043bb3ee93f8f37b1a6a3800b2` | yes | two-frame sample (frames 91 and 181), not a caption-clean claim | `5f796465d9a5d7d6ea33a8a3c78110ce...` | statement 1 of 3 (`statements[0]`) |

## 10.5 Coverage is not uniform, and that is the point of this table

Five of the six languages render a single statement: whiteboard, dark-keynote, blueprint and
pictogram render `statements[0]`, iso renders `statements[1]`, and only swiss renders all three.
The twelve films therefore do not carry equal amounts of the content set, and a comparison between
languages on "the same content" holds for the subject and the first claim, not for the whole set.
Each receipt above carries the coverage its film actually has.

## 10.6 The caption contract

Six layouts sized their caption geometry for the short GPS lines, and the spacing set exposed them
one at a time: a clipped statement in swiss, a caption drawn over the third node row in whiteboard,
captions outside their bands in iso and pictogram. The fix is one rule rather than six patches:

- every layout declares the rect it reserves for its caption, as data
  (`captionRegions` in `scripts/build_visual_language_props.py`);
- the caption's text element is marked `data-caption-text`;
- `scripts/measure-visual-language-captions.mjs` mounts the composition in the browser through the
  existing seek harness and measures the drawn rect against the declared region, recording overflow
  per side and the line count;
- a caption must be inside its region, and an element that can clip (overflow not `visible`) must
  not have content larger than its box;
- `authorize_visual_language_film` refuses a report showing a violation or a report for another
  language, and refuses a film with no report at all (`allow_unverified_caption=False`). Every
  receipt in 10.3 and 10.4 was issued under that flag with its caption report attached, so the
  receipt records the caption evidence rather than merely permitting it;
- `tests/test_visual_language_caption_fit.py` measures all six languages against the longest content
  set and asserts containment.

The receipt tables in 10.3 and 10.4 were rebuilt after the layout repairs recorded as ledger entries
10.19 to 10.24 (pictogram rule, whiteboard odd node, iso labels and band, keynote card bodies, blueprint
dimensions), and after the iso props were rebuilt because their two output names had been transposed and
each film was briefly receipted against the other content set. Every id, hash and sheet hash above was read
from the receipt and the file on disk at that point, not copied from an earlier table.

Measured at frame 181 of the spacing set, violations before the fixes and after: swiss 6 -> 0,
whiteboard 1 -> 0, iso 2 -> 0, pictogram 2 -> 0, keynote 0 -> 0, blueprint 0 -> 0. No type size was
reduced to make anything fit; the fixes gave captions room (swiss two grid rows and a 1.4 line box,
whiteboard a shorter node grid with the caption below it) or declared the region where the caption
already sat.

## 10.7 Lineage and determinism

- Renderer: `node scripts/render-visual-language-video.mjs PROPS OUT_DIR BROWSER` and the batch
  equivalent, 182 frames at 30 fps, 1080x1920, about 28 seconds per film.
- The eight films re-rendered after the caption work produced the same MP4 sha256 as their earlier
  renders for every language the caption work did not touch, which is the evidence that the fixes
  did not quietly alter other films.
- Direction ids are immutable; each content set and each fix that changed a brief produced a new
  direction id, and the ledger records which.

## 10.8 Two environment limits, visible rather than footnoted

1. **No production aligner.** The sandbox has no `whisperx`; the pipeline reports
   `MediaError: model_missing`. Every film here is proved against the fixture aligner, not against
   a real transcript of real footage.
2. **Synthetic source.** The source asset is a synthetic 10 second clip with 48 aligned fixture
   words, built for this demonstration. Nothing here is Ammar's footage.

## 10.9 What this does not claim

These are synthetic demonstrations. Nothing in this document claims production-wide readiness,
and no asset was acquired, no credits were spent and nothing was published. The six languages are
proved to render, to hold their captions inside their declared regions, and to match their
receipts; they are not proved to be good editorial choices for any particular subject.

The contact sheets in `docs/operations/assets/round39/` are generated artefacts and are not
tracked in git: `.gitignore` excludes `*.jpg`, so the sheets exist on disk for review and the
commit history holds the films, the receipts and the defects they fix, not the sheets.

## 10.10 Reconciliation of the delivered archive: one film and one document were packaged from different times

The owner's independent review of `ClipForge-Round39-Videos.zip` found eleven of twelve MP4 hashes
matching this document and one mismatch: the archive carried `gps-04-dark-keynote.mp4` at
`c36a8c6312c2679ee0eff0fa013a5b9aef16590679aea37e6748f17afdc87954`, while the document inside the
same archive listed `008378073ad027f91573f32e8d1c93b870921f539a66cb7e309db5b8d525926d`.

The canonical artifact is the one in the archive, and the stale copy is the document.

Lineage, from the receipts and the commits rather than from either file:

| film | receipt | direction | sha256 | state |
| --- | --- | --- | --- | --- |
| GPS dark-keynote, cards carrying the node's own `value` as the marker | `f69e6ce6` | `direction-film-keynote-final20` | `008378073ad0...` | superseded at 12:16 EET |
| GPS dark-keynote, marker derived from the laid-out position | `268e77fc` | `direction-film-keynote-final21` | `c36a8c63...` | current, receipt on disk |

Ledger 10.26 records the change: the GPS set's node values run 4, 2, 1, 3, 5, so the footer markers
read out of sequence, and the marker was moved to the card's position. That fix re-rendered the film
and re-issued its receipt at 12:16, committed as `7f2498c`; the row in 10.3 was updated at 12:17 in
`6038b93`. The archive was assembled from a document copy taken at 12:14, three minutes before the row
was corrected, so the document describes the film it replaced.

What was done about it: this document is reissued from the current head, so 10.3 carries `268e77fc`
and `c36a8c63...`, and a manifest of the twelve delivered films now exists with their hashes measured
from the files on disk (`creative-motion-v3-round39-archive-manifest.md` and `.json`). The expected
hash was not changed to match a packaged file; the film in the archive was already the correct one and
the document was the artifact that had to move.

The manifest is deliberately careful about what a Round 39 receipt proves. Its authorization column
records the frame count, width and height that the receipt bound, and says so. It does not claim that
the authorization caused those bytes. That gap is the first finding in Round 40 section 7 and is being
closed there, not papered over here.

## 10.11 Full-frame caption re-measurement of the twelve delivered films

Round 40 section 9 changed the measurement from two sampled frames to every frame of the composition
and made coverage part of the report. Re-measured at 16:19, 16:21 and 16:24 EET with
`node apps/renderer/scripts/measure-visual-language-captions.mjs PROPS OUT ... [CHROME]`, every film
182 of 182 frames:

| content set | language | frames | caption measurements | violations |
| --- | --- | --- | --- | --- |
| GPS | swiss-motion | 182/182 | 546 | 0 |
| GPS | whiteboard | 182/182 | 76 | 0 |
| GPS | iso-infographic | 182/182 | 111 | 0 |
| GPS | dark-keynote | 182/182 | 103 | 0 |
| GPS | blueprint | 182/182 | 85 | 0 |
| GPS | pictogram-motion | 182/182 | 119 | 0 |
| spacing | swiss-motion | 182/182 | 546 | 72 |
| spacing | whiteboard | 182/182 | 76 | 0 |
| spacing | iso-infographic | 182/182 | 111 | 0 |
| spacing | dark-keynote | 182/182 | 103 | 0 |
| spacing | blueprint | 182/182 | 85 | 0 |
| spacing | pictogram-motion | 182/182 | 119 | 0 |

The defect: on the spacing set, swiss-motion draws statement-0, statement-1 and statement-2 outside
the bottom of their declared caption region on 43 of the film's 182 frames (frames 0 to 42), by up to
33.3 px, with the text box scrolling 14 px vertically. The two-frame sample looked at frames 91 and
181 and saw nothing, so the film carries clipped statement captions and its receipt records a clean
caption report. Eleven of the twelve films are clean on every frame; one is not. Reports:
`/tmp/params/rep2-{gps,sp}-<language>.json`.

Repairing the swiss statement layout is Round 40 section 5 work. The archive is reissued after that
repair, not before.
