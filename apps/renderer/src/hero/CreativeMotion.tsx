import { Img, interpolate, useCurrentFrame, useVideoConfig, staticFile, Video } from "remotion";
import type { CSSProperties } from "react";

import { frameAtOrAfter } from "./program-frames.js";
import type { MotionGraphic } from "./MotionGraphic.js";

type Props = {
  graphic: MotionGraphic;
  assetName?: string;
  fontFamily?: string;
  accent?: string;
};

const clamp = (value: number) => Math.max(0, Math.min(1, value));

function progressAt(frame: number, start: number, duration: number) {
  return clamp(interpolate(frame - start, [0, Math.max(1, duration)], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }));
}

function safeAssetName(name: string | undefined): string {
  if (!name || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(name)) {
    throw new Error("creative motion asset must be a staged local filename");
  }
  return name;
}

function GraphicAsset({ name, fit }: { name: string; fit: "cover" | "contain" }) {
  const source = staticFile(safeAssetName(name));
  const style = { width: "100%", height: "100%", objectFit: fit as "cover" | "contain" };
  return /\.(mp4|webm|mov)$/i.test(name)
    ? <Video src={source} muted loop style={style} />
    : <Img src={source} style={style} />;
}

function baseBox(graphic: MotionGraphic): CSSProperties {
  return { position: "absolute", left: graphic.x ?? 72, top: graphic.y ?? 760, width: graphic.width ?? 420, height: graphic.height ?? 300, pointerEvents: "none" };
}

/** MotionForge-inspired, Remotion-native, frame-deterministic treatments. */
export function CreativeMotionGraphic({ graphic, assetName, fontFamily, accent = "#f6c875" }: Props) {
  const { fps } = useVideoConfig();
  if (fps !== 30) throw new Error("creative motion requires the canonical 30/1 program grid");
  if (graphic.template === "kinetic_typography") return <KineticTypography graphic={graphic} fontFamily={fontFamily} accent={accent} />;
  const filename = safeAssetName(assetName);
  if (graphic.template === "image_reveal") return <ImageExpansionReveal graphic={graphic} assetName={filename} accent={accent} />;
  if (graphic.template === "mask_reveal") return <GeometricMaskReveal graphic={graphic} assetName={filename} accent={accent} />;
  throw new Error(`unsupported creative motion template ${String(graphic.template)}`);
}

function KineticTypography({ graphic, fontFamily }: Props) {
  const frame = useCurrentFrame();
  const start = frameAtOrAfter(graphic.interval?.output_start_us);
  const duration = graphic.parameters?.duration_frames ?? 18;
  const stagger = graphic.parameters?.stagger_frames ?? 3;
  const travel = graphic.parameters?.translate_px ?? 72;
  const variant = graphic.parameters?.variant ?? "velocity";
  const direction = graphic.parameters?.entry_direction ?? "up";
  const language = graphic.language ?? "en-US";
  const tokens = (graphic.display_text ?? "").replace(/\s+/g, " ").trim().split(/(\s+)/g).filter(Boolean);
  const isRtl = language.toLowerCase().startsWith("ar");
  const style: CSSProperties = {
    ...baseBox(graphic), display: "flex", flexWrap: "wrap", alignContent: "center", color: "#fff",
    fontFamily: fontFamily ?? "'DejaVu Sans', sans-serif", fontSize: Math.min(112, Math.max(36, Math.round((graphic.height ?? 300) * 0.25))),
    fontWeight: 800, lineHeight: 1.08, direction: isRtl ? "rtl" : "ltr", unicodeBidi: "plaintext", textAlign: isRtl ? "right" : "left",
    textShadow: "0 4px 14px rgba(0,0,0,.62)",
  };
  return <div style={style} aria-hidden="true">
    {tokens.map((token, index) => {
      if (/^\s+$/.test(token)) return <span key={`space-${index}`}>{token}</span>;
      const p = progressAt(frame, start + index * stagger, duration);
      const offset = (1 - p) * travel;
      const translate = direction === "down" ? `translateY(${-offset}px)` : direction === "left" ? `translateX(${offset}px)` : direction === "right" ? `translateX(${-offset}px)` : direction === "scale" ? "translate3d(0,0,0)" : `translateY(${offset}px)`;
      const tokenStyle: CSSProperties = variant === "stretching"
        ? { display: "inline-block", opacity: p, transform: `scaleY(${0.55 + p * 0.45}) scaleX(${1.12 - p * 0.12})`, transformOrigin: "center bottom" }
        : variant === "reveal"
          ? { display: "inline-block", opacity: p > 0 ? 1 : 0, clipPath: `inset(0 ${100 - p * 100}% 0 0)` }
          : { display: "inline-block", opacity: p, transform: translate, filter: `blur(${(1 - p) * 8}px)` };
      return <span key={`word-${index}`} style={tokenStyle}>{token}</span>;
    })}
  </div>;
}

function ImageExpansionReveal({ graphic, assetName, accent }: Props) {
  const frame = useCurrentFrame();
  const start = frameAtOrAfter(graphic.interval?.output_start_us);
  const p = progressAt(frame, start, graphic.parameters?.duration_frames ?? 24);
  const eased = 1 - Math.pow(1 - p, 3);
  const params = graphic.parameters;
  const x = interpolate(eased, [0, 1], [params?.thumbnail_x ?? 72, graphic.x ?? 72]);
  const y = interpolate(eased, [0, 1], [params?.thumbnail_y ?? 760, graphic.y ?? 760]);
  const width = interpolate(eased, [0, 1], [params?.thumbnail_width ?? 300, graphic.width ?? 420]);
  const height = interpolate(eased, [0, 1], [params?.thumbnail_height ?? 220, graphic.height ?? 300]);
  return <div style={{ ...baseBox(graphic), left: x, top: y, width, height, opacity: p, overflow: "hidden", borderRadius: `${Math.round((1 - eased) * 24)}px`, border: `2px solid ${accent}aa`, boxShadow: "0 16px 34px rgba(0,0,0,.35)" }} aria-hidden="true">
    <GraphicAsset name={safeAssetName(assetName)} fit={params?.asset_fit ?? "cover"} />
  </div>;
}

function GeometricMaskReveal({ graphic, assetName, accent }: Props) {
  const frame = useCurrentFrame();
  const start = frameAtOrAfter(graphic.interval?.output_start_us);
  const p = progressAt(frame, start, graphic.parameters?.duration_frames ?? 20);
  const params = graphic.parameters;
  const x = `${((params?.mask_origin_x_permille ?? 500) / 10).toFixed(2)}%`;
  const y = `${((params?.mask_origin_y_permille ?? 500) / 10).toFixed(2)}%`;
  const shape = params?.mask_shape ?? "circle";
  const clipPath = shape === "ellipse" ? `ellipse(${Math.max(1, p * 150)}% ${Math.max(1, p * 130)}% at ${x} ${y})` : shape === "rounded_rect" ? `inset(${(1 - p) * 50}% ${(1 - p) * 50}% ${(1 - p) * 50}% ${(1 - p) * 50}% round ${Math.round((1 - p) * 36)}px)` : `circle(${Math.max(1, p * 150)}% at ${x} ${y})`;
  return <div style={{ ...baseBox(graphic), overflow: "hidden", clipPath, opacity: p > 0 ? 1 : 0, border: `2px solid ${accent}66` }} aria-hidden="true">
    <GraphicAsset name={safeAssetName(assetName)} fit={params?.asset_fit ?? "cover"} />
  </div>;
}
