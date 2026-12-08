/**
 * Draw a vocabulary presentation inside a box on the frame.
 *
 * The vocabulary hands back primitives in a 0..100 box; this maps them to SVG. Every language uses
 * the same mapping, so a pictogram, a schematic and a line drawing of the same object differ in the
 * presentation the vocabulary chose, not in a private copy of the shape.
 */

import type { Primitive } from "./objects.js";

export type PrimitivesProps = {
  primitives: Primitive[];
  /** Left edge, top edge and size of the 0..100 box on the frame, in pixels. */
  left: number;
  top: number;
  size: number;
  /** Height, when the fact's own aspect is not square. Defaults to `size`. */
  height?: number;
  /** The part of the 0..100 box that holds the drawing, when the box's own padding is not wanted. */
  viewBox?: string;
  preserveAspectRatio?: string;
  ink: string;
  accent?: string;
  label?: string;
  note?: string;
  value?: string;
  strokeWidth?: number;
  opacity?: number;
};

export function Primitives({
  primitives,
  left,
  top,
  size,
  height,
  viewBox,
  preserveAspectRatio,
  ink,
  accent,
  label,
  note,
  value,
  strokeWidth = 3,
  opacity = 1,
}: PrimitivesProps) {
  const scale = size / 100;
  const text = (slot: "label" | "note" | "value") => (slot === "label" ? label : slot === "note" ? note : value);
  return (
    <svg
      width={size}
      height={height ?? size}
      viewBox={viewBox ?? "0 0 100 100"}
      preserveAspectRatio={preserveAspectRatio ?? "xMidYMid meet"}
      style={{ position: "absolute", left, top, opacity, overflow: "visible" }}
    >
      <g stroke={ink} strokeWidth={strokeWidth / scale} fill="none" strokeLinecap="round" strokeLinejoin="round">
        {primitives.map((item, index) => {
          switch (item.shape) {
            case "circle":
              return (
                <circle
                  key={index}
                  cx={item.cx}
                  cy={item.cy}
                  r={item.r}
                  fill={item.fill ? (accent ?? ink) : "none"}
                />
              );
            case "rect":
              return (
                <rect
                  key={index}
                  x={item.x}
                  y={item.y}
                  width={item.w}
                  height={item.h}
                  fill={item.fill ? (accent ?? ink) : "none"}
                />
              );
            case "line":
              return <line key={index} x1={item.x1} y1={item.y1} x2={item.x2} y2={item.y2} />;
            case "path":
              return <path key={index} d={item.d} fill={item.fill ? (accent ?? ink) : "none"} />;
            case "text": {
              const content = text(item.slot);
              if (!content) return null;
              return (
                <text
                  key={index}
                  x={item.x}
                  y={item.y}
                  fontSize={7}
                  textAnchor="middle"
                  fill={ink}
                  stroke="none"
                  style={{ fontFamily: "inherit" }}
                >
                  {content}
                </text>
              );
            }
            default:
              return null;
          }
        })}
      </g>
    </svg>
  );
}
