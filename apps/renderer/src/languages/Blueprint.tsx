/**
 * Blueprint: pale ruled drawing on a dark ground, dimension lines with arrowheads, a title block,
 * and strokes that draw on along their length in drafting order.
 */

import { AbsoluteFill, useCurrentFrame } from "remotion";

import { progress, type Scene, type SceneQuantity } from "./scene.js";
import { fontFor, tokens } from "./tokens.js";

export type BlueprintProps = {
  scene: Scene;
  stepFrames?: number;
};

type Placement = { id: string; label: string; note?: string; x: number; y: number; w: number; h: number; quantity?: SceneQuantity };

/**
 * Lay the scene out from its own structure. Nodes are ordered by walking the edges, so the drawing
 * follows the graph rather than the array, and a branching scene reads as a branch.
 */
function place(scene: Scene, sheet: { left: number; top: number; width: number; height: number }): Placement[] {
  const byId = new Map(scene.nodes.map((node) => [node.id, node]));
  const degree = new Map<string, number>();
  for (const node of scene.nodes) degree.set(node.id, 0);
  for (const edge of scene.edges) {
    degree.set(edge.from, (degree.get(edge.from) ?? 0) + 1);
    degree.set(edge.to, (degree.get(edge.to) ?? 0) + 1);
  }
  const order: string[] = [];
  const seen = new Set<string>();
  const walk = (id: string) => {
    if (seen.has(id) || !byId.has(id)) return;
    seen.add(id);
    order.push(id);
    for (const edge of scene.edges) {
      if (edge.from === id) walk(edge.to);
      if (edge.to === id) walk(edge.from);
    }
  };
  // Start at an end of the graph when there is one, so a chain reads in its own direction.
  const ends = scene.nodes.filter((node) => (degree.get(node.id) ?? 0) <= 1).map((node) => node.id);
  for (const id of [...ends, ...scene.nodes.map((node) => node.id)]) walk(id);

  const columns = order.length > 4 ? 3 : 2;
  const rows = Math.ceil(order.length / columns);
  const cellW = (sheet.width - 120) / columns;
  // Rows fill the sheet rather than crowding into its top: a schematic that uses a third of the page
  // reads as an unfinished drawing.
  const cellH = (sheet.height - 220) / Math.max(1, rows);
  return order.map((id, index) => {
    const node = byId.get(id)!;
    const column = index % columns;
    const row = Math.floor(index / columns);
    return {
      id,
      label: node.label,
      note: node.note,
      x: sheet.left + 60 + column * cellW,
      y: sheet.top + 130 + row * cellH,
      w: cellW - 40,
      h: Math.min(220, cellH - 140),
      quantity: node.quantity,
    };
  });
}

export function Blueprint({ scene, stepFrames = 24 }: BlueprintProps) {
  const frame = useCurrentFrame();
  const t = tokens("blueprint");
  const ink = t.ink;
  // 1450 not 1500: the caption below the sheet needs the band the stress fixture occupies, and
  // the drawing gives up the height rather than the caption giving up its type size.
  const sheet = { left: 84, top: 120, width: 912, height: 1330 };

  const drawn = (index: number) => progress(frame, 6 + index * 8, 20);
  const placements = place(scene, sheet);
  const centre = new Map(placements.map((item) => [item.id, { x: item.x + item.w / 2, y: item.y + item.h / 2 }]));
  // A quantity is drawn to scale only against nodes that measure the same thing.
  const metrics = new Map<string, number>();
  for (const item of placements) {
    if (item.quantity) metrics.set(item.quantity.metric, Math.max(metrics.get(item.quantity.metric) ?? 0, item.quantity.value));
  }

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

        {/* Nodes, each plate drawn on its own stroke. */}
        <g fill="none" stroke={ink} strokeWidth={t.stroke.rule} strokeLinecap="round">
          {placements.map((item, index) => {
            const p = drawn(index);
            if (p <= 0) return null;
            const dash = 4000;
            const style = { strokeDasharray: dash, strokeDashoffset: dash * (1 - p) };
            return <rect key={`node-${item.id}`} x={item.x} y={item.y} width={item.w} height={item.h} style={style} />;
          })}
        </g>

        {/* Relations, drawn from the scene's own edges and labelled with what they assert. */}
        <g fill="none" stroke={t.signal} strokeWidth={t.stroke.hair}>
          {scene.edges.map((edge, index) => {
            const from = centre.get(edge.from);
            const to = centre.get(edge.to);
            if (!from || !to) return null;
            const p = progress(frame, 40 + index * 6, 18);
            if (p <= 0) return null;
            const ex = from.x + (to.x - from.x) * p;
            const ey = from.y + (to.y - from.y) * p;
            const midX = (from.x + to.x) / 2;
            return (
              <g key={`edge-${index}`}>
                <line x1={from.x} y1={from.y} x2={ex} y2={ey} strokeDasharray={edge.relation === "supports" || edge.relation === "measures" ? "10 8" : undefined} />
                {p >= 1 ? (
                  <circle
                    cx={to.x + (from.x - to.x) * 0.09}
                    cy={to.y + (from.y - to.y) * 0.09}
                    r={5}
                    fill={t.signal}
                    stroke="none"
                    opacity={0.85}
                  />
                ) : null}
              </g>
            );
          })}
        </g>

      </svg>

      {/* A dimension only where the content has a measurement. The bar is scaled against nodes that
          share its metric and the callout states the value with its unit; no millimetres are invented
          for a subject that has no physical size. Numbers are isolated so Arabic text and a Latin
          range do not reorder each other. */}
      {placements.map((item, index) => {
        if (!item.quantity) return null;
        const p = progress(frame, 70 + index * 6, 20);
        if (p <= 0) return null;
        const max = metrics.get(item.quantity.metric) ?? item.quantity.value;
        const width = 60 + (item.quantity.value / Math.max(1, max)) * (item.w - 120);
        const rtl = /[\u0600-\u06FF]/.test(item.quantity.scope);
        return (
          <div key={`dim-${item.id}`} style={{ position: "absolute", left: item.x + 20, top: item.y + item.h + 18, width: item.w - 20, opacity: p }}>
            <div style={{ height: 2, width: width * p, backgroundColor: t.signal }} />
            <div
              style={{
                marginTop: 6,
                fontFamily: fontFor("blueprint", item.quantity.unit),
                fontSize: 20,
                lineHeight: 1.25,
                color: t.signal,
                direction: rtl ? "rtl" : "ltr",
                unicodeBidi: "plaintext",
                textAlign: rtl ? "right" : "left",
              }}
            >
              {`\u2066${item.quantity.value} ${item.quantity.unit}\u2069`}
            </div>
          </div>
        );
      })}

      {/* Node labels, inside their plates and wrapping there. */}
      {placements.map((item, index) => {
        const p = progress(frame, 10 + index * 8, 16);
        if (p <= 0) return null;
        const rtl = /[\u0600-\u06FF]/.test(item.label);
        return (
          <div
            key={`label-${item.id}`}
            style={{
              position: "absolute",
              left: item.x + 16,
              top: item.y + 16,
              width: item.w - 32,
              height: item.h - 32,
              display: "flex",
              alignItems: "center",
              justifyContent: rtl ? "flex-end" : "flex-start",
              fontFamily: fontFor("blueprint", item.label),
              // The label wraps inside the plate rather than spilling past its edge: 26 px holds a
              // three-word Arabic phrase on two lines in a 170 px plate.
              fontSize: 26,
              lineHeight: 1.3,
              wordBreak: "break-word",
              color: ink,
              opacity: p,
              direction: rtl ? "rtl" : "ltr",
              unicodeBidi: "plaintext",
              textAlign: rtl ? "right" : "left",
            }}
          >
            {item.label}
          </div>
        );
      })}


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
