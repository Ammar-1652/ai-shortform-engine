# Round 41 Hero audiovisual proof: what would count as proof

Written before anything is built, so the film cannot define its own standard afterwards. It states, for
each of the seven statuses, what evidence would let a reader accept the status, what would not, and
where the evidence lives. Anything I cannot claim is named at the end rather than left out.

## 0. The object under test

A labelled synthetic audiovisual fixture, not speech and not a transcript of anyone. Its timing is known
by construction and then re-derived from the audio it produced, which makes the alignment checkable
rather than asserted.

- Fixture `round41-heatpump-synthetic-v1`: 63 words in 5 beats, one tone burst per word, one pitch per
  beat, 27.2 s of audio (27,200,000 us), a declared 1.2 s of real silence after beat B3.
- The fixture records `synthetic: true`, `is_speech: false`, and the basis in words: "one tone burst per
  word, one pitch per beat; the timing below is the burst schedule".
- The declared table is re-derived from the encoded audio by onset detection (2 ms windows, threshold
  0.02 RMS, tolerance 2000 us). Measured today: 63 bursts for 63 words, worst deviation 1451 us, mean
  518 us, 9 of 126 edges over 1000 us, none over the tolerance.
- The film: `film-A.mp4`, 816 frames, 27,200,000 us, 1,432,291 bytes, built from a direction whose five
  beats carry the fixture's five beats.

## 1. The four constraints, and the test that would catch a breach

These are the owner's constraints. Each is paired with the thing that would fail if it were broken, so
that "we did not do that" is a check and not a promise.

1. **No model weights downloaded this tranche.** The fixture's alignment is derived by onset detection
   on a tone-burst audio track, and the table it produces is compared with the schedule the audio was
   generated from. No aligner runs, no weights are fetched. A breach would show as a network fetch in
   the build log or a weights path in the environment; the receipt records both as absent.
2. **Do not fix an interval mismatch by stretching every graphic to the full film.** The film's drawing
   schedule comes from the direction's beats, each with its own window, and the check asks each beat
   whether the thing the direction declares is on the frame at that beat. Stretching everything to the
   full film would still pass a duration check and would fail the per-beat presence check, which is why
   that check exists.
3. **Do not distribute a transcript's words proportionally across the audio and call that alignment.**
   The alignment claim rests on two independent descriptions of the same audio: the burst schedule the
   audio was built from, and the onsets detected in the encoded file. A proportional distribution is not
   an independent description and could not survive the detection comparison; the fixture's own verify
   step refuses to write a table when the two disagree beyond tolerance.
4. **Do not recompute a self-declared hash and call a scene authorized.** Integrity claims are checked
   against bytes, not against a document's opinion of itself: the delivered file is hashed from disk at
   verification time, and the scene is regenerated from the direction and compared byte for byte.

## 2. The seven statuses

Each is separate. A film can hold one and not the next, and no status may be inferred from the one
before it. The evidence column names the artifact a reader can open.

### 2.1 Rendered

**Claim:** this exact film file exists and was produced from this tree.
**Proof:** the file's bytes, its sha256 recomputed from the delivered file, its decoded frame count and
duration equal to the direction's own numbers (816 frames, 27,200,000 us), and the commit sha and tree
sha of the checkout that produced it.
**Not proof:** a render log line saying success, a single still, or a file that exists without a
recorded source tree.
**Artifact:** `film-A.mp4`, its sha256, the decode report, the source commit and tree.

### 2.2 Technically checked

**Claim:** checks that can fail were run against the delivered file and passed.
**Proof:** a report from a check that reads the delivered file rather than the props, with a per-beat
result rather than a summary, plus a plant showing the same check rejects a film built to be wrong.
Without the plant, a green check is a claim about the check, not the film.
**Not proof:** a check made only of absence checks (it cannot catch the right thing failing to appear);
a green run on a different tree; a check that was skipped and marked optional.
**Artifact:** the `verify_fixture_film.py` report, seven checks: duration, slate on every sampled frame,
quiet is silent in the film, no text before its beat, every beat draws what it declares, quiet holds its
beat, drawing survives phone scale; plus the refusal sweep from `prove_fixture_refusals.py`.

### 2.3 Artifact-integrity verified

**Claim:** the bytes a reader has are the bytes that were checked.
**Proof:** every sha256 in the record recomputed from the file on disk at verification time, and the
props' declared scene digest equal to the digest of the generated scene in the same tree. A fresh clone
must reproduce the same digests from the same commit.
**Not proof:** a digest the record declares about itself, or one computed by the script that wrote the
record without an independent recomputation.
**Artifact:** the digest table, the recomputation log, and the fresh-clone reproduction.

### 2.4 Direction-derived

**Claim:** the film's content comes from the Direction and not from the components' defaults.
**Proof:** a trace from every drawn object, numeral and word on the frame to the field in the direction
that carries it, and a sensitivity test with exact numbers rather than a procedure. For a one-field
change to beat B's text, the rebuilt film must satisfy all four of these, and the test fails on any one:
- frames before B's window start that differ from the original film: **0**, exactly.
- frames from B's window start to the last frame that differ: **every one of them**, and the count must
  equal (last frame - B's window start + 1), because the board accumulates the new text and nothing
  repaints over it.
- pixels that differ outside B's own lane rows, at 3840x2160: **0**, exactly. A change to one beat that
  moves a pixel in another beat's lane is a change that leaked.
- for a one-field change that does not persist (an animation's easing or its duration inside B's
  window): differing frames **all inside B's window**, count at most B's window length, and **0** frames
  after B's window end.
A sensitivity test that accepts any difference proves nothing; these four numbers are what "exactly
that place and nowhere else" means.
**Not proof:** the direction being present in the repository; a film that looks like the direction; a
scene regenerated from a direction nobody compared with the frames.
**Artifact:** the object-to-field trace table, and the one-field change with its before and after
frames.

### 2.4.1 The sensitivity test, measured

Both props built from the same direction, the same alignment, the same scene and the same content set,
with exactly one substantive field changed: `beats[3].display_values[0].value`, `10%` to `12%`. The two
props differ in that field, in its derivation record and in the props fingerprint, and in nothing else.
Both rendered at 270 wide, 816 frames each, compared frame by frame at 480x270.

- frames before B4's window start that differ: **0**
- frames from B4's window start to the last frame that differ: **283 of 283**, every frame
- pixels that differ outside B4's own lane: **0**
- pixels that differ inside B4's own lane: **44,598**

All four land on the numbers written above them before the test ran, so the film is direction-derived at
the field level: the change appears where the direction says and nowhere else.

One finding the test produced that is not about sensitivity. The first attempt changed
`beats[3].claim_word` from `10%` to `12%` and the props came out **identical** - zero differences. The
direction carries the same numeral twice, once as an editorial `claim_word` and once as the drawn
`display_values[0].value`, and only the second reaches the film. A field that reads as the beat's claim
and is silently ignored is the same defect as a rule with two copies: two places to change one thing,
and the film follows whichever the builder happened to read. It belongs on the gap list.

### 2.5 Source-led

**Claim:** every quoted numeral is a restatement of a named source, at a named locator, in the source's
own words.
**Proof:** for each numeral, the source, the locator (page, section, table), the quoted sentence, and the
check that the on-screen numeral is the one the source states. The claim registry hashes the quoted text
so a reader can re-fetch and compare.
**Not proof:** a source named without a locator; a source whose text does not contain the number; a
number that appears in the film because it appears in the direction.
**Status for this film: NOT CLAIMABLE.** The fixture's words are a labelled synthetic script, not a
statement about the world, and its numerals are the heatpump script's, carried from the direction
without a source locator behind them. A film built on a synthetic fixture can be direction-derived and
cannot be source-led. This is the status I expect to have to leave unclaimed, and it must not be
collapsed into "checked".

### 2.6 Creatively reviewed

**Claim:** a person watched the delivered file and judged it.
**Proof:** a named reviewer, the sha256 of the file they watched, the frame numbers they looked at, and
their own words on each beat: what the beat drew, whether it read, and what they would change.
**Not proof:** my own eye, a checklist I filled in, or a review of a still instead of the film.
**Artifact:** the review record, with the file digest it applies to. Not yet produced; this one cannot
be produced by me.

### 2.7 Human approved

**Claim:** the owner approved this artifact.
**Proof:** the owner's own explicit approval, in their own channel, of the file at this sha256.
**Not proof:** my report, the main agent's relay, an absence of objection, or approval of an earlier cut
with the same name.
**Artifact:** the approval, quoted with its date, against the digest. Not yet produced.

## 3. The audiovisual claim, with its tolerance stated before measuring

The checks in 2.2 prove the film is not early, that a quiet is silent and that each beat draws what it
declares. None of them says how close a visual change is to the audio it belongs to, which is the whole
of "audiovisual". This section fixes the metric, the tolerance and the plant before any number is taken.

**The metric, per beat.**
- Audio onset: the first word's onset for that beat, in microseconds, from the fixture's burst schedule,
  which is independently re-derived from the encoded audio (worst deviation 1451 us, tolerance 2000 us).
- Visual onset: the first frame of the delivered film at which that beat's own row band gains ink beyond
  the value it settled at in the previous beat. Measured from the delivered file, not from the props.
- Offset: (visual onset frame / 30) - (audio onset / 1,000,000), reported in milliseconds, positive when
  the picture arrives after the sound.

**The tolerance: 66.7 ms, which is two frames at 30 fps, in both directions.** The film quantizes to
frames and the audio does not, so one frame (33.3 ms) is the floor of what any frame-based film can
achieve and a tolerance below it would fail every correct film. Two frames allows the quantizer plus one
frame of easing before a beat's ink crosses the detection threshold. A beat outside plus or minus 66.7 ms
fails. This number is fixed here, before the measurement, and does not move afterwards.

**The claim level is beat, not word, and here is why.** The film draws a beat's text as one row group
with no per-word reveal, so there is no visual event to pair with a word onset. Reporting per-word
offsets would mean pairing every word in a beat with the same beat-level visual event and calling the
result a per-word measurement. That is the same error as distributing a transcript's words
proportionally across the audio: a number that looks like alignment and is not. So the per-word offsets
are not reported, and their absence is a stated limit of this proof, not an omission.

**The plant: 300 ms, on one beat.** Rebuild one cut with beat B3's visual start moved 9 frames late,
300 ms at 30 fps. The check must report B3 at about +300 ms and fail on it, and must keep the other four
beats inside the tolerance, which proves the check localizes a shift rather than failing everything
whenever anything is wrong. A tolerance that cannot be shown to fail a 300 ms shift is not a tolerance.

### 3.1 First pass on `film-A.mp4`, under this metric

Taken from the delivered file, decoded at 960x540, with the change threshold at 0.05 mean absolute
difference per frame against an encoder noise floor of 0.0008.

| beat | audio onset | picture changes at frame | offset |
| --- | --- | --- | --- |
| B1 | 0 us | 0 | 0.0 ms |
| B2 | 5,920,000 us | 166 | -386.7 ms |
| B3 | 13,440,000 us | 403 | -6.7 ms |
| B4 | 17,760,000 us | 533 | +6.7 ms |
| B5 | 25,280,000 us | 750 | -280.0 ms |

Two beats, B2 and B5, are outside the 66.7 ms tolerance under this metric; B3 and B4 are within 7 ms.
The number is reported before it is explained, and one thing has to be settled before these are called
film defects rather than metric artefacts: B2's picture begins changing at frame 166 and B5's at 750,
which are the ends of the previous beats' declared windows, not the starts of their own (178 and 758).
So the metric is catching the last movement of the beat before, unless that movement is the transition
itself. Two things settle it, and both are owed before any verdict:
- the plant: the 300 ms shifted cut must read about +300 ms on the beat that was moved, which proves the
  metric tracks a known shift;
- a second metric on each beat's own lanes, which asks when that beat's row band gains its own ink,
  independent of the whole-frame difference.
Until both are in, the table above is a measurement and not a verdict, and I am not labelling any beat
out of sync on it.

## 4. What I expect to claim, and what I expect not to

- Claimable by me, with the artifacts named above: rendered, technically checked, artifact-integrity
  verified, direction-derived.
- Not claimable by me, and I will not label it: source-led, because the fixture is synthetic and its
  numerals have no source locator.
- Not claimable by me at all: creatively reviewed and human approved. Those need a person, and a review
  of a still is not a review of a film.

## 5. The one thing that would falsify the whole proof

If the fixture's declared timing and the timing detected in its own audio disagree beyond tolerance, or
if the film's frames do not change when the direction changes, then the film proves nothing about
direction-to-execution regardless of how many checks are green. Both are tested first, before any
status is claimed.
