# Round 41: does a Direction drive the render?

This is the receipt for the round. It records what was proven, what was found, what the rules now are,
and what is still open. It is written to be read without a conversation around it.

## 1. What the round set out to prove

That a creative Direction actually drives the render, rather than a film that only looks done. The
test is not whether a film passes its checks; it is whether a change in the Direction appears in the
frames, and whether a film that is wrong fails something. Every finding below is a case where a film
reported success while the number it was paced by came from somewhere other than the Direction.

## 2. The five layers, each with its number

One rule, five copies. Each copy let a film pass while the pace came from somewhere else.

### 2.1 The reading rate: 1.9x

The board builder paced its beats at 300 words a minute. The renderer's caption schedule charged a
per-character allowance (cjk/4.5 + other/15 + 1.5 s) that comes to about 1.9 times what 300 wpm gives.
The engine held two standards 1.9x apart and called both of them readable. At 300 wpm all eight beats
of the two accepted board films came out at exactly their own requirement, with zero frames of slack:
the budget was the rule, so the rule could never fail them.
What stops it now: one rate, 180 words a minute, in `src/clipforge/hero/reading_rate.py`, read by the
props builders and by `scripts/generate_reading_rate.py`, which writes the renderer's own copy. A
change to the rate is one edit, and `scripts/reading_budget_report.py` prints every published film at
300, 230 and 180.

### 2.2 The props builder's own copy: 160 frames

`scripts/build_visual_language_props.py` carried its own per-character copy of the reading rule, so
the TypeScript schedule said the GPS blueprint was 688 frames while the props the renderer was given
said 848. The film rendered the props. The 160-frame divergence was invisible to every check, because
the checks read the props too.
What stops it now: the builder calls `reading_rate.reading_frames`, and `check_visual_language_motion`
compares the plan in the props against the schedule the composition itself computes, frame for frame,
and refuses a film whose props carry no declared reveal plan.

### 2.3 The board's beat budgets: 148 frames

The board directions' `min_frames` were written from the builder's 300 wpm copy. Against the one rule
the spacing film was 403 frames where the rule asks 551, a 148-frame shortfall spread across five
beats; the heatpump film was 278 where the rule asks 386. The spacing ledger recorded the 403-frame
film, so the beat-timeline check was green about a film that no longer existed.
What stops it now: `scripts/build_board_props.py` computes each beat's window and refuses a direction
whose `min_frames` is not that number, and refuses any line that does not get its own charge after it
lands. The ledger is measured from the mounted composition, not written by hand.

### 2.4 The motion floor, written twice: 827 frames at 19 percent

The floor was a share: at least 40 percent of frame pairs must differ. It existed twice, once in
`scripts/check_board_motion.py` and once in `scripts/check_visual_language_motion.py`, and neither
version enforced holds. The pre-fix GPS blueprint cut is 904 frames; its sheet stops changing at frame
76 and frames 76..903 are byte-identical, 827 consecutive frames, 833 of 903 pairs identical, 7.8
percent of sheet pairs differing. Measured on whole frames, with the caption changing, 19 percent of
pairs differ, which is above nothing and below the floor only by luck of arithmetic. Meanwhile the
re-timed spacing film, which draws five times and pauses so its words can be read, sat at 32.5 percent
and failed the same floor. A share cannot tell a dead film from a paced one.
What stops it now: one rule, `src/clipforge/hero/motion_rule.py`, called by both checks. Every frame
pair inside a declared draw differs; every declared hold is byte-identical throughout; no run of
identical frames anywhere exceeds 90, three seconds at 30 fps; the moving share is reported and gates
nothing. The rule is tested against the films it has to separate: the 904 cut fails at 827, a frozen
tail relabelled as a declared hold fails at 259, a hold that drifts by one frame fails, a stalled draw
fails, and the 688 cut passes at a longest run of 8.

### 2.5 The unit a caption is charged in: six beats, 100 to 170 frames

The reading charge was taken from a beat's whole text and paid as one still tail, so any beat whose
charge exceeded 90 frames could not satisfy the motion rule at all: after its last ink there was
nothing left to move. Six beats were in that state, with charges of 100, 100, 110, 100 and 170 frames
and one graphic beat whose caption could not land until its curve finished. Pacing could not fix them;
the unit was wrong.
What stops it now: the unit of reading is the line. Each line is charged from its own landing
(`reading_rate.line_charge_violations`), and a beat's window is its last line's landing plus the larger
of that line's charge and 70 frames (`reading_rate.line_floor`, `MIN_SETTLE_FRAMES = 70`). The window is
the construction's number, not a budget a direction can spend, and `build_board_props.py` refuses a
direction that disagrees with it. A caption may land while the thing it captions is still being drawn,
so the beat's remaining ink can keep moving under a settled caption; what stays refused is a caption
naming something the board has not started to draw.

## 3. The films

All four rendered at 390 and 1080 from source stills at 30 fps. Longest static run measured on source
stills, not on the encoded file: x264 dithers, and the same three board films read a longest run of 2
frames from their mp4s. The reasoning is in the check, at the function that hashes frames.

| film | was | now | longest run (limit 90) | moving share | why the length changed |
| --- | --- | --- | --- | --- | --- |
| GPS blueprint | 904, sheet still for 827 frames | 688 | 8 | 95.6% of sheet pairs | each statement's window now draws its own plate; the 848 cut was the first fix and the 688 is that cut paced at 180 wpm |
| spacing whiteboard | 403, paced at 300 wpm | 572 | 84 | 36.1% | each beat's window is its last line's landing plus the larger of that line's charge and 70 |
| heatpump whiteboard | 278, paced at 300 wpm | 378 | 71 | 44.0% | same construction |
| gps-whiteboard | 452, paced at 300 wpm | 622 | 85 | 50.9% | same construction, first paced at 180 wpm (628) and then set by the construction |

Per-beat settle, target 84, cap 90. The two beats at target are the two whose last line charges more
than 70, so their settle is their charge and their ink is paced to hold it at 84.

| film | beat | settle | last line's charge |
| --- | --- | --- | --- |
| spacing | b1-hook | 70 | 60 |
| spacing | b2-curve | 84 | 100 |
| spacing | b3-pooled | 70 | 50 |
| spacing | b4-gap | 70 | 60 |
| spacing | b5-close | 70 | 30 |
| heatpump | b1-hook | 70 | 60 |
| heatpump | b2-efficiency | 70 | 60 |
| heatpump | b3-shares | 70 | 50 |
| gps-whiteboard | b1-hook | 70 | 30 |
| gps-whiteboard | b2-clock | 80 | 80 |
| gps-whiteboard | b3-offset | 84 | 90 |
| gps-whiteboard | b4-fix | 70 | 20 |

Content rules held in every cut: no pair anywhere; 11.4 km as the consequence of the 38 microseconds
with the multiplication on the sheet; 2.0 metres as the specification of the broadcast signal, labelled
as such, with the daily global average and the 95 percent, gps.gov credited on frame, written 2.0; no
phone accuracy figure; NIST credited for the 38 microseconds; every quoted numeral sourced on its frame.

## 4. The rules as they now stand

Stated so an agent can apply them without reading the code. Each names its one home.

1. **The rate is 180 words a minute.** `src/clipforge/hero/reading_rate.py`, `READING_WORDS_PER_MINUTE`.
   Words are the whitespace-separated words of the text a beat itself newly draws.
2. **A line is charged from its own landing.** `reading_rate.line_charge_violations`. A line that lands
   on frame F must be complete and still for at least its own charge before the window ends. A charge
   counted from the window's start is not a charge: `reading_rate.charge_after_legibility`.
3. **A beat's window is its last line's landing plus the larger of that line's charge and 70 frames.**
   `reading_rate.line_floor`, `MIN_SETTLE_FRAMES = 70`. `build_board_props.py` refuses a direction whose
   `min_frames` is not this number.
4. **The settle target is 84 and the cap is 90.** `motion_rule.SETTLE_TARGET` and
   `motion_rule.MAX_STATIC_RUN`. The cap gates; the target does not. A beat at 84 has six frames of
   headroom; a beat at 90 is passing and fragile.
5. **The motion rule.** `motion_rule.judge`, called by `scripts/check_board_motion.py` and
   `scripts/check_visual_language_motion.py`. Draws must move on every frame pair; declared holds must
   be byte-identical; no identical run may exceed 90; the moving share is reported and gates nothing.
   Frames are hashed from source stills, never from the encoded file.
6. **An unmeasured numeral is refused before the film renders.** `apps/renderer/src/languages/advancePreflight.ts`,
   called from `calculateMetadata` in `src/hero/Root.tsx`. A React throw does not fail a Remotion render
   (it yields a fully transparent frame and exit 0); `calculateMetadata` does, and it is where a refusal
   belongs if it must fail a film.
7. **A caption may land while its subject is still being drawn, but not before the subject has begun.**
   `build_board_props.py`, the caption-after-subject guard.

## 5. What is not proven and what is not done

- Nothing is pushed. The branch `wip-blueprint-v1` is eight commits ahead of the remote tip `004d3d6`
  and fast-forward. No merge, no publish, PR #39 untouched.
- The deploy key is outstanding: a keypair exists at `~/.ssh/id_clipforge` and its public key has been
  sent, but it is not registered, and no push has been attempted against a credential that would fail.
- The gate record in this commit's tree is 20 of 20 on tree `d7c072028ae5`, working tree clean. This
  report is a document added after that record; it changes no code, no direction and no check.
- Four of the six directions in the tranche have not been started. The Hero audiovisual proof, the
  creative decision sensitivity pass, the visual repairs, the rebuilt matrix and the creative review
  have not been started.
- The 1080 films are rendered at 1080 wide and scaled to 1920 high from the composition's own 1080x1920
  frames; the 390 films are the same frames scaled to 390x692. Neither is a re-layout.

## 6. The honest gap list

- **The sentence-caption lane on the board.** A board sentence is written in the drawing lanes and its
  reading charge is now paid per line, which is right for how a hand writes. But the caption band on
  the board carries only the source credit, so a sentence beat has no caption-band object at all, and
  a check that looks for a caption where the band is will find none. That is a modelling gap, not a
  film defect, and it is the one the parent named.
- **The stagger is coupled to the renderer's first frame.** A write-lines line's first frame is the
  state it starts from, so the next line is first visible one frame after its stagger. The directions
  use `stagger = frames - 1` to make the draw continuous. Nothing in the component states that rule,
  so a change to how the first frame is drawn would silently open a one-frame hole in every multi-line
  beat, and the motion check would catch it only as a violation with no explanation.
- **Two numbers that must stay ordered.** `MIN_SETTLE_FRAMES = 70` and `SETTLE_TARGET = 84` are related
  by intent and by nothing else. If the settle target is lowered below the minimum settle, every beat
  breaks at once.
- **Two of the three board directions have no beat ledger.** `beat-timeline` guards the spacing film
  only; the heatpump and gps-whiteboard films have no measured ledger, so nothing compares their beat
  budgets to a film that was actually mounted.
- **The blueprint's charge is measured from a reveal, not from a landing.** `REVEAL_FRAMES` gives the
  blueprint a 22-frame reveal, and its charge is counted from there. That is the same rule expressed
  for a caption that arrives whole rather than line by line, and the two expressions are not yet one
  function.
