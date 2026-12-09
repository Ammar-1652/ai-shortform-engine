/**
 * The fixture variant of swiss-motion: the same palette and grid, a frame that can change.
 *
 * This is a new variant, not a rewrite of SwissMotion. The six diagnostic heatpump films were measured
 * on swiss-motion and they stay what they are; this one exists because a direction can now say that a
 * beat is drawn differently from its neighbours, and a template that draws every beat the same way is
 * what made the film read as a slide.
 *
 * Two frames:
 *  - stacked: index numeral, title, and ruled rows, the active row in ink and the rest quiet. The
 *    number sits flush right, on the title's right edge, at headline size, so it is the largest thing
 *    in its row rather than a small mark in the corner of a row built for a sentence.
 *  - solo: the number and nothing else. No index, no title, no rules. A beat declared alone against
 *    nothing has to look alone, or two numbers of equal weight in adjacent rows read as a table.
 *
 * Right to left is the layout's starting point, not a text-align afterthought: the eye enters at the
 * right edge, where the title is, and every row inherits that edge.
 */

import { AbsoluteFill, useCurrentFrame } from "remotion";

import type { Scene } from "./scene.js";
import { tokens } from "./tokens.js";

export type FixtureBeat = {
  beat_id: string;
  start_frame: number;
  end_frame_exclusive: number;
  display_mode: "number_only" | "sentence" | "none";
  display_text: string;
  frame_mode: "stacked" | "solo";
};

export type FixtureSwissProps = {
  scene: Scene;
  beats: FixtureBeat[];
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

export function FixtureSwiss({ scene, beats, soloNumberSize = DEFAULT_SOLO_NUMBER_SIZE }: FixtureSwissProps) {
  const frame = useCurrentFrame();
  const t = tokens("swiss-motion");
  const activeIndex = Math.max(
    0,
    beats.findIndex((beat) => frame >= beat.start_frame && frame < beat.end_frame_exclusive),
  );
  const active = beats[activeIndex];
  const stacked = beats.filter((beat) => beat.frame_mode === "stacked" && beat.display_text);
  const rowTop = MARGIN + 822;
  const rowHeight = (PAPER_H - 822 - MARGIN) / Math.max(1, stacked.length);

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

      {active?.frame_mode === "solo" ? (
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
      ) : (
        <div data-fixture-frame="stacked" style={{ position: "absolute", inset: 0 }}>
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
            {String(activeIndex + 1).padStart(2, "0")}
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
          {stacked.map((beat, index) => {
            const isActive = beat.beat_id === active?.beat_id;
            const numberOnly = beat.display_mode === "number_only";
            return (
              <div
                key={beat.beat_id}
                data-fixture-row={beat.beat_id}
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
                  boxSizing: "border-box",
                }}
              >
                <span
                  style={{
                    color: isActive ? t.ink : t.quiet,
                    fontFamily: numberOnly ? t.fontLatin : t.fontArabic,
                    fontSize: numberOnly ? t.type.headline : t.type.body,
                    lineHeight: 1.2,
                    fontWeight: numberOnly ? 700 : 400,
                    direction: numberOnly ? "ltr" : "rtl",
                    textAlign: "right",
                  }}
                >
                  {beat.display_text}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </AbsoluteFill>
  );
}
