/**
 * The drawing a graphic beat carries, in the same ink and grid as the rest of the fixture frame.
 *
 * Only the transfer exists so far, because only the transfer was asked for: two regions and a quantity
 * crossing between them, with the crossing beginning on the word that makes the claim. No device is
 * drawn, and nothing here is labelled, because the beat's claim is that heat moves rather than that a
 * machine exists.
 */

import { useCurrentFrame } from "remotion";

import { tokens } from "./tokens.js";

export type FixtureGraphicProps = {
  kind: string | null;
  startFrame: number | null;
  endFrame: number | null;
  anchorFrame: number | null;
};

// The drawing is the beat's whole content, so it takes the field rather than floating inside it: the
// regions span the paper's width and most of the field's height. At 390 px wide, which is the size a
// phone shows, the earlier 300x310 pair read as two small empty boxes in a white page.
const FIELD_TOP = 894;
const FIELD_HEIGHT = 882;
const PAPER_LEFT = 72;
const PAPER_RIGHT = 1008;
// Inset from the paper's own edge: an outline that coincides with it reads as a table border rather
// than as a drawn region, and the drawing still spans most of the width.
const INSET = 24;
const REGION_W = 342;
const REGION_H = 420;
const RIGHT_REGION_X = PAPER_RIGHT - INSET - REGION_W;
const LEFT_REGION_X = PAPER_LEFT + INSET;
// A little above the field's geometric centre: the title ends high on the paper and a drawing centred
// geometrically leaves a void under it.
const CENTRE_Y = FIELD_TOP + FIELD_HEIGHT / 2 - 40;
const REGION_TOP = CENTRE_Y - REGION_H / 2;
const TOKEN = 30;
const TOKEN_GAP = 10;
// No drawn stroke in a graphic element below 3 px at 1080: at 390 that is 1 px, and 1 px is not a line.
// The path is the beat, so it gets more than the minimum, and it is solid: a hairline dot at 1080 became
// a broken grey thread at phone size.
const STROKE = 4;

export function FixtureGraphic({ kind, startFrame, endFrame, anchorFrame }: FixtureGraphicProps) {
  const frame = useCurrentFrame();
  const t = tokens("swiss-motion");
  if (kind !== "transfer") {
    // Loud rather than a quiet empty field: a graphic kind with no drawing is an empty page that
    // would read as a deliberate blank.
    throw new Error(`fixture graphic kind not drawn: ${kind}`);
  }
  const from = anchorFrame ?? startFrame ?? 0;
  const to = Math.max(from + 1, endFrame ?? from + 1);
  const progress = Math.min(1, Math.max(0, (frame - from) / (to - from)));
  const startX = RIGHT_REGION_X + REGION_W / 2;
  const endX = LEFT_REGION_X + REGION_W / 2;
  const tokenX = startX + (endX - startX) * progress;
  const tokenY = CENTRE_Y;
  const grid = [0, 1, 2].flatMap((column) => [0, 1].map((row) => [column, row] as const));

  return (
    <div
      data-fixture-graphic={kind}
      style={{ position: "absolute", left: 0, top: 0, width: 1080, height: 1920 }}
    >
      {[RIGHT_REGION_X, LEFT_REGION_X].map((x) => (
        <div
          key={x}
          data-fixture-region={x === RIGHT_REGION_X ? "source" : "target"}
          style={{
            position: "absolute",
            left: x,
            top: REGION_TOP,
            width: REGION_W,
            height: REGION_H,
            border: `${STROKE}px solid ${t.ink}`,
            boxSizing: "border-box",
          }}
        />
      ))}
      {/* The path the quantity takes, drawn from the moment the regions exist so the crossing is a
          movement along something rather than a token appearing out of nowhere. */}
      <div
        data-fixture-path="true"
        style={{
          position: "absolute",
          left: LEFT_REGION_X + REGION_W,
          top: CENTRE_Y - STROKE / 2,
          width: RIGHT_REGION_X - (LEFT_REGION_X + REGION_W),
          height: STROKE,
          backgroundColor: t.ink,
        }}
      />
      {grid.map(([column, row]) => (
        <div
          key={`${column}-${row}`}
          style={{
            position: "absolute",
            left: tokenX - (TOKEN * 3 + TOKEN_GAP * 2) / 2 + column * (TOKEN + TOKEN_GAP),
            top: tokenY - (TOKEN * 2 + TOKEN_GAP) / 2 + row * (TOKEN + TOKEN_GAP),
            width: TOKEN,
            height: TOKEN,
            backgroundColor: t.ink,
          }}
        />
      ))}
    </div>
  );
}
