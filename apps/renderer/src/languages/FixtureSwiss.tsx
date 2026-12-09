/**
 * The fixture variant of swiss-motion: the same palette and grid, a frame that can change.
 *
 * This is a new variant, not a rewrite of SwissMotion. The six diagnostic heatpump films were measured
 * on swiss-motion and they stay what they are; this one exists because a direction can now say that a
 * beat is drawn differently from its neighbours, and a template that draws every beat the same way is
 * what made the film read as a slide.
 *
 * Three frames:
 *  - stacked: index numeral, title, and ruled rows, the active row in ink and the rest quiet. The
 *    number sits flush right, on the title's right edge, at headline size, so it is the largest thing
 *    in its row rather than a small mark in the corner of a row built for a sentence.
 *  - solo: the number and nothing else. No index, no title, no rules. A beat declared alone against
 *    nothing has to look alone, or two numbers of equal weight in adjacent rows read as a table.
 *  - graphic: index numeral, title, and one open drawing field where the rows would be. A beat that
 *    draws has nowhere to draw in a frame made of rows, which is how B1 came out as a title over three
 *    empty rules: the film's opening beat drew nothing because the frame had no field for a drawing.
 *
 * Right to left is the layout's starting point, not a text-align afterthought: the eye enters at the
 * right edge, where the title is, and every row inherits that edge.
 */

import { AbsoluteFill, useCurrentFrame } from "remotion";

import { FixtureGraphic } from "./FixtureGraphic.js";
import type { Scene } from "./scene.js";
import { tokens } from "./tokens.js";

export type FixtureDisplayValue = {
  value: string;
  label: string;
  dir: "ltr" | "rtl";
};

export type FixtureBeat = {
  beat_id: string;
  start_frame: number;
  end_frame_exclusive: number;
  display_mode: "number_only" | "sentence" | "comparison" | "none";
  display_text: string;
  display_values?: FixtureDisplayValue[];
  frame_mode: "stacked" | "solo" | "graphic";
  graphic_kind?: string | null;
  graphic_start_frame?: number | null;
  graphic_end_frame?: number | null;
  graphic_anchor_frame?: number | null;
};

export type FixtureQuiet = { beat_id: string; start_frame: number; end_frame: number };

export type FixtureSwissProps = {
  scene: Scene;
  beats: FixtureBeat[];
  /** Declared silences. A quiet holds the frame of the beat it belongs to for its whole interval. */
  quiets?: FixtureQuiet[];
  /** The number's size in solo frames, in px at 1080x1920. Chosen by eye, stated here once. */
  soloNumberSize?: number;
};

const MARGIN = 72;
const PAPER_W = 1080 - 2 * MARGIN;
const PAPER_H = 1920 - 2 * MARGIN;

// Chosen by eye at 1080x1920, not by a fit rule. Measured ink of "60%" on the B3 solo frame:
// 460 px -> x 63..954, and x 63 is 9 px LEFT of the paper edge at 72: the number left the page.
// 400 px -> x 180..955, fits, but ink height drops to 293 and the page stops reading as one subject.
// 430 px -> x 122..954, ink 832x315, 50 px clear of the paper's left edge and 54 px of its right edge.
// At 430 the number fills the paper's width with an even margin and nothing else is on the page.
export const DEFAULT_SOLO_NUMBER_SIZE = 430;

// Optical centring, measured rather than assumed. Centred geometrically, the ink of "60%" at 430 px
// sat 12.5 px BELOW the paper's centre (ink y 815..1130 against a centre of 960), because the line box
// carries room the digits do not fill. A single numeral wants its optical centre a little above the
// geometric one, so the ink is lifted by this fraction of the size: 33 px at 430, which puts the ink
// centre 20 px above the paper's centre.
export const SOLO_OPTICAL_LIFT_RATIO = 0.0756;

export function FixtureSwiss({ scene, beats, quiets = [], soloNumberSize = DEFAULT_SOLO_NUMBER_SIZE }: FixtureSwissProps) {
  const frame = useCurrentFrame();
  const t = tokens("swiss-motion");
  const insideBeat = beats.findIndex((beat) => frame >= beat.start_frame && frame < beat.end_frame_exclusive);
  // Between beats the film is in a declared silence, and a silence belongs to the beat that just
  // ended: the frame holds that beat rather than falling back to the first one, which is what turned
  // the quiet after the 60% into a jump back to index 01 and an empty page.
  const quietBeatId = quiets.find((quiet) => frame >= quiet.start_frame && frame < quiet.end_frame)?.beat_id;
  // A declared quiet names the beat it holds. An undeclared gap between two beats holds the beat that
  // just ended, because the alternative is what a fallback to beats[0] produced: at 13.1 s, between B2
  // and B3, the page went back to index 01 and drew the opening again.
  const lastStarted = beats.reduce((found, beat) => (beat.start_frame <= frame ? beat : found), beats[0]);
  const held = insideBeat >= 0
    ? beats[insideBeat]
    : (quiets.find((quiet) => frame >= quiet.start_frame && frame < quiet.end_frame)
        ? beats.find((beat) => beat.beat_id === quietBeatId)
        : lastStarted);
  const active = held ?? beats[0];
  if (!active) {
    // A film with no beats is a composition error, not an empty page to render quietly.
    throw new Error("swiss-motion-fixture needs at least one compiled beat");
  }
  const activeNumber = String(beats.findIndex((beat) => beat.beat_id === active.beat_id) + 1).padStart(2, "0");

  // The grid is constant and the words arrive: a row exists from the first frame, but it is a bare
  // rule until its beat is reached. Otherwise the whole film's text is on screen from beat two and the
  // last beat cannot land, because the viewer has been reading its last line for twenty seconds.
  const rows = beats.filter(
    (beat) =>
      beat.frame_mode === "stacked" && (beat.display_text !== "" || (beat.display_values?.length ?? 0) > 0),
  );
  const rowTop = MARGIN + 822;
  const rowHeight = (PAPER_H - 822 - MARGIN) / Math.max(1, rows.length);

  const indexAndTitle = (
    <>
      <div
        style={{
          position: "absolute",
          left: MARGIN,
          top: MARGIN,
          width: PAPER_W,
          color: t.ink,
          fontFamily: t.fontLatin,
          fontSize: 260,
          lineHeight: 0.9,
          fontWeight: 700,
          letterSpacing: "-0.03em",
        }}
      >
        {activeNumber}
      </div>
      <div
        style={{
          position: "absolute",
          left: MARGIN,
          top: MARGIN + 380,
          width: PAPER_W,
          textAlign: "right",
          direction: "rtl",
          color: t.ink,
          fontFamily: t.fontArabic,
          fontSize: t.type.headline,
          lineHeight: 1.15,
          fontWeight: 700,
        }}
      >
        {scene.title}
      </div>
    </>
  );

  return (
    <AbsoluteFill style={{ backgroundColor: t.surfaces[0] }}>
      <div
        data-fixture-paper="true"
        style={{
          position: "absolute",
          left: MARGIN,
          top: MARGIN,
          width: PAPER_W,
          height: PAPER_H,
          backgroundColor: t.surfaces[1],
        }}
      />

      {active.frame_mode === "solo" ? (
        <div
          data-fixture-frame="solo"
          style={{
            position: "absolute",
            left: MARGIN,
            top: MARGIN,
            width: PAPER_W,
            height: PAPER_H,
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            paddingRight: 48,
            boxSizing: "border-box",
            transform: `translateY(-${Math.round(SOLO_OPTICAL_LIFT_RATIO * soloNumberSize)}px)`,
          }}
        >
          <span
            style={{
              color: t.ink,
              fontFamily: t.fontLatin,
              fontSize: soloNumberSize,
              lineHeight: 0.9,
              fontWeight: 700,
              letterSpacing: "-0.02em",
            }}
          >
            {active.display_text}
          </span>
        </div>
      ) : active.frame_mode === "graphic" ? (
        <div data-fixture-frame="graphic" style={{ position: "absolute", inset: 0 }}>
          {indexAndTitle}
          <FixtureGraphic
            kind={active.graphic_kind ?? null}
            startFrame={active.graphic_start_frame ?? null}
            endFrame={active.graphic_end_frame ?? null}
            anchorFrame={active.graphic_anchor_frame ?? null}
          />
        </div>
      ) : (
        <div data-fixture-frame="stacked" style={{ position: "absolute", inset: 0 }}>
          {indexAndTitle}
          {rows.map((beat, index) => {
            const isActive = beat.beat_id === active?.beat_id;
            const reached = frame >= beat.start_frame;
            const numberOnly = beat.display_mode === "number_only";
            const comparison = beat.display_mode === "comparison";
            const colour = isActive ? t.ink : t.quiet;
            return (
              <div
                key={beat.beat_id}
                data-fixture-row={beat.beat_id}
                data-fixture-row-reached={reached ? "true" : "false"}
                style={{
                  position: "absolute",
                  left: MARGIN,
                  top: rowTop + index * rowHeight,
                  width: PAPER_W,
                  height: rowHeight,
                  borderTop: `2px solid ${t.ink}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "flex-end",
                  paddingRight: 48,
                  boxSizing: "border-box",
                }}
              >
                {!reached ? null : comparison ? (
                  // Two values of equal weight, the first read at the right edge, separated by the
                  // grid's own hairline rather than by the word "against". Each side is a column of
                  // value over label so both values sit on one baseline; the first side's label line
                  // is held open and empty so the pair lines up.
                  <div
                    data-fixture-comparison={beat.beat_id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      // In an RTL row the main axis runs right to left, so flex-start is the right edge:
                      // the pair hangs off the same edge as the title. flex-end here left a 75 px gap at
                      // the right and pushed the label off the paper on the left.
                      justifyContent: "flex-start",
                      direction: "rtl",
                      width: "100%",
                    }}
                  >
                    {(beat.display_values ?? []).map((side, sideIndex) => (
                      <div key={sideIndex} style={{ display: "flex", alignItems: "center" }}>
                        {sideIndex > 0 ? (
                          <span
                            style={{
                              display: "block",
                              width: 2,
                              height: t.type.headline * 1.3,
                              backgroundColor: colour,
                              opacity: 0.28,
                              marginLeft: 36,
                              marginRight: 36,
                            }}
                          />
                        ) : null}
                        <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
                          <span
                            style={{
                              color: colour,
                              fontFamily: side.dir === "ltr" ? t.fontLatin : t.fontArabic,
                              fontSize: t.type.headline,
                              lineHeight: 1.1,
                              fontWeight: 700,
                              direction: side.dir,
                              unicodeBidi: "isolate",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {side.value}
                          </span>
                          <span
                            style={{
                              color: colour,
                              fontFamily: t.fontArabic,
                              fontSize: t.type.body,
                              lineHeight: 1.3,
                              direction: "rtl",
                              marginTop: 10,
                            }}
                          >
                            {side.label === "" ? "\u00a0" : side.label}
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <span
                    style={{
                      color: colour,
                      fontFamily: numberOnly ? t.fontLatin : t.fontArabic,
                      fontSize: numberOnly ? t.type.headline : t.type.body,
                      lineHeight: 1.2,
                      fontWeight: numberOnly ? 700 : 400,
                      direction: numberOnly ? "ltr" : "rtl",
                      unicodeBidi: "isolate",
                      textAlign: "right",
                    }}
                  >
                    {beat.display_text}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </AbsoluteFill>
  );
}
