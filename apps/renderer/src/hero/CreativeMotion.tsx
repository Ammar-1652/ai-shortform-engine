import { Img, continueRender, delayRender, interpolate, Loop, OffthreadVideo, Sequence, useCurrentFrame, useVideoConfig, staticFile } from "remotion";
import { useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";

import {
  cardPlaybackWindow,
  resolveStickyGridLayout,
  resolveTextStackLayout,
  STACK_MIN_FONT_PX,
  STACK_MIN_BODY_FONT_PX,
  textStackMeasurementIdentity,
  textStackMeasurementIsCurrent,
} from "./creative-layout.js";
import { frameAtOrAfter } from "./program-frames.js";
import type { MotionGraphic } from "./MotionGraphic.js";

type Props = {
  graphic: MotionGraphic;
  assetName?: string;
  assetNames?: Record<string, string>;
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

/** Canonical source frame selected when a motion event begins. */
export function creativeAssetSourceStartFrame(sourceInUs = 0): number {
  return frameAtOrAfter(typeof sourceInUs === "number" ? sourceInUs : 0);
}

/** Event-local visibility derived only from probed media facts and loop policy. */
export function creativeAssetVisibleAtLocalFrame(
  localFrame: number,
  sourceInUs: number,
  durationUs: number | undefined,
  loop: boolean,
): boolean {
  if (loop || durationUs === undefined) return true;
  const sourceStart = creativeAssetSourceStartFrame(sourceInUs);
  const sourceDuration = frameAtOrAfter(durationUs);
  return localFrame < Math.max(0, sourceDuration - sourceStart);
}

/**
 * The single authoritative source-frame progression for a bound asset.
 *
 * Looping playback wraps inside the probed window:
 * `sourceStart + (localFrame % availableFrames)`. Non-looping playback advances
 * once from `sourceStart` and ends at the probed duration. The renderer must
 * never add the event-local frame to `startFrom`: `OffthreadVideo` already
 * advances on its own frame context, and doing both advances the source twice.
 */
export function creativeAssetPlaybackFrame(
  localFrame: number,
  sourceInUs = 0,
  durationUs?: number,
  loop = false,
): number {
  const sourceStart = creativeAssetSourceStartFrame(sourceInUs);
  if (durationUs === undefined) return sourceStart + localFrame;
  const availableFrames = Math.max(0, frameAtOrAfter(durationUs) - sourceStart);
  if (!loop || availableFrames === 0) return sourceStart + localFrame;
  return sourceStart + (localFrame % availableFrames);
}

/** Usable source frames between the probed source-in and the probed duration. */
export function creativeAssetAvailableFrames(sourceInUs = 0, durationUs?: number): number | undefined {
  if (durationUs === undefined) return undefined;
  return Math.max(0, frameAtOrAfter(durationUs) - creativeAssetSourceStartFrame(sourceInUs));
}

function GraphicAsset({
  name,
  fit,
  sourceInUs = 0,
  durationUs,
  mediaType,
  eventStartFrame,
  eventDurationFrames,
  loop = false,
}: {
  name: string;
  fit: "cover" | "contain";
  sourceInUs?: number;
  durationUs?: number;
  mediaType: "image" | "video";
  eventStartFrame: number;
  eventDurationFrames: number;
  loop?: boolean;
}) {
  return (
    <Sequence from={eventStartFrame} durationInFrames={eventDurationFrames}>
      <GraphicAssetPlayback
        name={name}
        fit={fit}
        sourceInUs={sourceInUs}
        durationUs={durationUs}
        mediaType={mediaType}
        loop={loop}
      />
    </Sequence>
  );
}

function GraphicAssetPlayback({
  name,
  fit,
  sourceInUs = 0,
  durationUs,
  mediaType,
  loop = false,
}: Omit<Parameters<typeof GraphicAsset>[0], "eventStartFrame" | "eventDurationFrames">) {
  // The component is mounted inside the event Sequence, so OffthreadVideo's own
  // frame context is already the event-local frame. Reading a local frame here
  // and adding it to `startFrom` would advance the source clock twice.
  const source = staticFile(safeAssetName(name));
  const sourceStart = creativeAssetSourceStartFrame(typeof sourceInUs === "number" ? sourceInUs : 0);
  const availableFrames = creativeAssetAvailableFrames(
    typeof sourceInUs === "number" ? sourceInUs : 0,
    durationUs,
  );
  const style = { width: "100%", height: "100%", objectFit: fit as "cover" | "contain" };
  if (mediaType !== "video") return <Img src={source} style={style} />;
  if (availableFrames !== undefined && availableFrames <= 0) return null;
  // `startFrom` is a fixed source offset. The local event frame is never added
  // to it: OffthreadVideo advances from its own frame context, so adding the
  // local frame here would advance the source clock twice.
  if (availableFrames !== undefined && loop) {
    return (
      <Loop durationInFrames={availableFrames}>
        <OffthreadVideo src={source} muted startFrom={sourceStart} style={style} />
      </Loop>
    );
  }
  if (availableFrames !== undefined) {
    // End of asset is an explicit absence, not a silently held last frame.
    return (
      <Sequence durationInFrames={availableFrames}>
        <OffthreadVideo src={source} muted startFrom={sourceStart} style={style} />
      </Sequence>
    );
  }
  return <OffthreadVideo src={source} muted startFrom={sourceStart} style={style} />;
}

function baseBox(graphic: MotionGraphic): CSSProperties {
  return { position: "absolute", left: graphic.x ?? 72, top: graphic.y ?? 760, width: graphic.width ?? 420, height: graphic.height ?? 300, pointerEvents: "none" };
}

/** MotionForge-inspired, Remotion-native, frame-deterministic treatments. */
export function CreativeMotionGraphic({ graphic, assetName, assetNames, fontFamily, accent = "#f6c875" }: Props) {
  const { fps } = useVideoConfig();
  if (fps !== 30) throw new Error("creative motion requires the canonical 30/1 program grid");
  if (graphic.template === "kinetic_typography") return <KineticTypography graphic={graphic} fontFamily={fontFamily} accent={accent} />;
  if (graphic.template === "text_stack_3d") return <TextStack3D graphic={graphic} fontFamily={fontFamily} accent={accent} />;
  if (graphic.template === "sticky_grid") {
    // A card list carries its own asset bindings; the single staged asset is
    // only the backward-compatible fallback for the repeated-asset version.
    const filename = assetName ? safeAssetName(assetName) : undefined;
    return <StickyGrid graphic={graphic} assetName={filename} assetNames={assetNames} accent={accent} />;
  }
  const filename = safeAssetName(assetName);
  if (graphic.template === "image_reveal") return <ImageExpansionReveal graphic={graphic} assetName={filename} accent={accent} />;
  if (graphic.template === "mask_reveal") return <GeometricMaskReveal graphic={graphic} assetName={filename} accent={accent} />;
  throw new Error(`unsupported creative motion template ${String(graphic.template)}`);
}

function TextStack3D({ graphic, fontFamily, accent = "#f6c875" }: Props) {
  const frame = useCurrentFrame();
  // The block the text actually occupies is measured, not estimated: the
  // estimate was 26 px short of what the probe measured on a long line.
  const start = frameAtOrAfter(graphic.interval?.output_start_us);
  const end = Math.max(start + 1, frameAtOrAfter(graphic.interval?.output_end_us));
  const p = progressAt(frame, start, graphic.parameters?.duration_frames ?? 24);
  const exit = clamp((end - frame) / (graphic.parameters?.exit_frames ?? 6));
  const layers = Math.max(1, Math.min(8, graphic.parameters?.layer_count ?? 4));
  const depth = graphic.parameters?.depth_px ?? 14;
  const perspective = graphic.parameters?.perspective_permille ?? 900;
  const rx = graphic.parameters?.rotation_x_deg ?? 0;
  const ry = graphic.parameters?.rotation_y_deg ?? 0;
  const isRtl = (graphic.language ?? "en-US").toLowerCase().startsWith("ar");
  // One resolver owns the geometry the transformed stack actually occupies. It
  // throws rather than letting the painted text leave the declared rectangle or
  // the frame, which is what the earlier declared-box-only model allowed.
  const maxFontPx = Math.min(112, Math.max(38, Math.round((graphic.height ?? 300) * 0.25)));
  const [fitFontPx, setFitFontPx] = useState(maxFontPx);
  const [measuredBlock, setMeasuredBlock] = useState<
    { identity: string; width: number; height: number; fontPx: number } | undefined
  >(undefined);
  const [fontsReady, setFontsReady] = useState(false);
  const measureRef = useRef<HTMLDivElement | null>(null);
  // The measurement box belongs to this instance. A document-wide selector would let two
  // mounted stacks read one another's dimensions.
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [measureHandle] = useState(() => delayRender("measuring the dimensional text stack"));
  // The declared box alone gives the content area, which is an input to the identity; the
  // measured block only changes the fitted size, never the area being fitted into.
  const provisional = resolveTextStackLayout({
    width: graphic.width ?? 300,
    height: graphic.height ?? 300,
    depthPx: depth,
    layerCount: layers,
    perspectivePermille: perspective,
    rotationXDeg: rx,
    rotationYDeg: ry,
    textLength: (graphic.display_text ?? "").replace(/\s+/g, " ").trim().length,
  });
  // A measurement is only reusable for the exact text, face, readiness, direction, box,
  // depth, perspective, rotation and size it was taken with. Two mounted stacks have two
  // identities, so neither can accept the other's numbers.
  const measurementIdentity = textStackMeasurementIdentity({
    text: graphic.display_text ?? "",
    fontFamily: fontFamily ?? "",
    fontsReady,
    language: graphic.language ?? "en-US",
    direction: isRtl ? "rtl" : "ltr",
    contentWidth: provisional.contentWidth,
    contentHeight: provisional.contentHeight,
    depthPx: depth,
    layerCount: layers,
    perspectivePermille: perspective,
    rotationXDeg: rx,
    rotationYDeg: ry,
    maxFontPx,
  });
  const currentMeasurement = textStackMeasurementIsCurrent(measuredBlock, measurementIdentity)
    ? measuredBlock
    : undefined;
  // The block is measured in the browser and the font shrinks until the real
  // block fits the content box, then the resolver is given that measurement.
  // A single analytic ratio is not enough: the rendered face wraps this text
  // into more lines than an average glyph advance predicts, and the number of
  // lines does not scale linearly with the font size.
  useLayoutEffect(() => {
    const element = measureRef.current;
    const box = boxRef.current;
    // A block measured before the face loaded is measured in a fallback face and is not
    // the block the render paints. Wait for readiness, then measure under the ready identity.
    let cancelled = false;
    void document.fonts.ready.then(() => {
      if (!cancelled && !fontsReady) setFontsReady(true);
    });
    if (element && box) {
      const availWidth = Number(box.getAttribute("data-avail-w") ?? 0);
      const availHeight = Number(box.getAttribute("data-avail-h") ?? 0);
      let size = maxFontPx;
      element.style.fontSize = `${size}px`;
      let rect = element.getBoundingClientRect();
      while (
        size > STACK_MIN_FONT_PX &&
        (rect.height > availHeight + 0.5 || rect.width > availWidth + 0.5)
      ) {
        size = Math.max(STACK_MIN_FONT_PX, Math.floor(size * 0.94));
        element.style.fontSize = `${size}px`;
        rect = element.getBoundingClientRect();
      }
      // A silent shrink is a quiet defect: a 65 px declared size drawn at 24 px
      // reads as broken type with nothing said. Refuse below the floor instead,
      // the same way the diagram resolver refuses below 0.6.
      // Body scale is the floor: a creative graphic may not be drawn smaller
      // than 48 px, whatever its declared box says. If the line only fits below
      // that, the direction is wrong and the plan has to refuse.
      const floor = Math.max(STACK_MIN_FONT_PX, STACK_MIN_BODY_FONT_PX);
      if (size < floor) {
        throw new Error(
          `text stack cannot honour its declared box: the line only fits at ${size} px, ` +
            `${floor} px is the floor for a ${maxFontPx} px declared size; widen the box or shorten the text`,
        );
      }
      setFitFontPx(size);
      setMeasuredBlock({ identity: measurementIdentity, width: rect.width, height: rect.height, fontPx: size });
    }
    continueRender(measureHandle);
    return () => {
      cancelled = true;
    };
  }, [measureHandle, maxFontPx, measurementIdentity, fontsReady]);
  const stackLayout = resolveTextStackLayout({
    width: graphic.width ?? 300,
    height: graphic.height ?? 300,
    depthPx: depth,
    layerCount: layers,
    perspectivePermille: perspective,
    rotationXDeg: rx,
    rotationYDeg: ry,
    textLength: (graphic.display_text ?? "").replace(/\s+/g, " ").trim().length,
    maxFontSizePx: fitFontPx,
    measuredBlock: currentMeasurement,
  });
  // The declared rectangle is not the transformed bound: the occupied extent
  // the resolver reports must still sit inside the frame, or the text is
  // clipped by the canvas edge.
  const canvas = useVideoConfig();
  const originX = graphic.x ?? 0;
  const originY = graphic.y ?? 0;
  if (
    originX + stackLayout.occupiedLeft < 0 ||
    originY + stackLayout.occupiedTop < 0 ||
    originX + stackLayout.occupiedRight > canvas.width ||
    originY + stackLayout.occupiedBottom > canvas.height
  ) {
    throw new Error(
      `text stack cannot fit: occupied extent ${originX + stackLayout.occupiedLeft},` +
        `${originY + stackLayout.occupiedTop} to ${originX + stackLayout.occupiedRight},` +
        `${originY + stackLayout.occupiedBottom} leaves the ${canvas.width}x${canvas.height} frame`,
    );
  }
  const textStyle: CSSProperties = {
    ...baseBox(graphic), display: "flex", alignItems: "center", justifyContent: "center",
    fontFamily: fontFamily ?? "'DejaVu Sans', sans-serif", fontSize: stackLayout.fontSizePx,
    fontWeight: 900, lineHeight: 1.05, textAlign: isRtl ? "right" : "left", direction: isRtl ? "rtl" : "ltr",
    unicodeBidi: "plaintext", perspective: `${perspective}px`, opacity: p * exit, overflow: "visible",
  };
  const value = (graphic.display_text ?? "").replace(/\s+/g, " ").trim();
  return <div style={textStyle} aria-hidden="true">
    <div
      ref={measureRef}
      aria-hidden="true"
      data-text-stack-measure=""
      style={{
        position: "absolute",
        visibility: "hidden",
        pointerEvents: "none",
        width: stackLayout.contentWidth,
        fontFamily: textStyle.fontFamily,
        fontSize: maxFontPx,
        fontWeight: 900,
        lineHeight: 1.05,
        textAlign: isRtl ? "right" : "left",
        direction: isRtl ? "rtl" : "ltr",
        unicodeBidi: "plaintext",
        whiteSpace: "pre-wrap",
      }}
    >{value}</div>
    <div ref={boxRef} data-text-stack-box="" data-measure-identity={currentMeasurement?.identity ?? ""} data-measure-font-px={currentMeasurement?.fontPx ?? ""} data-font-ready={fontsReady ? "true" : "false"} data-avail-w={stackLayout.contentWidth} data-avail-h={stackLayout.contentHeight} style={{ position: "absolute", left: stackLayout.contentLeft, top: stackLayout.contentTop, width: stackLayout.contentWidth, height: stackLayout.contentHeight, display: "flex", alignItems: "center", justifyContent: isRtl ? "flex-end" : "flex-start", transform: `translateY(${(1 - p) * 28}px) rotateX(${(1 - p) * -rx}deg) rotateY(${(1 - p) * -ry}deg)`, transformStyle: "preserve-3d", textShadow: "0 8px 18px rgba(0,0,0,.45)" }}>
      {Array.from({ length: layers }, (_, index) => {
        const layer = layers - index;
        return <span key={`depth-${index}`} style={{ position: index === 0 ? "relative" : "absolute", inset: index === 0 ? undefined : 0, display: "block", color: index === 0 ? (graphic.parameters?.accent_color ?? accent) : `rgba(0,0,0,${0.22 + index * 0.04})`, transform: `translate3d(${-layer * depth}px, ${layer * depth}px, ${-layer * depth}px)`, whiteSpace: "pre-wrap" }}>{value}</span>;
      })}
    </div>
  </div>;
}

function StickyGrid({ graphic, assetName, assetNames, accent }: Props) {
  const stagedAsset = assetName ? safeAssetName(assetName) : undefined;
  const frame = useCurrentFrame();
  const start = frameAtOrAfter(graphic.interval?.output_start_us);
  const end = Math.max(start + 1, frameAtOrAfter(graphic.interval?.output_end_us));
  const p = progressAt(frame, start, graphic.parameters?.duration_frames ?? 24);
  const exit = clamp((end - frame) / (graphic.parameters?.exit_frames ?? 6));
  const count = Math.max(1, Math.min(4, graphic.parameters?.grid_count ?? 3));
  const gap = graphic.parameters?.grid_gap_px ?? 24;
  const axis = graphic.parameters?.grid_axis ?? "x";
  const width = graphic.width ?? 420;
  const height = graphic.height ?? 300;
  // One resolver owns card geometry for validation and rendering. It throws
  // rather than clamping a card past the declared box.
  const layout = resolveStickyGridLayout({ axis, count, gapPx: gap, width, height });
  return <div style={{ ...baseBox(graphic), overflow: "visible", opacity: exit }} aria-hidden="true">
    {layout.cards.map((card) => {
      const assetCard = graphic.asset_cards?.[card.index];
      const cardName = assetCard ? assetNames?.[assetCard.asset_id] : undefined;
      // Each card may carry its own event-local window. A card outside its
      // window is absent, not merely faded: the schema advertises the window,
      // so the renderer honours it.
      const localFrame = frame - start;
      const windowStart = assetCard?.local_start_frame ?? 0;
      const windowEnd = assetCard?.local_end_frame_exclusive ?? null;
      const inWindow = localFrame >= windowStart && (windowEnd === null || localFrame < windowEnd);
      // Card-local playback: the asset's sequence starts where the card appears, so a card
      // that enters late starts its media late instead of inheriting the graphic's clock.
      const cardWindow = cardPlaybackWindow({
        graphicStartFrame: start,
        graphicEndFrame: end,
        localStartFrame: windowStart,
        localEndFrameExclusive: windowEnd,
      });
      if (assetCard !== undefined && cardName === undefined) {
        // An explicitly bound card asset that did not resolve is an error. Falling back to
        // the primary asset would show a different picture than the plan authorized.
        throw new Error(`sticky grid card ${assetCard.card_id} asset ${assetCard.asset_id} was not resolved`);
      }
      const progress = inWindow ? clamp(p * 1.2 - card.index * 0.12) : 0;
      const travel = (1 - progress) * layout.entryTravelPx;
      return <div key={`grid-${card.index}`} data-creative-card={card.index} style={{ position: "absolute", left: card.left, top: card.top, width: card.width, height: card.height, opacity: progress, transform: axis === "x" ? `translateX(${travel}px) scale(${0.94 + progress * 0.06})` : `translateY(${travel}px) scale(${0.94 + progress * 0.06})`, border: `2px solid ${accent}aa`, borderRadius: 18, overflow: "hidden", boxShadow: "0 14px 30px rgba(0,0,0,.3)" }}>
        <GraphicAsset name={cardName ?? stagedAsset ?? ""} fit={assetCard?.fit ?? graphic.parameters?.asset_fit ?? "cover"} sourceInUs={assetCard?.source_in_us ?? graphic.asset_source_in_us} durationUs={assetCard?.duration_us ?? graphic.asset_duration_us} mediaType={assetCard?.media_type ?? graphic.asset_media_type ?? "image"} eventStartFrame={cardWindow.startFrame} eventDurationFrames={cardWindow.durationFrames} loop={assetCard?.loop ?? graphic.asset_loop} />
      </div>;
    })}
  </div>;
}

function KineticTypography({ graphic, fontFamily, accent = "#f6c875" }: Props) {
  const frame = useCurrentFrame();
  const start = frameAtOrAfter(graphic.interval?.output_start_us);
  const end = Math.max(start + 1, frameAtOrAfter(graphic.interval?.output_end_us));
  const exit = clamp((end - frame) / (graphic.parameters?.exit_frames ?? 6));
  const duration = graphic.parameters?.duration_frames ?? 18;
  const stagger = graphic.parameters?.stagger_frames ?? 3;
  const travel = graphic.parameters?.translate_px ?? 72;
  const variant = graphic.parameters?.variant ?? "velocity";
  const direction = graphic.parameters?.entry_direction ?? "up";
  const effectiveAccent = graphic.parameters?.accent_color ?? accent;
  const language = graphic.language ?? "en-US";
  const tokens = (graphic.display_text ?? "").replace(/\s+/g, " ").trim().split(/(\s+)/g).filter(Boolean);
  const isRtl = language.toLowerCase().startsWith("ar");
  const style: CSSProperties = {
    ...baseBox(graphic), display: "flex", flexWrap: "wrap", alignContent: "center", color: "#fff",
    fontFamily: fontFamily ?? "'DejaVu Sans', sans-serif", fontSize: Math.min(112, Math.max(36, Math.round((graphic.height ?? 300) * 0.25))),
    fontWeight: 800, lineHeight: 1.08, direction: isRtl ? "rtl" : "ltr", unicodeBidi: "plaintext", textAlign: isRtl ? "right" : "left",
    textShadow: "0 4px 14px rgba(0,0,0,.62)",
  };
  let wordIndex = 0;
  return <div style={style} aria-hidden="true">
    {tokens.map((token, index) => {
      if (/^\s+$/.test(token)) return <span key={`space-${index}`}>{token}</span>;
      const currentWord = wordIndex++;
      const p = progressAt(frame, start + currentWord * stagger, duration);
      const offset = (1 - p) * travel;
      const translate = direction === "down" ? `translateY(${-offset}px)` : direction === "left" ? `translateX(${offset}px)` : direction === "right" ? `translateX(${-offset}px)` : direction === "scale" ? `scale(${0.72 + p * 0.28})` : `translateY(${offset}px)`;
      const revealClip = isRtl ? `inset(0 0 0 ${100 - p * 100}%)` : `inset(0 ${100 - p * 100}% 0 0)`;
      const tokenStyle: CSSProperties = variant === "stretching"
        ? { display: "inline-block", opacity: p * exit, color: p > 0.8 ? effectiveAccent : "#fff", transform: `scaleY(${0.55 + p * 0.45}) scaleX(${1.12 - p * 0.12})`, transformOrigin: "center bottom" }
        : variant === "reveal"
          ? { display: "inline-block", opacity: (p > 0 ? 1 : 0) * exit, color: p > 0.8 ? effectiveAccent : "#fff", clipPath: revealClip }
          : { display: "inline-block", opacity: p * exit, color: p > 0.8 ? effectiveAccent : "#fff", transform: translate, filter: `blur(${(1 - p) * 8}px)` };
      return <span key={`word-${index}`} style={tokenStyle}>{token}</span>;
    })}
  </div>;
}

function ImageExpansionReveal({ graphic, assetName, accent }: Props) {
  const frame = useCurrentFrame();
  const start = frameAtOrAfter(graphic.interval?.output_start_us);
  const end = Math.max(start + 1, frameAtOrAfter(graphic.interval?.output_end_us));
  const p = progressAt(frame, start, graphic.parameters?.duration_frames ?? 24);
  const exit = clamp((end - frame) / (graphic.parameters?.exit_frames ?? 6));
  const eased = 1 - Math.pow(1 - p, 3);
  const params = graphic.parameters;
  const x = interpolate(eased, [0, 1], [params?.thumbnail_x ?? 72, graphic.x ?? 72]);
  const y = interpolate(eased, [0, 1], [params?.thumbnail_y ?? 760, graphic.y ?? 760]);
  const width = interpolate(eased, [0, 1], [params?.thumbnail_width ?? 300, graphic.width ?? 420]);
  const height = interpolate(eased, [0, 1], [params?.thumbnail_height ?? 220, graphic.height ?? 300]);
  return <div style={{ ...baseBox(graphic), left: x, top: y, width, height, opacity: p * exit, overflow: "hidden", borderRadius: `${Math.round((1 - eased) * 24)}px`, border: `2px solid ${accent}aa`, boxShadow: "0 16px 34px rgba(0,0,0,.35)" }} aria-hidden="true">
    <GraphicAsset
      name={safeAssetName(assetName)}
      fit={params?.asset_fit ?? "cover"}
      sourceInUs={graphic.asset_source_in_us}
      durationUs={graphic.asset_duration_us}
      mediaType={graphic.asset_media_type ?? "image"}
      eventStartFrame={start}
      eventDurationFrames={end - start}
      loop={graphic.asset_loop}
    />
  </div>;
}

function GeometricMaskReveal({ graphic, assetName, accent }: Props) {
  const frame = useCurrentFrame();
  const start = frameAtOrAfter(graphic.interval?.output_start_us);
  const end = Math.max(start + 1, frameAtOrAfter(graphic.interval?.output_end_us));
  const p = progressAt(frame, start, graphic.parameters?.duration_frames ?? 20);
  const exit = clamp((end - frame) / (graphic.parameters?.exit_frames ?? 6));
  const params = graphic.parameters;
  const x = `${((params?.mask_origin_x_permille ?? 500) / 10).toFixed(2)}%`;
  const y = `${((params?.mask_origin_y_permille ?? 500) / 10).toFixed(2)}%`;
  const shape = params?.mask_shape ?? "circle";
  const clipPath = shape === "ellipse"
    ? `ellipse(${Math.max(1, p * 200)}% ${Math.max(1, p * 200)}% at ${x} ${y})`
    : shape === "rounded_rect"
      ? (() => {
          const originX = params?.mask_origin_x_permille ?? 500;
          const originY = params?.mask_origin_y_permille ?? 500;
          const originXPercent = originX / 10;
          const originYPercent = originY / 10;
          const horizontalReach = Math.max(originXPercent, 100 - originXPercent);
          const verticalReach = Math.max(originYPercent, 100 - originYPercent);
          const left = Math.max(0, originXPercent - p * horizontalReach);
          const right = Math.max(0, 100 - originXPercent - p * horizontalReach);
          const top = Math.max(0, originYPercent - p * verticalReach);
          const bottom = Math.max(0, 100 - originYPercent - p * verticalReach);
          return `inset(${top}% ${right}% ${bottom}% ${left}% round ${Math.round((1 - p) * 36)}px)`;
        })()
      : `circle(${Math.max(1, p * 200)}% at ${x} ${y})`;
  return <div style={{ ...baseBox(graphic), overflow: "hidden", clipPath, opacity: (p > 0 ? 1 : 0) * exit, border: `2px solid ${accent}66` }} aria-hidden="true">
    <GraphicAsset
      name={safeAssetName(assetName)}
      fit={params?.asset_fit ?? "cover"}
      sourceInUs={graphic.asset_source_in_us}
      durationUs={graphic.asset_duration_us}
      mediaType={graphic.asset_media_type ?? "image"}
      eventStartFrame={start}
      eventDurationFrames={end - start}
      loop={graphic.asset_loop}
    />
  </div>;
}
