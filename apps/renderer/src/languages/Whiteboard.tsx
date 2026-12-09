/**
 * Whiteboard Explainer: warm board, ghost marks, multiply ink, three marker colours with fixed
 * meanings, strokes that draw on in stroke order.
 */

import { AbsoluteFill, useCurrentFrame } from "remotion";

import { drawOn, strokeLine, strokeRect } from "./handDrawn.js";
import { activeSegment, scheduleFor } from "./captionSchedule.js";
import { ValueLine, separationFloor, valueLineHeight } from "./ValueLine.js";
import { cell, makeGrid, progress, valueLine, type Scene } from "./scene.js";
import { Primitives } from "../vocabulary/Primitives.js";
import { inkBand, present, shareFraction } from "../vocabulary/objects.js";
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
  // The lettering box holds the worst case it can be asked to hold: a two-line label at 38 px, the
  // separation floor, and the value line at body size, plus 8 px of padding top and bottom. It is
  // derived from the type rather than declared as a fraction of the card, because the fraction is
  // what made it 145.2 px for 158.22 px of content. The drawing pays the difference, and the crop of
  // its box to the ink's own band is what makes that affordable.
  // The value line is the part the old reservation got wrong: `body * 1.08` is one row of prose,
  // and the line the card actually draws is two rows on every card that carries a comparison, which
  // measured 126.14 px against the 49.68 the box reserved. The shortfall put the lettering box over
  // the glyph at every frame. The height now comes from the same function that lays the line out,
  // for the widest case in the scene, and the 8% zone above the lettering is gone because it held
  // nothing: the drawing's union top measured 315.59 against a band top of 192, so 123.59 px of that
  // band was empty air. The padding gives 0.8 px back because it is air, not type.
  const LABEL_PADDING = 8;
  const labelRowWidth = boxWidth - 2 * LABEL_PADDING;
  const worstValueLine = scene.nodes.reduce((tallest, node) => {
    if (!node.quantity) return tallest;
    return Math.max(tallest, valueLineHeight("whiteboard", valueLine(node.quantity), labelRowWidth, t.type.body, t.type.note));
  }, 0);
  const LABEL_BOX_H = 2 * 38 * 1.2 + separationFloor(t.type.note) + worstValueLine + 2 * LABEL_PADDING;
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
        const primitives = drawingFor(node.object, barScale(node));
        const shown = primitives.slice(0, Math.max(1, Math.ceil(primitives.length * p)));
        // The glyph's width is the scale, and its height is its own ink's band. A square box drew the
        // share's two rects, a 50 unit band, inside 100 units of height and reserved 69.3 px that
        // carried nothing. Read from the whole drawing, not the part revealed so far, so the box does
        // not resize as the strokes draw on.
        const glyphWidth = Math.min(box.width * 0.46, box.height * 0.42);
        const band = inkBand(primitives);
        const bandHeight = band.bottom - band.top;
        const glyphHeight = glyphWidth * (bandHeight / 100);
        // The zone starts 25.6 px below the card's top edge: the 8% inset reserved 153.6 px of air the
        // drawing never used, and 25.6 is what the composition needs to breathe at this card size.
        const zoneTop = box.y + 25.6;
        const zoneBottom = box.y + box.height - LABEL_BOX_H;
        // The drawing is what gives when the lettering box needs the room, never the type size. The
        // glyph is fitted to the zone by its rotated bounding box, because the box is turned 1.2
        // degrees and its bounding rect reads taller than its height: at the old reservation the
        // glyph's foot sat 4 px inside the lettering box on every frame.
        const theta = (1.2 * Math.PI) / 180;
        const zoneH = Math.max(0, zoneBottom - zoneTop);
        const rotatedH = glyphHeight * Math.cos(theta) + glyphWidth * Math.sin(theta);
        const fit = rotatedH > zoneH ? zoneH / rotatedH : 1;
        const fittedWidth = glyphWidth * fit;
        const fittedHeight = glyphHeight * fit;
        const glyphTop = zoneTop + Math.max(0, (zoneH - fittedHeight) / 2);
        return (
          <div
            key={`drawing-${node.id}`}
            data-obstacle={`glyph-${node.id}`}
            style={{
              position: "absolute",
              left: box.x + (box.width - fittedWidth) / 2,
              top: glyphTop,
              width: fittedWidth,
              height: fittedHeight,
              transform: "rotate(-1.2deg)",
            }}
          >
            <Primitives
              primitives={shown}
              left={0}
              top={0}
              size={fittedWidth}
              height={fittedHeight}
              viewBox={`0 ${band.top} 100 ${bandHeight}`}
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
            // The box this lettering was given, declared so a gate can compare it to the ink that
            // landed in it. The height is the layout's own figure, not the rendered rect: a rect
            // measured after the fact agrees with the ink by definition and could never fail.
            data-label-box-width={Math.round(box.width * 10) / 10}
            data-label-box-height={Math.round(LABEL_BOX_H * 10) / 10}
            style={{
              position: "absolute",
              left: box.x,
              top: box.y + box.height - LABEL_BOX_H,
              width: box.width,
              height: LABEL_BOX_H,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: separationFloor(t.type.note),
              opacity: reveal,
              color: ink,
              // Padding is air and the type is not, so the air pays first: 8 px, not 20. The gap
              // above is the same separation floor the value line uses inside itself, 19.5 px, and
              // not the 12 px this card carried before, which was 7.5 px under that floor.
              padding: LABEL_PADDING,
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
