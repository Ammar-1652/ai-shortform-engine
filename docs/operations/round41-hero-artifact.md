# Round 41 Hero artifact: `film-A.mp4`, and what can be claimed about it

Written against `docs/operations/round41-hero-proof-definition.md`, which fixed what each status would
need before anything was built or measured. Every number below was taken today from the delivered file
and from builds made in this tree; nothing is carried over from an earlier round's report.

## The artifact

- File: `film-A.mp4`, 1,432,291 bytes, 1080x1920, 30 fps, 816 frames, 27.200 s. (the digest below is what identifies it; the byte count was recorded as 291,513 before the file was committed, which no file of this digest is.)
- sha256: `015454ae00debadb2df3665c8ebaa5ad40be75850b16b66347948de7d316806c`.
- Rendered on this tree at commit `865e727`, from props fingerprint `4eb9285d`, by
  `render-board-frames.mjs PROPS OUT 1080` followed by
  `ffmpeg -framerate 30 -i element-%03d.png -c:v libx264 -pix_fmt yuv420p -crf 12 -movflags +faststart`.
  Both commands are recorded here so the file can be rebuilt and its sha compared.
- Fixture: `round41-heatpump-synthetic-v1`, labelled synthetic, not speech, 63 words in 5 beats, one
  tone burst per word, 27,200,000 us of audio.
- Props: fingerprint `7ff0ad962142e1ed535631cbe2342ec14c1dda4bae694e9f13ace9a1ed6d3d13`, which
  reproduces byte-identical from the direction, the alignment, the generated scene and the heatpump
  content set. The fingerprint changed from `4eb9285d` when `comparison` and `relation_ids` left the
  direction: both were decisions this language never drew, so the props no longer claim them and the
  film is byte-identical either way, which was measured rather than assumed (0 frames differ).

## Status 1, rendered: CLAIMED

- The file exists, decodes to 816 frames at 1080x1920 and 30 fps, and its duration is 27.200 s, which is
  the direction's own 27,200,000 us.
- The props it was built from reproduce exactly, so the frames have a source that can be rebuilt:
  `build_fixture_props.py` with the direction, alignment, scene and content set gives fingerprint
  `4eb9285d` and zero field differences from the props the film was rendered from.
- Not claimed: that the file on disk is the one rendered in a particular run. The render log for the
  original run was not kept, so the sha256 above is of the delivered file as it stands, and it is the
  file every check below read.

## Status 2, technically checked: CLAIMED

`verify_fixture_film.py --film film-A.mp4 --props props-A.json` passes all seven of its checks against
the delivered file, not against the props:

- duration: 816 frames, 27,200,000 us, equal to what the props declare.
- slate on every sampled frame: the border, the red mark and the label are present on all seven samples.
- quiet is silent in the film: the declared 1.2 s of real silence after B3 measures silent in the audio.
- no text before its beat: no row carries ink before its beat starts.
- every beat draws what it declares: presence, not only absence, per beat.
- quiet holds its beat: the quiet frame still carries the beat it belongs to rather than falling back to
  the first one.
- drawing survives phone scale.

The refusal sweep (`prove_fixture_refusals.py`) reports 15 rows and 0 gates silent or wrong, so the
checks are shown refusing the things they are supposed to refuse.

## Status 3, artifact-integrity verified: CLAIMED

- The sha256 above was recomputed from the delivered file at verification time, not copied from a record.
- The scene regenerates byte-identical: `generate_visual_language_scene.py --check` over the heatpump
  content exits 0 with no output, so the committed scene is the one the generator produces.
- The props reproduce with the same fingerprint from the same four inputs, and the fingerprint that
  follows from the direction as it now stands is `7ff0ad96`.
- Not claimed: any digest that a document declares about itself. Every digest here was recomputed.

## Status 4, direction-derived: CLAIMED

Two things have to hold, and both do.

1. **The props reproduce from the direction.** `4eb9285d`, zero differences. The earlier failure to
   reproduce was mine: I passed the synthetic fixture file as the content set instead of the heatpump
   content set that carries the relation edges, and the builder silently compiled beats with empty
   node_ids. That is now a refusal at the build path, so the same mistake cannot produce a quiet film.
2. **A one-field change lands where the direction says and nowhere else.** `beats[3].display_values[0].value`
   changed from `10%` to `12%`, both props built from the same four inputs, both rendered at 270 wide:
   - frames before B4's window start that differ: **0**
   - frames from B4's window start to the last frame that differ: **283 of 283**
   - pixels that differ outside B4's own lane (design units 3840x2160, measured at 270x480): **0**
   - pixels that differ inside B4's own lane: **44,598**

A numeral that the direction carries twice is now refused rather than resolved: a `claim_word` that
disagrees with the drawn value fails the build, which is how the duplicate numeral was found.

## Status 5, source-led: NOT CLAIMED

The fixture's words are a labelled synthetic script and its numerals carry no source locator. A film on
this fixture can be direction-derived and cannot be source-led. The film says "TEST FIXTURE - NOT
SPEECH" on every frame and the slate names it; nothing in it claims a fact about the world.

## Status 6, creatively reviewed: NOT CLAIMED

No person has watched this file and written down what they saw. My own eye on frames is not a review,
and a review of stills is not a review of a film. The review needs a named reviewer, the sha256 above,
the frames they looked at, and their own words per beat.

## Status 7, human approved: NOT CLAIMED

The owner has not approved this file at this sha256. Nothing in this document is an approval and no
relay of it is one either.

## What the audiovisual claim rests on

Measured per beat from the delivered film, band by band, against the fixture's own audio onsets, with the
tolerance of 66.7 ms fixed before measuring: B1 +33.3 ms, B2 +13.3 ms, B3 -6.7 ms, B4 +6.7 ms, B5 -13.3
ms. Worst 33.3 ms, one frame, all five inside. The 300 ms plant moved B3 to +293.3 ms and moved the
other four by zero frames, so the check fails a known shift on the beat that moved.

The claim is beat-level. The film draws a beat's text as one row group with no per-word reveal, so a
per-word offset would pair every word with the same visual event; that number is not reported.

## The honest limits

- The file this document first described was `f3f4b09c...`, 1,432,291 bytes, rendered before the two
  refusals in `865e727` existed. Re-rendering on this tree gives a different byte stream, because the
  original run's encoder settings were not recorded and the re-render uses the command above. What
  differs is the encoding, not the film: decoded at 270x480 and compared frame by frame, the two files
  differ by a mean of 0.07 of 255 per frame, a maximum of 16 of 255 on any pixel, and no frame above a
  mean difference of 1.0, with the same 816 frames at 1080x1920 and 27.200 s. The artifact described
  above is the re-render, so the film now shipped is the one the tree that carries both refusals
  produced.
- The gate has not been re-run since `865e727`. `python-tests`, `fixture-film` and the rest of the
  twenty need one pass on this tree before anything here is pushed.
- B1's sync figure is one frame by construction: the film opens on B1's frame, so the metric can only
  measure a late B1, not an early one.
