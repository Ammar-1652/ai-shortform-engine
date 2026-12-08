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
  { kind: "rect", x: 180, y: 500, w: 720, h: 340 },
  { kind: "rect", x: 260, y: 590, w: 250, h: 160, r: 6 },
  { kind: "circle", cx: 720, cy: 670, r: 100 },
  { kind: "circle", cx: 720, cy: 670, r: 38 },
  { kind: "rect", x: 280, y: 860, w: 520, h: 48, r: 4 },
  { kind: "rect", x: 350, y: 908, w: 140, h: 180 },
  { kind: "rect", x: 610, y: 908, w: 140, h: 180 },
];

/** Dimension lines the drawing states about itself, in drafting coordinates. */
const DIMENSIONS = {
  /** Overall width of the section, measured across the top edge. */
  width: { from: 180, to: 900, line: 450, edge: 500, label: "720 mm" },
  /** Overall height, measured down the left edge. */
  height: { from: 500, to: 840, line: 168, edge: 180, label: "340 mm" },
  /** Bore diameter, called out from the bore's own edge. */
  bore: { cx: 720, cy: 670, r: 100, label: "\u00d8180" },
};

export function Blueprint({ scene, stepFrames = 24 }: BlueprintProps) {
  const frame = useCurrentFrame();
  const t = tokens("blueprint");
  const ink = t.ink;
  // 1450 not 1500: the caption below the sheet needs the band the stress fixture occupies, and
  // the drawing gives up the height rather than the caption giving up its type size.
  const sheet = { left: 84, top: 120, width: 912, height: 1330 };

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
          const { from: x1, to: x2, line: y, edge } = DIMENSIONS.width;
          const ex = x1 + (x2 - x1) * p;
          return (
            <g stroke={t.signal} fill={t.signal} strokeWidth={t.stroke.hair}>
              <line x1={x1} y1={y} x2={ex} y2={y} />
              <line x1={x1} y1={y - 14} x2={x1} y2={y + 14} />
              <line x1={x1} y1={y + 14} x2={x1} y2={edge} opacity={0.8} />
              <line x1={x2} y1={y + 14} x2={x2} y2={edge} opacity={0.8} />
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
          <line x1={560} y1={500} x2={560} y2={1088} />
          <line x1={620} y1={670} x2={900} y2={670} />
        </g>
      </svg>

      {/* Dimension text: the width above the section, the height rotated down its left edge. */}
      {(() => {
        const p = progress(frame, 60, 24);
        if (p < 1) return null;
        const width = DIMENSIONS.width;
        const height = DIMENSIONS.height;
        const heightMid = (height.from + height.to) / 2;
        return (
          <>
            <div
              style={{
                position: "absolute",
                left: (width.from + width.to) / 2 - 52,
                top: width.line - 46,
                fontFamily: t.fontLatin,
                fontSize: 26,
                letterSpacing: "0.08em",
                color: t.signal,
              }}
            >
              {width.label}
            </div>
            <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
              <g stroke={t.signal} strokeWidth={t.stroke.hair}>
                <line x1={height.line} y1={height.from} x2={height.line} y2={height.to} />
                <line x1={height.line - 14} y1={height.from} x2={height.edge} y2={height.from} opacity={0.8} />
                <line x1={height.line - 14} y1={height.to} x2={height.edge} y2={height.to} opacity={0.8} />
                <polygon points={`${height.line},${height.from} ${height.line - 7},${height.from + 16} ${height.line + 7},${height.from + 16}`} fill={t.signal} />
                <polygon points={`${height.line},${height.to} ${height.line - 7},${height.to - 16} ${height.line + 7},${height.to - 16}`} fill={t.signal} />
              </g>
            </svg>
            <div
              style={{
                position: "absolute",
                left: height.line - 63,
                top: heightMid - 14,
                width: 60,
                whiteSpace: "nowrap",
                textAlign: "center",
                transform: "rotate(-90deg)",
                transformOrigin: "50% 50%",
                fontFamily: t.fontLatin,
                fontSize: 24,
                letterSpacing: "0.08em",
                color: t.signal,
              }}
            >
              {height.label}
            </div>
          </>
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

      {/* Bore callout: a leader from the bore's own edge to its diameter, drawn after the section. */}
      {(() => {
        const p = progress(frame, 78, 26);
        if (p <= 0) return null;
        const { cx, cy, r, label } = DIMENSIONS.bore;
        const start = { x: cx + r * 0.72, y: cy - r * 0.72 };
        const elbow = { x: 868, y: 470 };
        const end = { x: 868, y: 420 };
        const len1 = Math.hypot(elbow.x - start.x, elbow.y - start.y);
        const len2 = Math.hypot(end.x - elbow.x, end.y - elbow.y);
        const total = len1 + len2;
        const drawnLen = total * p;
        const a = Math.min(drawnLen, len1);
        const b = Math.max(0, drawnLen - len1);
        const p1 = { x: start.x + (elbow.x - start.x) * (a / len1), y: start.y + (elbow.y - start.y) * (a / len1) };
        const p2 = { x: elbow.x + (end.x - elbow.x) * (b / len2), y: elbow.y + (end.y - elbow.y) * (b / len2) };
        return (
          <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
            <polyline
              points={`${start.x},${start.y} ${p1.x},${p1.y} ${p2.x},${p2.y}`}
              fill="none"
              stroke={t.signal}
              strokeWidth={t.stroke.hair}
            />
            <circle cx={start.x} cy={start.y} r={5} fill={t.signal} opacity={p} />
            {p >= 1 ? (
              <text
                x={end.x + 8}
                y={end.y + 10}
                fontFamily={t.fontLatin}
                fontSize={26}
                letterSpacing="0.08em"
                fill={t.signal}
              >
                {label}
              </text>
            ) : null}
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
              top: sheet.top + sheet.height + 40,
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
