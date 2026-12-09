/**
 * Whiteboard Explainer: warm board, ghost marks, multiply ink, three marker colours with fixed
 * meanings, strokes that draw on in stroke order.
 */

import { AbsoluteFill, useCurrentFrame } from "remotion";

import { drawOn, strokeLine, strokeRect } from "./handDrawn.js";
import { activeSegment, scheduleFor } from "./captionSchedule.js";
import { ValueLine } from "./ValueLine.js";
import { cell, makeGrid, progress, type Scene } from "./scene.js";
import { Primitives } from "../vocabulary/Primitives.js";
import { present, shareFraction } from "../vocabulary/objects.js";
import { fontFor, tokens } from "./tokens.js";

export type WhiteboardProps = {
  /** "reading" paints every statement in turn for the time its own text needs. */
  captionSchedule?: "reading";
  scene: Scene;
  /** Frames per drawn element. */
  stepFrames?: number;
};

/** The line drawing of a node's own object, drawn the way the rest of the board is drawn. */
function drawingFor(object: string | undefined, fraction?: number) {
  try {
    return present(object ?? "plate", "line", "rest", { fraction }).primitives;
  } catch {
    return present("plate", "line").primitives;
  }
}

export function Whiteboard({ scene, stepFrames = 26, captionSchedule }: WhiteboardProps) {
  const frame = useCurrentFrame();
  const t = tokens("whiteboard");
  const grid = makeGrid({ width: 1080, height: 1920 }, { columns: 4, rows: 10, margin: 84, gutter: 24 });
  const boxWidth = (grid.width - 88) / 2;
  // The rows start where the band starts and the boxes take the height the band has to give: at 300
  // with a 110 gap the cards cleared the caption by 26 px, which is not a margin at 1080, and the
  // drawing filled only 85% of the space between the title and the words.
  const boxHeight = 330;
  // The title gets its own band: at 220 the first row started under a title that wraps to two
  // lines in Arabic, and the second line and its accent rule landed on the top of both cards.
  // The room comes out of the row gaps, not out of the headline's type size and not out of the
  // cards' height, so the drawing keeps the size it had and the board gains 110 px of title band.
  const CARD_TOP = 330;
  const ROW_GAP = 65;
  const boxAt = (index: number) => {
    // With an odd number of nodes the last row holds one box, and left-aligned it left the right
    // half of that row empty: the composition read as unfinished. The odd node out is centred in
    // the row instead.
    const loneLast = scene.nodes.length % 2 === 1 && index === scene.nodes.length - 1;
    return {
      x: loneLast ? grid.left + (grid.width - boxWidth) / 2 : grid.left + (index % 2) * (boxWidth + 88),
      y: CARD_TOP + Math.floor(index / 2) * (boxHeight + ROW_GAP),
      width: boxWidth,
      height: boxHeight,
    };
  };
  // A bar draws to its own value against the nodes that share its metric, so two shares of the same
  // thing are different drawings rather than the same shape with different numbers.
  const metricMax = new Map<string, number>();
  for (const node of scene.nodes) {
    if (node.object === "bar" && node.quantity) {
      metricMax.set(node.quantity.metric, Math.max(metricMax.get(node.quantity.metric) ?? 0, node.quantity.value));
    }
  }
  // A share draws to its own fraction of its frame, not to the frame's full width. This language
  // returned 1 for every object that was not a bar, so two shares of 0.5 and 0.2 were both drawn
  // completely filled: identical pictures for "half remains" and "a fifth remains", in the language
  // whose whole subject is that a picture should encode its number. A comparison is a share with two
  // sides, and it reads the same way.
  const barScale = (node: { object?: string; quantity?: { metric: string; value: number; unit?: string; value_second?: number | null } }) => {
    if (!node.quantity) return 1;
    if (node.object === "bar") {
      return Math.max(0.15, node.quantity.value / Math.max(1e-6, metricMax.get(node.quantity.metric) ?? node.quantity.value));
    }
    if (node.object === "share" || node.object === "comparison") {
      return Math.min(1, Math.max(0, shareFraction({ value: node.quantity.value, unit: node.quantity.unit ?? "" })));
    }
    return 1;
  };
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

      {/* The masthead's zone: two lines at 84 px from y 84, whose ink reaches y 301, so the zone
          ends at 309. The band starts below it whatever the sentence does. It cannot be taller: the
          hand-drawn card strokes reach 316, fourteen pixels above the cards' own top, and at a zone
          bottom of 324 the first row's stroke crossed it by 8 px on every frame. */}
      <div data-headline-zone="headline" style={{ position: "absolute", left: grid.left, top: 84, width: grid.width, height: 225 }} />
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
            <span
              data-headline="masthead"
              style={{
                display: "inline-block",
                borderBottom: `${t.stroke.heavy}px solid ${accent}`,
                paddingBottom: 10,
              }}
            >
              {scene.title}
            </span>
          </div>
        );
      })()}

      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>

        <g style={{ mixBlendMode: "multiply" }} strokeLinecap="round" fill="none">

          {/* One rounded box per node, with its label inside, then a drawn connector to the next. */}
          {scene.nodes.map((node, index) => {
            const box = boxAt(index);
            const boxStart = 10 + index * stepFrames;
            const lineStart = boxStart + Math.round(stepFrames * 0.6);
            const draw = progress(frame, boxStart, stepFrames);
            const next = scene.nodes[index + 1];
            const nextBox = next ? boxAt(index + 1) : null;
            const connector =
              nextBox && index % 2 === 0
                ? {
                    legs: [
                      {
                        from: { x: box.x + box.width + 6, y: box.y + box.height * 0.5 },
                        to: { x: nextBox.x + 6, y: nextBox.y + nextBox.height * 0.5 },
                      },
                    ],
                    head: { x: nextBox.x + 6, y: nextBox.y + nextBox.height * 0.5, angle: 0 },
                  }
                : nextBox
                  ? (() => {
                      const startX = box.x + box.width * 0.5;
                      const startY = box.y + box.height + 6;
                      const endX = nextBox.x + nextBox.width * 0.5;
                      const midY = startY + (nextBox.y - startY) * 0.45;
                      return {
                        legs: [
                          { from: { x: startX, y: startY }, to: { x: startX, y: midY } },
                          { from: { x: startX, y: midY }, to: { x: endX, y: midY } },
                          { from: { x: endX, y: midY }, to: { x: endX, y: nextBox.y + 8 } },
                        ],
                        head: { x: endX, y: nextBox.y + 8, angle: Math.PI / 2 },
                      };
                    })()
                  : null;
            return (
              <g key={node.id}>
                <path
                  data-obstacle={`card-${node.id}`}
                  d={strokeRect(box.x, box.y, box.width, box.height, 900 + index * 31, 3)}
                  stroke={index === 0 ? signal : ink}
                  strokeWidth={t.stroke.rule + 1}
                  {...drawOn(2600, draw)}
                />
                {connector ? (
                  <g>
                    {connector.legs.map((leg: { from: { x: number; y: number }; to: { x: number; y: number } }, legIndex: number) => (
                      <path
                        key={`leg-${legIndex}`}
                        d={strokeLine(leg.from, leg.to, 1300 + index * 7 + legIndex, 2)}
                        stroke={ink}
                        strokeWidth={t.stroke.rule}
                        {...drawOn(420, progress(frame, lineStart, stepFrames * 0.5))}
                      />
                    ))}
                    {/* Arrowhead on the target edge, drawn only once the shaft has arrived. */}
                    {progress(frame, lineStart, stepFrames * 0.5) >= 1 ? (
                      <polygon
                        points={[
                          `${connector.head.x},${connector.head.y}`,
                          `${connector.head.x - 16 * Math.cos(connector.head.angle) - 9 * Math.sin(connector.head.angle)},${connector.head.y - 16 * Math.sin(connector.head.angle) + 9 * Math.cos(connector.head.angle)}`,
                          `${connector.head.x - 16 * Math.cos(connector.head.angle) + 9 * Math.sin(connector.head.angle)},${connector.head.y - 16 * Math.sin(connector.head.angle) - 9 * Math.cos(connector.head.angle)}`,
                        ].join(" ")}
                        fill={ink}
                      />
                    ) : null}
                  </g>
                ) : null}
              </g>
            );
          })}
        </g>
      </svg>

      {/* Each card carries a line drawing of the object it stands for, revealed stroke by stroke on
          the card's own beat. A card with nothing inside it is a text box; the drawing is what lets
          the chain be read without the labels. */}
      {scene.nodes.map((node, index) => {
        const box = boxAt(index);
        const start = 10 + index * stepFrames + Math.round(stepFrames * 0.3);
        const p = progress(frame, start, Math.max(8, Math.round(stepFrames * 0.8)));
        if (p <= 0) return null;
        const size = Math.min(box.width * 0.46, box.height * 0.42);
        const primitives = drawingFor(node.object, barScale(node));
        const shown = primitives.slice(0, Math.max(1, Math.ceil(primitives.length * p)));
        return (
          <div
            key={`drawing-${node.id}`}
            data-obstacle={`glyph-${node.id}`}
            style={{
              position: "absolute",
              left: box.x + (box.width - size) / 2,
              top: box.y + box.height * 0.08,
              width: size,
              height: size,
              transform: "rotate(-1.2deg)",
            }}
          >
            <Primitives
              primitives={shown}
              left={0}
              top={0}
              size={size}
              ink={index === 0 ? signal : ink}
              strokeWidth={6}
            />
          </div>
        );
      })}

      {/* Lettering is HTML so the Arabic stack shapes correctly; it sits on the ink layer. */}
      {scene.nodes.map((node, index) => {
        const box = boxAt(index);
        const reveal = progress(frame, 10 + index * stepFrames + 8, stepFrames * 0.5);
        if (reveal <= 0) return null;
        const rtl = /[\u0600-\u06FF]/.test(node.label);
        const isHeadlineNode = scene.headline_quantity === node.id;
        return (
          <div
            key={`label-${node.id}`}
            data-obstacle={`label-${node.id}`}
            data-label={`label-${node.id}`}
            data-label-owner={`card-${node.id}`}
            style={{
              position: "absolute",
              left: box.x,
              top: box.y + box.height * 0.54,
              width: box.width,
              height: box.height * 0.44,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 12,
              opacity: reveal,
              color: ink,
              // The padding comes down from 20 to 8 so the card can hold a one-line label and the
              // value line without shrinking either: 145.2 px of box less 16 px of padding is 129.2
              // usable, against 45.6 px of label, a 12 px gap and 47.52 px of value line, 105.12,
              // leaving 24.08. The padding is air; the type sizes are untouched.
              padding: 8,
            }}
          >
            <div
              style={{
                fontFamily: fontFor("whiteboard", node.label),
                fontSize: 38,
                lineHeight: 1.2,
                direction: rtl ? "rtl" : "ltr",
                textAlign: "center",
                wordBreak: "break-word",
                hyphens: "auto",
              }}
            >
              {node.label}
            </div>
            {isHeadlineNode && node.quantity ? (
              <ValueLine
                language="whiteboard"
                quantity={node.quantity}
                size={t.type.body}
                unitSize={t.type.note}
                align="center"
                rtl={/[\u0600-\u06FF]/.test(node.quantity.unit_ar ?? "")}
              />
            ) : null}
          </div>
        );
      })}

      {/* The headline statement, written last: ink for legibility, accent reserved for the underline. */}
      {(() => {
        const schedule = captionSchedule === "reading"
          ? scheduleFor("whiteboard", scene.statements, scene.nodes.length, stepFrames)
          : null;
        const segment = schedule ? activeSegment(schedule, frame) : null;
        if (schedule && !segment) return null;
        const reveal = progress(frame, segment ? segment.from : 10 + scene.nodes.length * stepFrames, stepFrames);
        if (reveal <= 0) return null;
        const line = segment ? segment.text : scene.statements[0] ?? scene.title;
        const rtl = /[\u0600-\u06FF]/.test(line);
        return (
          <div
            style={{
              position: "absolute",
              left: grid.left,
              // Below the last node row, not on it: the caption starts where the grid ends.
              top: CARD_TOP + 2 * (boxHeight + ROW_GAP) + boxHeight + 94,
              width: grid.width,
              opacity: reveal,
              fontFamily: fontFor("whiteboard", line),
              fontSize: 52,
              lineHeight: 1.3,
              color: ink,
              direction: rtl ? "rtl" : "ltr",
              textAlign: rtl ? "right" : "left",
            }}
          >
            <span data-caption-text="statement" style={{ display: "inline-block", borderBottom: `${t.stroke.heavy}px solid ${accent}`, paddingBottom: 8 }}>
              {line}
            </span>
          </div>
        );
      })()}
    </AbsoluteFill>
  );
}
