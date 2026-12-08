/**
 * Whiteboard Explainer: warm board, ghost marks, multiply ink, three marker colours with fixed
 * meanings, strokes that draw on in stroke order.
 */

import { AbsoluteFill, useCurrentFrame } from "remotion";

import { drawOn, strokeCircle, strokeLine, strokeRect } from "./handDrawn.js";
import { cell, makeGrid, progress, type Scene } from "./scene.js";
import { fontFor, tokens } from "./tokens.js";

export type WhiteboardProps = {
  scene: Scene;
  /** Frames per drawn element. */
  stepFrames?: number;
};

const GHOSTS = [
  { x: 120, y: 300, r: 90, seed: 11 },
  { x: 900, y: 420, r: 60, seed: 23 },
  { x: 240, y: 1500, r: 120, seed: 37 },
  { x: 820, y: 1620, r: 70, seed: 41 },
];

export function Whiteboard({ scene, stepFrames = 26 }: WhiteboardProps) {
  const frame = useCurrentFrame();
  const t = tokens("whiteboard");
  const grid = makeGrid({ width: 1080, height: 1920 }, { columns: 4, rows: 10, margin: 84, gutter: 24 });
  const boxWidth = (grid.width - 88) / 2;
  const boxHeight = 300;
  const boxAt = (index: number) => ({
    x: grid.left + (index % 2) * (boxWidth + 88),
    y: grid.top + 300 + Math.floor(index / 2) * (boxHeight + 120),
    width: boxWidth,
    height: boxHeight,
  });
  const ink = t.ink;
  const signal = "#2a5cb3";
  const accent = "#d97757";

  const sheen = 0.1 + 0.06 * Math.sin((frame / 90) * Math.PI);

  return (
    <AbsoluteFill style={{ backgroundColor: t.surfaces[0] }}>
      {/* Board: warm white with a soft diagonal sheen. */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `radial-gradient(120% 90% at 30% 20%, #ffffff 0%, ${t.surfaces[0]} 62%, #e9e6dd 100%)`,
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: -200,
          transform: `translate(${Math.sin(frame / 60) * 40}px, ${Math.cos(frame / 70) * 30}px) rotate(-14deg)`,
          background: `linear-gradient(90deg, transparent 0%, rgba(255,255,255,${sheen}) 45%, transparent 70%)`,
        }}
      />

      {(() => {
        const rtl = /[\u0600-\u06FF]/.test(scene.title);
        return (
          <div
            style={{
              position: "absolute",
              left: grid.left,
              top: grid.top + 10,
              width: grid.width,
              fontFamily: fontFor("whiteboard", scene.title),
              fontSize: t.type.headline,
              lineHeight: 1.08,
              color: ink,
              direction: rtl ? "rtl" : "ltr",
              textAlign: rtl ? "right" : "left",
            }}
          >
            {scene.title}
          </div>
        );
      })()}

      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        {/* Ghost marks: old words and circles at low opacity, board space only. */}
        <g opacity={0.09} stroke={t.quiet} fill="none" strokeWidth={5} strokeLinecap="round">
          {GHOSTS.map((ghost) => (
            <path key={`ghost-${ghost.seed}`} d={strokeCircle(ghost.x, ghost.y, ghost.r, ghost.seed, 6)} />
          ))}
          <path d={strokeLine({ x: 140, y: 1080 }, { x: 640, y: 1040 }, 71, 7)} />
        </g>

        <g style={{ mixBlendMode: "multiply" }} strokeLinecap="round" fill="none">
          {/* Title, underlined in the accent, drawn on first. */}
          <path
            d={strokeLine({ x: grid.left, y: grid.top + 150 }, { x: grid.left + 520, y: grid.top + 148 }, 5, 3)}
            stroke={accent}
            strokeWidth={t.stroke.heavy}
            {...drawOn(560, progress(frame, 4, stepFrames))}
          />

          {/* One rounded box per node, with its label inside, then a drawn connector to the next. */}
          {scene.nodes.map((node, index) => {
            const box = boxAt(index);
            const boxStart = 10 + index * stepFrames;
            const lineStart = boxStart + Math.round(stepFrames * 0.6);
            const draw = progress(frame, boxStart, stepFrames);
            const next = scene.nodes[index + 1];
            const connector = next
              ? index % 2 === 0
                ? {
                    from: { x: box.x + box.width, y: box.y + box.height * 0.5 },
                    to: { x: box.x + box.width + 84, y: box.y + box.height * 0.5 },
                  }
                : {
                    from: { x: box.x + box.width * 0.5, y: box.y + box.height },
                    to: { x: box.x + box.width * 0.5, y: box.y + box.height + 110 },
                  }
              : null;
            return (
              <g key={node.id}>
                <path
                  d={strokeRect(box.x, box.y, box.width, box.height * 0.8, 900 + index * 31, 3)}
                  stroke={index === 0 ? signal : ink}
                  strokeWidth={t.stroke.rule + 1}
                  {...drawOn(2600, draw)}
                />
                {connector ? (
                  <path
                    d={strokeLine(connector.from, connector.to, 1300 + index, 3)}
                    stroke={t.quiet}
                    strokeWidth={t.stroke.rule}
                    {...drawOn(160, progress(frame, lineStart, stepFrames * 0.5))}
                  />
                ) : null}
              </g>
            );
          })}
        </g>
      </svg>

      {/* Lettering is HTML so the Arabic stack shapes correctly; it sits on the ink layer. */}
      {scene.nodes.map((node, index) => {
        const box = boxAt(index);
        const reveal = progress(frame, 10 + index * stepFrames + 8, stepFrames * 0.5);
        if (reveal <= 0) return null;
        const rtl = /[\u0600-\u06FF]/.test(node.label);
        return (
          <div
            key={`label-${node.id}`}
            style={{
              position: "absolute",
              left: box.x,
              top: box.y,
              width: box.width,
              height: box.height * 0.8,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              opacity: reveal,
              fontFamily: fontFor("whiteboard", node.label),
              fontSize: 38,
              lineHeight: 1.2,
              color: ink,
              direction: rtl ? "rtl" : "ltr",
              textAlign: "center",
              padding: 20,
              wordBreak: "break-word",
              hyphens: "auto",
            }}
          >
            {node.label}
          </div>
        );
      })}

      {/* The headline statement, written last: ink for legibility, accent reserved for the underline. */}
      {(() => {
        const reveal = progress(frame, 10 + scene.nodes.length * stepFrames, stepFrames);
        if (reveal <= 0) return null;
        const line = scene.statements[0] ?? scene.title;
        const rtl = /[\u0600-\u06FF]/.test(line);
        return (
          <div
            style={{
              position: "absolute",
              left: grid.left,
              top: grid.top + grid.height - 300,
              width: grid.width,
              opacity: reveal,
              fontFamily: fontFor("whiteboard", line),
              fontSize: 52,
              lineHeight: 1.1,
              color: ink,
              direction: rtl ? "rtl" : "ltr",
              textAlign: rtl ? "right" : "left",
            }}
          >
            {line}
            <div style={{ height: 10, marginTop: 14, backgroundColor: accent, width: "42%" }} />
          </div>
        );
      })()}
    </AbsoluteFill>
  );
}
