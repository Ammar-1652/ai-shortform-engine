/**
 * Blueprint: pale ruled drawing on a dark ground, dimension lines with arrowheads, a title block,
 * and strokes that draw on along their length in drafting order.
 */

import { AbsoluteFill, useCurrentFrame } from "remotion";

import { progress, type Scene } from "./scene.js";
import { fontFor, tokens } from "./tokens.js";

export type BlueprintProps = {
  scene: Scene;
  stepFrames?: number;
};

type Shape =
  | { kind: "rect"; x: number; y: number; w: number; h: number; r?: number }
  | { kind: "circle"; cx: number; cy: number; r: number };

/** The drawing: a machine section, in drafting coordinates on a 1080x1920 sheet. */
const SHAPES: Shape[] = [
  { kind: "rect", x: 220, y: 560, w: 640, h: 300 },
  { kind: "rect", x: 300, y: 640, w: 220, h: 140, r: 6 },
  { kind: "circle", cx: 700, cy: 710, r: 90 },
  { kind: "circle", cx: 700, cy: 710, r: 34 },
  { kind: "rect", x: 320, y: 880, w: 440, h: 44, r: 4 },
  { kind: "rect", x: 380, y: 924, w: 120, h: 150 },
  { kind: "rect", x: 580, y: 924, w: 120, h: 150 },
];

export function Blueprint({ scene, stepFrames = 24 }: BlueprintProps) {
  const frame = useCurrentFrame();
  const t = tokens("blueprint");
  const ink = t.ink;
  // 1450 not 1500: the caption below the sheet needs the band the stress fixture occupies, and
  // the drawing gives up the height rather than the caption giving up its type size.
  const sheet = { left: 84, top: 120, width: 912, height: 1450 };

  const drawn = (index: number) => progress(frame, 6 + index * 8, 20);

  return (
    <AbsoluteFill style={{ backgroundColor: t.surfaces[0] }}>
      {/* Sheet and drafting grid. */}
      <div
        style={{
          position: "absolute",
          left: sheet.left,
          top: sheet.top,
          width: sheet.width,
          height: sheet.height,
          backgroundColor: t.surfaces[1],
          border: `1px solid ${t.quiet}`,
        }}
      />
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        <g stroke={t.quiet} strokeWidth={1} opacity={0.28}>
          {Array.from({ length: 24 }, (_, index) => (
            <line key={`gv-${index}`} x1={sheet.left + index * 40} y1={sheet.top} x2={sheet.left + index * 40} y2={sheet.top + sheet.height} />
          ))}
          {Array.from({ length: 38 }, (_, index) => (
            <line key={`gh-${index}`} x1={sheet.left} y1={sheet.top + index * 40} x2={sheet.left + sheet.width} y2={sheet.top + index * 40} />
          ))}
        </g>

        {/* The drawing, one stroke at a time. */}
        <g fill="none" stroke={ink} strokeWidth={t.stroke.rule} strokeLinecap="round">
          {SHAPES.map((shape, index) => {
            const p = drawn(index);
            if (p <= 0) return null;
            const dash = 4000;
            const style = { strokeDasharray: dash, strokeDashoffset: dash * (1 - p) };
            if (shape.kind === "rect") {
              return (
                <rect key={`s-${index}`} x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx={shape.r ?? 0} style={style} />
              );
            }
            return <circle key={`s-${index}`} cx={shape.cx} cy={shape.cy} r={shape.r} style={style} />;
          })}
        </g>

        {/* Dimension lines with arrowheads, drawn after their shape. */}
        {(() => {
          const p = progress(frame, 60, 24);
          if (p <= 0) return null;
          const y = 470;
          const x1 = 220;
          const x2 = 860;
          const ex = x1 + (x2 - x1) * p;
          return (
            <g stroke={t.signal} fill={t.signal} strokeWidth={t.stroke.hair}>
              <line x1={x1} y1={y} x2={ex} y2={y} />
              <line x1={x1} y1={y - 14} x2={x1} y2={y + 14} />
              <line x1={x1} y1={y + 14} x2={x1} y2={556} opacity={0.8} />
              <line x1={x2} y1={y + 14} x2={x2} y2={556} opacity={0.8} />
              {p >= 1 ? (
                <>
                  <polygon points={`${x2},${y} ${x2 - 16},${y - 7} ${x2 - 16},${y + 7}`} />
                  <polygon points={`${x1},${y} ${x1 + 16},${y - 7} ${x1 + 16},${y + 7}`} />
                  <line x1={x2} y1={y - 14} x2={x2} y2={y + 14} />
                </>
              ) : null}
            </g>
          );
        })()}

        {/* Centre lines through the bore. */}
        <g stroke={t.quiet} strokeDasharray="12 8" strokeWidth={1} opacity={0.8}>
          <line x1={560} y1={560} x2={560} y2={1060} />
          <line x1={640} y1={710} x2={860} y2={710} />
        </g>
      </svg>

      {/* Dimension text and title block. */}
      {(() => {
        const p = progress(frame, 60, 24);
        if (p < 1) return null;
        return (
          <div
            style={{
              position: "absolute",
              left: 500,
              top: 420,
              fontFamily: t.fontLatin,
              fontSize: 26,
              letterSpacing: "0.08em",
              color: t.signal,
            }}
          >
            640 mm
          </div>
        );
      })()}

      {/* Title block: sheet number, scale, revision. */}
      <div
        style={{
          position: "absolute",
          left: sheet.left + sheet.width - 420,
          top: sheet.top + sheet.height - 190,
          width: 420,
          border: `1px solid ${t.quiet}`,
          fontFamily: t.fontLatin,
          fontSize: 20,
          color: ink,
        }}
      >
        {[
          ["TITLE", scene.title],
          ["SHEET", "01 of 01"],
          ["SCALE", "1:2"],
          ["REV", "C"],
        ].map(([label, value], index) => (
          <div
            key={`tb-${index}`}
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: 12,
              padding: "10px 12px",
              borderTop: index === 0 ? "none" : `1px solid ${t.quiet}`,
            }}
          >
            <span style={{ color: t.quiet, letterSpacing: "0.1em" }}>{label}</span>
            <span
              style={{
                fontFamily: fontFor("blueprint", value ?? ""),
                textAlign: "right",
                direction: /[\u0600-\u06FF]/.test(value ?? "") ? "rtl" : "ltr",
              }}
            >
              {value}
            </span>
          </div>
        ))}
      </div>

      {/* Revision cloud, drawn last, above the sheet. */}
      {(() => {
        const p = progress(frame, 78, 26);
        if (p <= 0) return null;
        const cx = 540;
        const cy = 1000;
        const radius = 210;
        const bumps = 14;
        const points = Array.from({ length: bumps * 3 }, (_, index) => {
          const angle = (index / (bumps * 3)) * Math.PI * 2;
          const r = radius + (index % 3 === 0 ? 14 : 0);
          return `${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`;
        }).join(" ");
        return (
          <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
            <polyline points={points} fill="none" stroke={t.signal} strokeWidth={t.stroke.rule} opacity={p} />
          </svg>
        );
      })()}

      {/* The one sentence of explanation, in the drafting voice. */}
      {(() => {
        const p = progress(frame, 96, 22);
        if (p <= 0) return null;
        const line = scene.statements[0] ?? "";
        const rtl = /[\u0600-\u06FF]/.test(line);
        return (
          <div
            style={{
              position: "absolute",
              left: sheet.left + 40,
              right: 120,
              top: sheet.top + sheet.height + 20,
              opacity: p,
              fontFamily: fontFor("blueprint", line),
              fontSize: 38,
              lineHeight: 1.2,
              color: ink,
              direction: rtl ? "rtl" : "ltr",
              textAlign: rtl ? "right" : "left",
            }}
          >
            <span data-caption-text="statement">{line}</span>
          </div>
        );
      })()}
    </AbsoluteFill>
  );
}
