/**
 * Pictogram Motion: flat geometric pictograms on a square grid, at most two tones each, one hero
 * object on a sun disc, entrances locked to beats with a step rather than a spring.
 */

import { AbsoluteFill, useCurrentFrame } from "remotion";

import { progress, snap, type Scene } from "./scene.js";
import { fontFor, tokens } from "./tokens.js";

export type PictogramProps = {
  scene: Scene;
  /** Frames per beat. */
  beatFrames?: number;
};

const CREAM = "#FFF6E8";
const INK = "#1C1C1C";
const GOLD = "#F5C518";
const GOLD_DARK = "#D9A800";
const SKY = "#7FA8C9";

/** A beat-locked entrance: the pictogram steps in on its beat, no overshoot. */
function stepped(frame: number, start: number, beat: number): number {
  const steps = 4;
  const p = progress(frame, start, beat);
  return Math.round(snap(p) * steps) / steps;
}

export function Pictogram({ scene, beatFrames = 20 }: PictogramProps) {
  const frame = useCurrentFrame();
  const t = tokens("pictogram-motion");
  const grid = 320; // one square cell = 1/6 of the frame height

  const open = snap(progress(frame, beatFrames * 4, beatFrames));

  return (
    <AbsoluteFill style={{ backgroundColor: CREAM }}>
      {/* Sun disc behind the hero pictogram. */}
      <div
        style={{
          position: "absolute",
          left: 540 - 300,
          top: 1000 - 300,
          width: 600,
          height: 600,
          borderRadius: "50%",
          backgroundColor: "#FBE7A8",
        }}
      />

      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        {/* Hero: the umbrella, which opens on its beat. */}
        <g transform={`translate(540 1000)`} stroke={INK} strokeWidth={t.stroke.rule} fill="none" strokeLinecap="round">
          <g transform={`scale(${0.7 + open * 0.3})`}>
            {open < 0.5 ? (
              <>
                {/* Closed: a slim folded canopy with a strap. */}
                <path d="M-16 -230 L-16 60" strokeWidth={t.stroke.heavy} />
                <path d="M-16 -230 C 30 -190, 30 -80, -16 -40" fill={GOLD} stroke={INK} />
                <path d="M-16 60 q 0 44 40 44" strokeWidth={t.stroke.heavy} />
              </>
            ) : (
              <>
                {/* Open: a scalloped dome in gold over an ink stem. */}
                <path
                  d="M-210 -20 C -170 -190, -60 -250, 0 -250 C 60 -250, 170 -190, 210 -20 C 150 -60, 110 0, 70 -20 C 30 -60, -30 -60, -70 -20 C -110 0, -150 -60, -210 -20 Z"
                  fill={GOLD}
                  stroke={INK}
                />
                <path d="M0 -250 L0 90" strokeWidth={t.stroke.heavy} />
                <path d="M0 90 q 0 50 46 50" strokeWidth={t.stroke.heavy} />
              </>
            )}
          </g>
        </g>

        {/* Supporting pictograms: bus, rain, sign, each on its own beat. */}
        {[
          { id: "bus", at: beatFrames * 1, draw: "bus" as const },
          { id: "rain", at: beatFrames * 2, draw: "rain" as const },
          { id: "sign", at: beatFrames * 3, draw: "sign" as const },
        ].map((item, index) => {
          const step = stepped(frame, item.at, beatFrames);
          if (step <= 0) return null;
          const x = 200 + index * 340;
          const y = 440;
          return (
            <g key={item.id} transform={`translate(${x} ${y}) scale(${0.85 + 0.15 * step})`} opacity={step}>
              {item.draw === "bus" ? (
                <>
                  <rect x={-120} y={-60} width={240} height={120} rx={18} fill={INK} />
                  <rect x={-96} y={-36} width={70} height={48} rx={6} fill={CREAM} />
                  <rect x={-10} y={-36} width={70} height={48} rx={6} fill={CREAM} />
                  <circle cx={-64} cy={64} r={20} fill={INK} />
                  <circle cx={64} cy={64} r={20} fill={INK} />
                </>
              ) : item.draw === "rain" ? (
                <>
                  <path d="M-90 0 a 52 52 0 0 1 52 -52 a 64 64 0 0 1 120 8 a 44 44 0 0 1 8 88 Z" fill={SKY} />
                  {[-60, -10, 40].map((dx, drop) => (
                    <line key={`drop-${drop}`} x1={dx} y1={60} x2={dx - 12} y2={104} stroke={INK} strokeWidth={t.stroke.rule} strokeLinecap="round" />
                  ))}
                </>
              ) : (
                <>
                  <rect x={-10} y={-90} width={20} height={180} rx={6} fill={INK} />
                  <rect x={-96} y={-110} width={192} height={92} rx={10} fill={GOLD_DARK} />
                  <rect x={-70} y={-88} width={140} height={16} rx={4} fill={CREAM} />
                  <rect x={-70} y={-58} width={92} height={16} rx={4} fill={CREAM} />
                </>
              )}
            </g>
          );
        })}
      </svg>

      {/* Text column: ink on cream, Arabic and Latin resolved per line. */}
      {(() => {
        const reveal = stepped(frame, beatFrames * 3, beatFrames);
        if (reveal <= 0) return null;
        const line = scene.statements[0] ?? scene.title;
        const rtl = /[\u0600-\u06FF]/.test(line);
        return (
          <div
            style={{
              position: "absolute",
              left: 96,
              right: 96,
              top: 1360,
              opacity: reveal,
              fontFamily: fontFor("pictogram-motion", line),
              fontSize: 62,
              lineHeight: 1.16,
              color: INK,
              direction: rtl ? "rtl" : "ltr",
              textAlign: rtl ? "right" : "left",
            }}
          >
            <span data-caption-text="statement">{line}</span>
          </div>
        );
      })()}

      {/* The gold rule is the closing mark of the text column: it sits directly under the last line
          and its width is the column's, not a floating bar in an empty band. */}
      {(() => {
        const reveal = stepped(frame, beatFrames * 3, beatFrames);
        if (reveal <= 0) return null;
        return (
          <div
            style={{
              position: "absolute",
              left: 96,
              right: 96,
              // Below the whole paragraph, not at a fixed offset: a fixed top put the rule between
              // the second and third lines of a longer caption and read as a strikethrough. Anchored
              // to the safe bottom it clears the longest caption the layout admits.
              bottom: 96,
              opacity: reveal,
            }}
          >
            <div style={{ width: `${reveal * 42}%`, height: 14, backgroundColor: GOLD }} />
          </div>
        );
      })()}
    </AbsoluteFill>
  );
}
