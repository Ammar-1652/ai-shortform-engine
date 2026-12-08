/**
 * Dark Tech Keynote: near-black stage with a cool lift, hairline module grid, original rounded
 * windows, one luminous accent, and a cursor whose click snaps the windows into order.
 */

import { AbsoluteFill, useCurrentFrame } from "remotion";

import { progress, snap, type Scene } from "./scene.js";
import { fontFor, tokens } from "./tokens.js";

export type KeynoteProps = {
  scene: Scene;
  /** Frame at which the cursor clicks and the windows settle. */
  clickFrame?: number;
};

export function Keynote({ scene, clickFrame = 60 }: KeynoteProps) {
  const frame = useCurrentFrame();
  const t = tokens("dark-keynote");
  const accent = "#B7F34A";
  const stage = t.surfaces[0];
  const surface = t.surfaces[1];

  const settle = snap(progress(frame, clickFrame, 26));
  const cursorIn = snap(progress(frame, clickFrame - 26, 22));

  const cards = scene.nodes.slice(0, 6);
  const scattered = [
    { x: 96, y: 380 },
    { x: 420, y: 300 },
    { x: 180, y: 700 },
    { x: 520, y: 640 },
    { x: 120, y: 1010 },
    { x: 470, y: 960 },
  ];
  const tidy = [
    { x: 96, y: 430 },
    { x: 400, y: 430 },
    { x: 704, y: 430 },
    { x: 96, y: 790 },
    { x: 400, y: 790 },
    { x: 704, y: 790 },
  ];

  const cursorFrom = { x: 820, y: 1420 };
  const cursorTo = { x: 330, y: 640 };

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
        return (
          <div
            key={node.id}
            style={{
              position: "absolute",
              left: x,
              top: y,
              width: 296,
              height: 250,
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
                  letterSpacing: "0.02em",
                  color: t.quiet,
                }}
              >
                {`${node.id}.app`}
              </div>
            </div>
            <div style={{ padding: 16 }}>
              <div
                style={{
                  fontFamily: fontFor("dark-keynote", node.label),
                  fontSize: 30,
                  lineHeight: 1.2,
                  color: t.ink,
                }}
              >
                {node.label}
              </div>
              <div style={{ marginTop: 14, height: 6, width: "62%", backgroundColor: "rgba(255,255,255,0.10)" }} />
              <div style={{ marginTop: 8, height: 6, width: "42%", backgroundColor: "rgba(255,255,255,0.07)" }} />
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

      {/* Headline and the one accent number. */}
      <div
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
        const reveal = progress(frame, clickFrame + 18, 18);
        if (reveal <= 0) return null;
        const line = scene.statements[0] ?? "";
        return (
          <div
            style={{
              position: "absolute",
              left: 96,
              right: 96,
              bottom: 640,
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
