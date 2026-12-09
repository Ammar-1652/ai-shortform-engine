/**
 * Dark Tech Keynote: near-black stage with a cool lift, hairline module grid, original rounded
 * windows, one luminous accent, and a cursor whose click snaps the windows into order.
 */

import { AbsoluteFill, useCurrentFrame } from "remotion";

import { activeSegment, scheduleFor } from "./captionSchedule.js";
import { ValueLine, valueLineWidth } from "./ValueLine.js";
import { progress, snap, valueLine, type Scene } from "./scene.js";
import { fontFor, tokens } from "./tokens.js";

export type KeynoteProps = {
  /** "reading" paints every statement in turn for the time its own text needs. */
  captionSchedule?: "reading";
  scene: Scene;
  /** Frame at which the cursor clicks and the windows settle. */
  clickFrame?: number;
  /** Frames per beat, the rate the scene enters at; the reading schedule starts after it. */
  beatFrames?: number;
};

export function Keynote({ scene, clickFrame = 60, beatFrames = 24, captionSchedule }: KeynoteProps) {
  const frame = useCurrentFrame();
  const t = tokens("dark-keynote");
  const accent = "#B7F34A";
  const stage = t.surfaces[0];
  const surface = t.surfaces[1];

  const settle = snap(progress(frame, clickFrame, 26));
  const cursorIn = snap(progress(frame, clickFrame - 26, 22));

  const cards = scene.nodes.slice(0, 6);
  const scattered = [
    // The first card starts at the band top, not at 360: 360 is 60 px above the band the headline
    // zone leaves, and it was the only card whose entrance began outside it. This array has six
    // entries, one per possible node, and the earlier edits here were landing on the second one.
    { x: 96, y: 430 },
    // The entrance starts and the grid settles inside the band the headline and the caption leave:
    // card 0 at 300 sat inside the two-line headline's ink, and the second row at 1120 put a card
    // 56 px below the spacing caption's ink top. Both are containment defects on every frame.
    { x: 430, y: 430 },
    { x: 180, y: 700 },
    { x: 540, y: 620 },
    { x: 120, y: 974 },
    { x: 480, y: 930 },
  ];
  // Centred grid: a last row that is short sits in the middle rather than leaving a hole on the right.
  const CARD_W = 296;
  // 478 with 115 between rows: two rows reach y 1501, the ink top of a three-line spacing caption,
  // and the gap stays under the void floor. At 420 with a 232 gap the grid filled the band by
  // leaving a hole in it, which is the trade the row gap is not allowed to make.
  const CARD_H = 447;
  const PER_ROW = 3;
  const GUTTER = 8;
  const tidy = cards.map((_, index) => {
    const row = Math.floor(index / PER_ROW);
    const inRow = Math.min(PER_ROW, cards.length - row * PER_ROW);
    const rowWidth = inRow * CARD_W + (inRow - 1) * GUTTER;
    return {
      x: (1080 - rowWidth) / 2 + (index % PER_ROW) * (CARD_W + GUTTER),
      // The grid fills the band the caption leaves: two rows of 420 with 232 between them reach
      // y 1502, the ink top of a three-line spacing caption. At the old 30 px gap the settled grid
      // was 870 px tall in a 1150 px band, which is 75.7% of it.
      // 97 rather than 115: the reveal lifts each card 18 px into place, and the settled bottom plus
      // that lift has to stay above the caption zone at 1440.
      y: 430 + row * (CARD_H + 97),
    };
  });

  const cursorFrom = { x: 820, y: 1420 };
  const cursorTo = { x: 470, y: 760 };

  return (
    <AbsoluteFill style={{ backgroundColor: stage }}>
      {/* Stage: radial lift at the upper centre, one cool glow, corner vignette. */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `radial-gradient(70% 55% at 50% 22%, #171A22 0%, ${stage} 62%, #05060A 100%)`,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: -260,
          top: 240,
          width: 900,
          height: 900,
          borderRadius: "50%",
          background: "radial-gradient(circle, rgba(91,140,255,0.10) 0%, rgba(91,140,255,0) 62%)",
        }}
      />

      {/* Hairline module grid, 48 px, every fourth line stronger. */}
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        {Array.from({ length: 23 }, (_, index) => (
          <line
            key={`v-${index}`}
            x1={index * 48}
            y1={0}
            x2={index * 48}
            y2={1920}
            stroke="#FFFFFF"
            strokeWidth={1}
            opacity={index % 4 === 0 ? 0.06 : 0.03}
          />
        ))}
        {Array.from({ length: 41 }, (_, index) => (
          <line
            key={`h-${index}`}
            x1={0}
            y1={index * 48}
            x2={1080}
            y2={index * 48}
            stroke="#FFFFFF"
            strokeWidth={1}
            opacity={index % 4 === 0 ? 0.06 : 0.03}
          />
        ))}
      </svg>

      {/* Windows: original rounded cards with a title bar and a mono filename. */}
      {cards.map((node, index) => {
        const from = scattered[index] ?? scattered[0];
        const to = tidy[index] ?? tidy[0];
        if (!from || !to) return null;
        const x = from.x + (to.x - from.x) * settle;
        const y = from.y + (to.y - from.y) * settle;
        const reveal = progress(frame, 8 + index * 6, 16);
        const isSubject = index === 0;
        const isHeadlineNode = scene.headline_quantity === node.id;
        // The padding is the donor when the value line's row cannot hold its own block: 20 px a side
        // left a 254 px row for a 258.9 px block on the spacing film and the block ran 4.9 px past
        // it. The row asks for the width its own strings need and the air gives it, down to a 12 px
        // floor; below that the block would have to shrink, which is refused rather than done.
        const cardPadding = isHeadlineNode && node.quantity
          ? Math.max(12, Math.min(20, Math.floor(((CARD_W - valueLineWidth("dark-keynote", valueLine(node.quantity), t.type.body, t.type.note)) / 2) * 10) / 10))
          : 20;
        // The subject card states the number and the supporting cards carry notes. The headline
        // node's note is the value line's own fact in another language, so it comes out there and
        // stays everywhere else: the inconsistency is the hierarchy, not a defect.
        return (
          <div
            key={node.id}
            data-obstacle={`card-${node.id}`}
            style={{
              position: "absolute",
              left: x,
              top: y,
              width: CARD_W,
              height: CARD_H,
              borderRadius: t.radius,
              backgroundColor: surface,
              border: `1px solid rgba(255,255,255,${0.08})`,
              boxShadow: "0 24px 48px rgba(0,0,0,0.45)",
              opacity: reveal,
              transform: `translateY(${(1 - reveal) * 18}px)`,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                height: 34,
                display: "flex",
                alignItems: "center",
                gap: 8,
                paddingLeft: 16,
                borderBottom: "1px solid rgba(255,255,255,0.06)",
              }}
            >
              <div style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: isSubject ? accent : t.quiet }} />
              <div
                style={{
                  fontFamily: t.fontLatin,
                  fontSize: 13,
                  letterSpacing: "0.18em",
                  textTransform: "uppercase",
                  color: t.quiet,
                }}
              >
                {node.id}
              </div>
            </div>
            <div
              style={{
                height: CARD_H - 34,
                boxSizing: "border-box",
                display: "flex",
                flexDirection: "column",
                // The padding is the donor when the value line's row cannot hold its own block: 20 px
                // a side left a 254 px row for a 258.9 px block on the spacing film, and the block ran
                // 4.9 px past it. The row asks for the width its strings need and the air gives it,
                // down to a 12 px floor; below that the block would have to shrink, which is refused.
                padding: cardPadding,
              }}
            >
              {/* The claim sits in the middle of the card, so the card reads as content rather than
                  as a header with a void under it. */}
              <div
                style={{
                  flex: 1,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  gap: 14,
                }}
              >
                <div
                  style={{
                    fontFamily: fontFor("dark-keynote", node.label),
                    fontSize: 34,
                    lineHeight: 1.28,
                    color: t.ink,
                    direction: /[\u0600-\u06FF]/.test(node.label) ? "rtl" : "ltr",
                  }}
                >
                  {node.label}
                </div>
                {isHeadlineNode && node.quantity ? (
                  <ValueLine
                    language="dark-keynote"
                    quantity={node.quantity}
                    size={t.type.body}
                    unitSize={t.type.note}
                    align={/[\u0600-\u06FF]/.test(node.quantity.unit_ar ?? "") ? "right" : "left"}
                    rtl={/[\u0600-\u06FF]/.test(node.quantity.unit_ar ?? "")}
                  />
                ) : null}
                {node.note && !isHeadlineNode ? (
                  <div
                    style={{
                      fontFamily: t.fontLatin,
                      fontSize: 18,
                      lineHeight: 1.35,
                      color: t.quiet,
                    }}
                  >
                    {node.note}
                  </div>
                ) : null}
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "baseline",
                  gap: 12,
                  borderTop: "1px solid rgba(255,255,255,0.08)",
                  paddingTop: 14,
                }}
              >
                <div
                  style={{
                    fontFamily: t.fontLatin,
                    fontSize: 46,
                    lineHeight: 1,
                    color: isSubject ? accent : t.ink,
                  }}
                >
                  {String(index + 1).padStart(2, "0")}
                </div>
                <div
                  style={{
                    fontFamily: t.fontLatin,
                    fontSize: 12,
                    letterSpacing: "0.14em",
                    textTransform: "uppercase",
                    color: t.quiet,
                  }}
                >
                  {node.role}
                </div>
              </div>
            </div>
          </div>
        );
      })}

      {/* Cursor: travels to the subject window, clicks, and the windows settle. */}
      {cursorIn > 0 ? (
        <div
          style={{
            position: "absolute",
            left: cursorFrom.x + (cursorTo.x - cursorFrom.x) * cursorIn,
            top: cursorFrom.y + (cursorTo.y - cursorFrom.y) * cursorIn,
            width: 26,
            height: 34,
            opacity: cursorIn,
          }}
        >
          <svg width={26} height={34} viewBox="0 0 26 34">
            <path d="M2 2 L2 26 L9 20 L13 31 L18 29 L14 18 L23 18 Z" fill="#F4F6FA" stroke="#0A0B0D" strokeWidth={1.5} />
          </svg>
        </div>
      ) : null}

      {/* Headline and the one accent number. The headline sits in a zone of its own: the height is
          the tallest headline this language can be asked to paint (two lines at 88 px, whose ink
          runs to y 352 from a top of 120), so the band below it is the same whichever sentence the
          title carries. The band top is read from this zone, not from the title's ink. */}
      <div
        data-headline-zone="headline"
        style={{
          position: "absolute",
          left: 96,
          right: 96,
          top: 120,
          height: 300,
          pointerEvents: "none",
        }}
      />
      <div
        data-headline="masthead"
        style={{
          position: "absolute",
          left: 96,
          right: 96,
          top: 120,
          fontFamily: fontFor("dark-keynote", scene.title),
          fontSize: t.type.headline,
          lineHeight: 1.06,
          color: t.ink,
          direction: /[\u0600-\u06FF]/.test(scene.title) ? "rtl" : "ltr",
          textAlign: /[\u0600-\u06FF]/.test(scene.title) ? "right" : "left",
        }}
      >
        {scene.title}
      </div>
      {(() => {
        // With a reading schedule the caption is the statement whose own reading time covers this
        // frame, and it starts when its segment does. Without one the film keeps its old single
        // caption, so props built before this existed render exactly as they did.
        const schedule = captionSchedule === "reading"
          ? scheduleFor("dark-keynote", scene.statements, scene.nodes.length, beatFrames)
          : null;
        const segment = schedule ? activeSegment(schedule, frame) : null;
        if (schedule && !segment) return null;
        const reveal = progress(frame, segment ? segment.from : clickFrame + 18, 18);
        if (reveal <= 0) return null;
        const line = segment ? segment.text : scene.statements[0] ?? "";
        return (
          <div
            style={{
              position: "absolute",
              left: 96,
              right: 96,
              bottom: 200,
              opacity: reveal,
              fontFamily: fontFor("dark-keynote", line),
              fontSize: 40,
              lineHeight: 1.25,
              color: accent,
              direction: /[\u0600-\u06FF]/.test(line) ? "rtl" : "ltr",
              textAlign: /[\u0600-\u06FF]/.test(line) ? "right" : "left",
            }}
          >
            <span data-caption-text="statement">{line}</span>
          </div>
        );
      })()}
    </AbsoluteFill>
  );
}
