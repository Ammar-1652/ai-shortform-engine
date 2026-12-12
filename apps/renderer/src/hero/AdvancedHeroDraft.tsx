import { AbsoluteFill, Audio, Img, interpolate, Sequence, staticFile, useCurrentFrame, Video } from "remotion";
import { useLayoutEffect } from "react";
import type { CSSProperties } from "react";

import { CaptionPlate } from "../captions/CaptionPlate.js";
import { captionFontFamily, useCaptionFonts } from "../captions/fonts.js";
import { placedVideo, windowAt, type CropWindow } from "./crop.js";
import { linearVolume } from "./gain.js";
import { MotionGraphicCard, type MotionGraphic } from "./MotionGraphic.js";
import { CreativeMotionGraphic } from "./CreativeMotion.js";
import { ConcatTransitionOverlay, type ConcatTransitionStyle } from "./ConcatMotion.js";
import { cueWindow, frameAtOrAfter } from "./program-frames.js";
import { requireEmojiGlyph, resolveEmojiGlyph } from "./emoji-glyphs.js";
import { renderEmojiGlyph } from "./emoji-glyph-element.js";
import { containRect } from "./portrait-transform.js";
import { motionRecipeRoute, validateMotionRecipes } from "./motionRecipeRegistry.js";
import {
  CAPTION_GAP_PX,
  CaptionCollisionError,
  verticalClearance,
  type FrameBox,
} from "./creative-layout.js";

type Interval = { output_start_us?: number; output_end_us?: number };

type TypeEvent = {
  event_id?: string;
  text?: string;
  interval?: Interval;
  component_id?: string;
  purpose?: string;
  language?: string;
  x?: number;
  y?: number;
  font_size?: number;
  color?: string;
  emoji?:
    | "📖"
    | "💡"
    | "🎯"
    | "✨"
    | "⚡"
    | "🧠"
    | "✅"
    | "🔎"
    | "🕌"
    | "😂"
    | "😮"
    | "😢"
    | "🤩"
    | "👏"
    | "❤️"
    | "🔥"
    | "😄";
  words?: readonly {
    word_id?: string;
    text?: string;
    output_start_us?: number;
    output_end_us?: number;
    output_start_frame?: number;
    output_end_frame_exclusive?: number;
      verification_status?: "unverified" | "correct" | "incorrect";
  }[];
};

type DiagramEvent = {
  event_id?: string;
  component_id?: string;
  interval?: Interval;
  kind?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: {
    kind?: string;
    left_label?: string;
    right_label?: string;
    left_value?: number;
    right_value?: number;
    left_display?: string;
    right_display?: string;
  };
};

type BrollEvent = {
  asset_id?: string;
  interval?: Interval;
  broll_source_in_us?: number;
  source_evidence_ids?: string[];
  relevance_note?: string;
};

type SfxEvent = {
  event_id?: string;
  asset_id?: string;
  interval?: Interval;
  gain_db?: number;
  fade_in_us?: number;
  fade_out_us?: number;
  sfx_source_in_us?: number;
  role?: string;
  source_evidence_ids?: string[];
  purpose?: string;
  relevance_note?: string;
};

type EmphasisEvent = { text?: string; output_start_us?: number; output_end_us?: number };

type TransitionEvent = {
  event_id?: string;
  interval?: Interval;
  style?: ConcatTransitionStyle;
  direction_purpose?: string;
  sfx_placement_id?: string;
};

export type CameraMotionEvent = {
  event_id?: string;
  interval?: Interval;
  intent?: "orient" | "follow" | "reveal" | "emphasize" | "transition" | "settle";
  path?: "hold" | "push_in" | "pull_out" | "pan_x" | "pan_y" | "drift" | "parallax" | "match_cut";
  target_x_permille?: number;
  target_y_permille?: number;
  scale_start_permille?: number;
  scale_end_permille?: number;
  travel_px?: number;
  intensity?: "quiet" | "gentle" | "active" | "peak";
  easing?: "linear" | "ease_out_cubic" | "ease_in_out_cubic";
};

type SourceNativeText = {
  region_id?: string;
  interval?: Interval;
  text?: string;
  visual_scene_ids?: string[];
  note?: string;
};

type MotionStyle = {
  style_id?: string;
  easing?: string;
  enter_frames?: number;
  exit_frames?: number;
  max_travel_px?: number;
  max_scale_permille?: number;
  caption_mode?: "phrase_active_word" | "phrase_whole_run";
  contrast?: string;
  font_identity?: string;
  font_sha256?: string[];
  safe_left?: number;
  safe_right?: number;
  safe_top?: number;
  safe_bottom?: number;
  max_simultaneous_emphasis?: number;
  caption_max_lines?: 1;
  caption_max_words?: number;
  caption_max_chars?: number;
  caption_y?: number;
  accent?: string;
};

type CampaignOverlaySpec = {
  campaign_id: "tarteel";
  cta_asset_id: string;
  cta_asset_sha256: string;
  cta_asset_name: string;
  cta_background_removal: "chroma_key_v1";
  cta_render_mode: "alpha_video_v1" | "alpha_png_sequence_v1";
  cta_frame_prefix?: string;
  cta_frame_count?: number;
  cta_frame_rate: 30;
  cta_position: "foreground_attention_v1" | "top_left_brand_rail_v1";
  overlay_coordinate_space: "foreground_v1" | "canvas_v1";
  cta_clearance: "faces_and_captions_clear_v1";
  cta_left_permille: number;
  cta_top_permille: number;
  cta_width_permille: number;
  cta_start_us: number;
  cta_end_us: number;
  watermark_asset_id: string;
  watermark_asset_sha256: string;
  watermark_asset_name: string;
  watermark_mode: "alpha_v1";
  watermark_position: "foreground_top_right_v1" | "top_right";
  watermark_visibility: "overlay_required_v1" | "source_visible_v1";
  watermark_width_permille: number;
  sizing_method: "source_frame_scan_v1" | "legacy_fixed_v1";
  sizing_measurement_sha256: string;
  first_post_caption_line: "اشترك في قناة ترتيل على اليوتيوب: @tarteelarabic";
};

export type AdvancedHeroInput = {
  renderer_recipe_version?: "advanced-hero-renderer-v1" | "advanced-hero-renderer-clean-v1" | "advanced-hero-renderer-directed-v2" | "advanced-hero-renderer-directed-v3" | "advanced-hero-renderer-directed-v4";
  duration_in_frames: number;
  style_id?:
    | "legacy-v1"
    | "editorial-clean-v1"
    | "quran-editorial-v1"
    | "quran-readable-v2"
    | "concat-editorial-v1"
    | "kinetic-caption-v1"
    | "documentary-broll-v1"
    | "data-explainer-v1"
    | "paper-explainer-v1"
    | "premium-minimal-v1";
  style_fingerprint?: string;
  direction_id?: string;
  direction_sha256?: string;
  preset_id?: string;
  treatment_fingerprint?: string;
  treatment_evidence_sha256?: string;
  pilot_sha256?: string;
  knowledge_context_id?: string;
  knowledge_release_id?: string;
  knowledge_context_sha256?: string;
  knowledge_decision_trace_id?: string;
  knowledge_decision_trace_sha256?: string;
  quran_review_id?: string;
  quran_review_sha256?: string;
  profile_fingerprint?: string;
  alignment_sha256?: string;
  hero_plan_sha256?: string;
  hero_review_status?: "approved" | "pending";
  advanced_plan_sha256?: string;
  safe_region_id?: "portrait-safe-v1" | "platform-resilient-portrait-v1" | string;
  frame_style_id?:
    | "none-v1"
    | "tarteel-card-olive-gold-v1"
    | "tarteel-card-sage-gold-v1"
    | "tarteel-card-charcoal-gold-v1"
    | "auto-source-palette-v1"
    | string;
  frame_backdrop_id?: "blurred-source-v1" | "palette-solid-v1";
  frame_layout_id?: "standard-card-v1" | "platform-bleed-v1";
  frame_palette?: {
    analyzer_version: "source-frame-palette-v1";
    source_sha256: string;
    family: "olive" | "sage" | "charcoal";
    dominant_hex: string;
    primary_hex: string;
    accent_hex: string;
    backdrop_hex: string;
    backdrop_alt_hex: string;
    sample_times_us: number[];
  };
  // Review-only composition probes. These are not accepted as production
  // plan fields until an operator selects a placement and it is persisted.
  review_watermark_slot?: "upper_context_v1" | "lower_caption_v1";
  review_foreground_scale_permille?: number;
  time_map_sha256?: string;
  source_sha256?: string;
  motion_style?: MotionStyle;
  motion_recipe_ids?: string[];
  motion_catalog_sha256?: string;
  reframing_strategy?: string;
  base_video_name?: string;
  speech_name?: string;
  campaign_overlay?: CampaignOverlaySpec;
  overlay_exclusion_sha256?: string;
  editorial_arc_review_sha256?: string;
  speech_review_sha256?: string;
  arabic_corrections_sha256?: string;
  caption_alignment_sha256?: string;
  captions?: TypeEvent[];
  typography?: TypeEvent[];
  diagrams?: DiagramEvent[];
  motion_graphics?: MotionGraphic[];
  camera_motion?: CameraMotionEvent[];
  source_native_text?: SourceNativeText[];
  broll?: BrollEvent[];
  sfx?: SfxEvent[];
  emphasis?: EmphasisEvent[];
  transitions?: TransitionEvent[];
  asset_names?: Record<string, string>;
  windows?: CropWindow[];
  language?: string;
  source_gain_db?: number;
  narration_gain_db?: number;
  audio_loudness_lufs?: number;
  audio_true_peak_dbfs?: number;
  audio_lra_lu?: number;
  audio_mix_version?: string;
  treatment_audio_mix?: {
    treatment_fingerprint?: string;
    policy_fingerprint?: string;
    cue_event_ids?: string[];
    applied_gain_db?: number[];
    duck_db?: number[];
    source_in_us?: number[];
    fade_in_us?: number[];
    fade_out_us?: number[];
    speech_overlap_windows?: (Interval | null)[];
    silence_windows?: Interval[];
    speech_overlap_windows_v2?: Interval[][];
    silence_windows_v2?: Interval[][];
    intelligibility_status?: "unverified" | "pass" | "fail";
    status?: "planned" | "measured";
  };
  debug_overlays?: boolean;
};

const FPS = 30;
const NEUTRAL_DARK = "#111111";

function active(frame: number, interval: Interval | undefined): boolean {
  const start = frameAtOrAfter(interval?.output_start_us);
  // A positive cue shorter than one output frame still owns the frame that
  // contains its start. This preserves the half-open interval while avoiding
  // an invisible one-word caption after integer frame conversion.
  const end = Math.max(start + 1, frameAtOrAfter(interval?.output_end_us));
  return frame >= start && frame < end;
}

function normalizedCaptionTokens(value: string): string[] {
  return value
    .toLocaleLowerCase()
    .replace(/you're/g, "you are")
    .replace(/\u2019re/g, " you are")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function nativeCaptionDuplicate(caption: TypeEvent, native: SourceNativeText): boolean {
  const captionStart = caption.interval?.output_start_us ?? 0;
  const captionEnd = caption.interval?.output_end_us ?? captionStart;
  const nativeStart = native.interval?.output_start_us ?? 0;
  const nativeEnd = native.interval?.output_end_us ?? nativeStart;
  if (captionEnd <= nativeStart || nativeEnd <= captionStart) return false;
  const captionTokens = normalizedCaptionTokens(caption.text ?? "");
  const nativeTokens = new Set(normalizedCaptionTokens(native.text ?? ""));
  return captionTokens.length >= 4 && captionTokens.every((token) => nativeTokens.has(token));
}

function span(interval: Interval | undefined): { from: number; duration: number } {
  return cueWindow(interval?.output_start_us, interval?.output_end_us);
}

function eased(value: number, easing: string | undefined): number {
  const clamped = Math.max(0, Math.min(1, value));
  if (easing === "ease_in_out_cubic") {
    return clamped < 0.5 ? 4 * clamped * clamped * clamped : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
  }
  if (easing === "ease_out_cubic") {
    return 1 - Math.pow(1 - clamped, 3);
  }
  return clamped;
}

function motionFor(frame: number, interval: Interval | undefined, style: MotionStyle | undefined): CSSProperties {
  if (!style || style.style_id === "legacy-v1") {
    return {};
  }
  const start = frameAtOrAfter(interval?.output_start_us);
  const end = Math.max(start + 1, frameAtOrAfter(interval?.output_end_us));
  const duration = end - start;
  const enter = Math.min(Math.max(0, style.enter_frames ?? 0), Math.floor(duration / 3));
  const exit = Math.min(Math.max(0, style.exit_frames ?? 0), Math.floor(duration / 3));
  const enterProgress = enter === 0 ? 1 : eased((frame - start) / enter, style.easing);
  const exitProgress = exit === 0 ? 1 : eased((end - frame) / exit, style.easing);
  // Captions must be readable on their first/last owned frame. Motion never
  // turns a short forced cue into an invisible fade.
  const opacity = 0.85 + 0.15 * Math.min(1, enterProgress, exitProgress);
  const travel = Math.max(0, style.max_travel_px ?? 0);
  const entranceOffset = (1 - enterProgress) * travel;
  const exitOffset = (1 - exitProgress) * -travel * 0.5;
  const scaleMax = Math.max(1000, style.max_scale_permille ?? 1000) / 1000;
  const scale = 1 + (scaleMax - 1) * enterProgress * (1 - exitProgress);
  return {
    opacity,
    transform: `translate3d(0, ${entranceOffset + exitOffset}px, 0) scale(${scale})`,
    transformOrigin: "center center",
  };
}

export function cameraFor(frame: number, events: readonly CameraMotionEvent[]): CSSProperties {
  const event = events.find((item) => active(frame, item.interval));
  if (!event || event.path === "hold") {
    return {};
  }
  const start = frameAtOrAfter(event.interval?.output_start_us);
  const end = Math.max(start + 1, frameAtOrAfter(event.interval?.output_end_us));
  // Frame n owns [start(n), start(n+1)); the last owned frame reaches the
  // declared endpoint while the endpoint frame itself remains outside the
  // cue. This keeps short cues visible without a one-frame snap.
  const progress = eased((frame - start) / Math.max(1, end - start - 1), event.easing);
  const scaleStart = Math.max(1000, event.scale_start_permille ?? 1000) / 1000;
  const scaleEnd = Math.max(1000, event.scale_end_permille ?? 1000) / 1000;
  const scale = scaleStart + (scaleEnd - scaleStart) * progress;
  const travel = Math.max(0, Math.min(194, event.travel_px ?? 0));
  const targetX = Math.max(0, Math.min(1000, event.target_x_permille ?? 500));
  const targetY = Math.max(0, Math.min(1000, event.target_y_permille ?? 500));
  const directionX = (targetX - 500) / 500;
  const directionY = (targetY - 500) / 500;
  const x = event.path === "pan_x" || event.path === "match_cut"
    ? directionX * travel * progress
    : event.path === "drift" || event.path === "parallax"
      ? directionX * travel * progress
      : ((500 - targetX) / 500) * travel * progress;
  const y = event.path === "pan_y"
    ? directionY * travel * progress
    : event.path === "drift" || event.path === "parallax"
      ? directionY * travel * progress
      : ((500 - targetY) / 500) * travel * progress;
  return {
    transform: `translate3d(${x}px, ${y}px, 0) scale(${scale})`,
    transformOrigin: "center center",
  };
}

function validateCameraEvents(events: readonly CameraMotionEvent[]): void {
  const ordered = [...events].sort(
    (left, right) => (left.interval?.output_start_us ?? 0) - (right.interval?.output_start_us ?? 0),
  );
  const envelope: Record<string, [number, number]> = {
    quiet: [64, 1060],
    gentle: [96, 1080],
    active: [144, 1110],
    peak: [194, 1140],
  };
  for (let index = 0; index < ordered.length; index += 1) {
    const event = ordered[index];
    if (!event) continue;
    const start = event.interval?.output_start_us;
    const end = event.interval?.output_end_us;
    if (start === undefined || end === undefined || !Number.isInteger(start) || !Number.isInteger(end) || end <= start) {
      throw new Error("camera motion interval must be a positive integer microsecond range");
    }
    const previous = ordered[index - 1];
    if (previous && (previous.interval?.output_end_us ?? 0) > start) {
      throw new Error("camera motion intervals overlap");
    }
    const max: [number, number] = envelope[event.intensity ?? "gentle"] ?? [96, 1080];
    const targetX = event.target_x_permille ?? 500;
    const targetY = event.target_y_permille ?? 500;
    const scaleStart = event.scale_start_permille ?? 1000;
    const scaleEnd = event.scale_end_permille ?? 1000;
    const travel = event.travel_px ?? 0;
    if (!Number.isInteger(scaleStart) || !Number.isInteger(scaleEnd) || scaleStart < 1000 || scaleEnd < 1000 || scaleStart > 1140 || scaleEnd > 1140) {
      throw new Error("camera motion scale is outside the production envelope");
    }
    if (!Number.isInteger(travel) || travel < 0 || travel > max[0] || Math.max(scaleStart, scaleEnd) > max[1]) {
      throw new Error("camera motion intensity exceeds its production envelope");
    }
    if (!Number.isInteger(targetX) || !Number.isInteger(targetY) || targetX < 0 || targetX > 1000 || targetY < 0 || targetY > 1000) {
      throw new Error("camera motion target is outside the source coordinate range");
    }
    if (event.path === "hold" && (scaleStart !== 1000 || scaleEnd !== 1000 || travel !== 0)) {
      throw new Error("hold camera motion cannot move");
    }
    if (event.path === "push_in" && scaleEnd < scaleStart) throw new Error("push_in cannot zoom out");
    if (event.path === "pull_out" && scaleEnd > scaleStart) throw new Error("pull_out cannot zoom in");
    if (["pan_x", "pan_y", "drift", "match_cut"].includes(event.path ?? "") && scaleStart !== scaleEnd) {
      throw new Error("directional camera motion cannot change scale");
    }
    if (event.path !== "hold" && travel === 0 && scaleStart === scaleEnd) {
      throw new Error("camera motion has no bounded movement");
    }
  }
}

/**
 * Advanced portrait draft. Contain keeps the whole source picture.
 * Text nodes are React children. A face box is not a speaker. Music is not a layer.
 */
export function AdvancedHeroDraft(input: AdvancedHeroInput) {
  const frame = useCurrentFrame();
  const modernLayout = input.renderer_recipe_version === "advanced-hero-renderer-directed-v4";
  const motionStyle = input.motion_style;
  const platformResilientPortrait = input.safe_region_id === "platform-resilient-portrait-v1";
  const frameStyleId = input.frame_style_id ?? "none-v1";
  const frameBackdropId = input.frame_backdrop_id ?? "blurred-source-v1";
  const frameLayoutId = input.frame_layout_id ?? "standard-card-v1";
  const reviewWatermarkSlot = input.review_watermark_slot;
  const reviewForegroundScale = input.review_foreground_scale_permille ?? 1000;
  const frameTheme = frameStyleId === "auto-source-palette-v1" && input.frame_palette
    ? {
        border: `22px solid ${input.frame_palette.primary_hex}`,
        borderRadius: 42,
        boxShadow: `0 0 0 4px ${input.frame_palette.accent_hex}, 0 12px 34px rgba(0,0,0,.32)`,
      }
    : frameStyleId === "tarteel-card-olive-gold-v1"
      ? { border: "24px solid #d2aa45", borderRadius: 38, boxShadow: "0 0 0 4px rgba(31,55,39,.92), 0 10px 32px rgba(0,0,0,.32)" }
    : frameStyleId === "tarteel-card-sage-gold-v1"
      ? { border: "22px solid #a7ad72", borderRadius: 46, boxShadow: "0 0 0 4px rgba(210,170,69,.88), 0 10px 32px rgba(0,0,0,.28)" }
      : frameStyleId === "tarteel-card-charcoal-gold-v1"
        ? { border: "26px solid #171d1b", borderRadius: 32, boxShadow: "0 0 0 5px #d2aa45, 0 12px 36px rgba(0,0,0,.4)" }
        : null;
  if (frameStyleId !== "none-v1" && frameTheme === null) {
    throw new Error(`unsupported frame style ${frameStyleId}`);
  }
  if (frameStyleId === "auto-source-palette-v1" && !input.frame_palette) {
    throw new Error("auto-source-palette-v1 requires a source-bound frame palette");
  }
  if (frameLayoutId !== "standard-card-v1" && frameLayoutId !== "platform-bleed-v1") {
    throw new Error(`unsupported frame layout ${frameLayoutId}`);
  }
  if (frameStyleId === "auto-source-palette-v1" && frameLayoutId !== "platform-bleed-v1") {
    throw new Error("auto-source-palette-v1 requires the platform-bleed frame layout");
  }
  if (frameStyleId !== "none-v1" && frameBackdropId !== "palette-solid-v1" && frameStyleId === "auto-source-palette-v1") {
    throw new Error("auto-source-palette-v1 requires a palette backdrop");
  }
  if (!Number.isInteger(reviewForegroundScale) || reviewForegroundScale < 1000 || reviewForegroundScale > 1750) {
    throw new Error("review_foreground_scale_permille must be an integer from 1000 to 1750");
  }
  // Conservative shared margins for TikTok/Instagram viewer chrome. The
  // platform preview mask remains the device-specific evidence; this layout
  // simply keeps important text away from the outer pixels.
  const layoutMotionStyle = motionStyle && platformResilientPortrait
    ? {
        ...motionStyle,
        safe_left: Math.max(motionStyle.safe_left ?? 64, 96),
        safe_right: Math.max(motionStyle.safe_right ?? 64, 160),
        safe_top: Math.max(motionStyle.safe_top ?? 120, 270),
        safe_bottom: Math.max(motionStyle.safe_bottom ?? 120, 360),
      }
    : motionStyle;
  const fontsReady = useCaptionFonts(modernLayout, layoutMotionStyle?.font_identity);
  const strategy = input.reframing_strategy ?? "contain";
  const style = input.style_id ?? "legacy-v1";
  const productionStyles = new Set([
    "editorial-clean-v1",
    "quran-editorial-v1",
    "quran-readable-v2",
    "concat-editorial-v1",
    "kinetic-caption-v1",
    "documentary-broll-v1",
    "data-explainer-v1",
    "paper-explainer-v1",
    "premium-minimal-v1",
  ]);
  if (style !== "legacy-v1" && !productionStyles.has(style)) {
    throw new Error(`unsupported motion style ${String(style)}`);
  }
  if (style !== "legacy-v1" && !/^[0-9a-f]{64}$/.test(input.style_fingerprint ?? "")) {
    throw new Error(`${style} requires a style fingerprint`);
  }
  if (style !== "legacy-v1") {
    for (const [key, value] of Object.entries({
      profile_fingerprint: input.profile_fingerprint,
      alignment_sha256: input.alignment_sha256,
      hero_plan_sha256: input.hero_plan_sha256,
      advanced_plan_sha256: input.advanced_plan_sha256,
      time_map_sha256: input.time_map_sha256,
      source_sha256: input.source_sha256,
    })) {
      if (!/^[0-9a-f]{64}$/.test(value ?? "")) {
        throw new Error(`production advanced render requires ${key}`);
      }
    }
    if (!input.direction_id || !/^[0-9a-f]{64}$/.test(input.direction_sha256 ?? "")) {
      throw new Error("production advanced render requires a persisted direction binding");
    }
    const motionStyle = input.motion_style;
    if (modernLayout && (
      !motionStyle ||
      typeof motionStyle.font_identity !== "string" ||
      motionStyle.font_identity.trim().length === 0 ||
      !Array.isArray(motionStyle.font_sha256) ||
      motionStyle.font_sha256.some((digest) => !/^[0-9a-f]{64}$/.test(digest)) ||
      ![motionStyle.safe_left, motionStyle.safe_right, motionStyle.safe_top, motionStyle.safe_bottom].every(
        (value) => typeof value === "number" && Number.isInteger(value) && value >= 0,
      )
    )) {
      throw new Error("production advanced render requires complete caption style dependencies");
    }
    for (const event of input.broll ?? []) {
      if (!event.source_evidence_ids?.length || !event.relevance_note?.trim()) {
        throw new Error("production B-roll requires source evidence and relevance");
      }
    }
    for (const event of input.sfx ?? []) {
      if (!event.source_evidence_ids?.length || !event.relevance_note?.trim() || !event.purpose) {
        throw new Error("production SFX requires source evidence, purpose, and relevance");
      }
    }
    if (input.treatment_audio_mix) {
      const mix = input.treatment_audio_mix;
      const sfx = input.sfx ?? [];
      const ids = sfx.map((event) => event.event_id ?? "");
      if (!mix.treatment_fingerprint || !/^[0-9a-f]{64}$/.test(mix.treatment_fingerprint)) {
        throw new Error("treatment audio mix requires a treatment fingerprint");
      }
      if (!mix.policy_fingerprint || !/^[0-9a-f]{64}$/.test(mix.policy_fingerprint)) {
        throw new Error("treatment audio mix requires a policy fingerprint");
      }
      if (!Array.isArray(mix.cue_event_ids) || JSON.stringify(mix.cue_event_ids) !== JSON.stringify(ids)) {
        throw new Error("treatment audio mix cues do not match SFX events");
      }
      if (!Array.isArray(mix.applied_gain_db) || JSON.stringify(mix.applied_gain_db) !== JSON.stringify(sfx.map((event) => event.gain_db))) {
        throw new Error("treatment audio mix gains do not match SFX events");
      }
      for (const [label, values, expected] of [
        ["source in", mix.source_in_us, sfx.map((event) => event.sfx_source_in_us ?? 0)],
        ["fade in", mix.fade_in_us, sfx.map((event) => event.fade_in_us ?? 0)],
        ["fade out", mix.fade_out_us, sfx.map((event) => event.fade_out_us ?? 0)],
      ] as const) {
        if (!Array.isArray(values) || JSON.stringify(values) !== JSON.stringify(expected)) {
          throw new Error(`treatment audio mix ${label} facts do not match SFX events`);
        }
      }
    }
    if (input.treatment_fingerprint && !/^[0-9a-f]{64}$/.test(input.treatment_evidence_sha256 ?? "")) {
      throw new Error("production treatment requires a treatment evidence fingerprint");
    }
    const contextLines = (input.typography ?? []).filter((event) => event.component_id === "context-line-v1");
    if (contextLines.length !== 1) {
      throw new Error("production direction requires exactly one upper context line");
    }
    for (const line of contextLines) {
      if (!line.emoji || !line.text?.trim() || /[\r\n]/u.test(line.text)) {
        throw new Error("context line requires one non-empty line and an allowlisted emoji");
      }
      // Round-39 3.1: an emoji outside the pinned set would paint a hollow box, so it is
      // refused here with the sequence named rather than rendered as tofu.
      requireEmojiGlyph(line.emoji, "context line");
      const largeContext = style === "quran-readable-v2";
      if ((line.y ?? 120) < 270 || (line.y ?? 120) > 360 || (line.font_size ?? 48) > (largeContext ? 96 : 60)) {
        throw new Error("context line must stay in the upper blur safe lane");
      }
      const metrics = document.createElement("canvas").getContext("2d");
      if (!metrics) throw new Error("context line font metrics unavailable");
      metrics.font = `700 ${line.font_size ?? 48}px ${captionFontFamily(motionStyle?.font_identity, "typography")}`;
      // The caption lane is strictly one line. The upper context is allowed
      // a small, bounded line budget so a reviewed question can remain
      // legible at its requested size instead of being clipped by
      // nowrap/overflow. The bundled Quran font normally lays this sentence
      // out in two lines; the fallback canvas used during metadata validation
      // may conservatively estimate three.
      const contextWidth = platformResilientPortrait ? 824 : 900;
      const maxContextLines = 2;
      let contextLineCount = 1;
      let currentContextLine = `${line.emoji} `;
      for (const word of line.text.trim().split(/\s+/u)) {
        const candidate = currentContextLine.trim()
          ? `${currentContextLine} ${word}`
          : word;
        if (metrics.measureText(candidate).width > contextWidth && currentContextLine.trim()) {
          contextLineCount += 1;
          currentContextLine = word;
        } else {
          currentContextLine = candidate;
        }
        if (metrics.measureText(word).width > contextWidth) contextLineCount = 3;
      }
      if (contextLineCount > maxContextLines) {
        throw new Error(
          `context line does not fit within the ${maxContextLines}-line upper safe lane`,
        );
      }
    }
  }
  if (input.motion_style && input.motion_style.style_id !== style) {
    throw new Error("motion style payload does not match style_id");
  }
  if (input.debug_overlays === true) {
    throw new Error("production advanced renders reject debug overlays");
  }
  if (
    strategy !== "contain" &&
    strategy !== "center_crop" &&
    strategy !== "face_follow" &&
    strategy !== "manual_window"
  ) {
    throw new Error(`advanced render does not support reframing strategy ${String(strategy)}`);
  }
  const names = input.asset_names ?? {};
  if (input.campaign_overlay) {
    if (style !== "legacy-v1" && (
      !/^[0-9a-f]{64}$/.test(input.speech_review_sha256 ?? "") ||
      !/^[0-9a-f]{64}$/.test(input.caption_alignment_sha256 ?? "")
    )) throw new Error("clean Tarteel rendering requires reviewed speech and caption alignment");
    if (style !== "legacy-v1" && !/^[0-9a-f]{64}$/.test(input.overlay_exclusion_sha256 ?? "")) {
      throw new Error("clean Tarteel overlays require transformed exclusion evidence");
    }
    if (style !== "legacy-v1" && !/^[0-9a-f]{64}$/.test(input.editorial_arc_review_sha256 ?? "")) {
      throw new Error("clean Tarteel overlays require an accepted editorial arc review");
    }
    if (input.campaign_overlay.sizing_method !== "source_frame_scan_v1" || !/^[0-9a-f]{64}$/.test(input.campaign_overlay.sizing_measurement_sha256)) {
      throw new Error("Tarteel campaign overlay requires source-measured sizing evidence");
    }
    if ((style !== "quran-editorial-v1" && style !== "quran-readable-v2") ||
      ((input.quran_review_id || input.quran_review_sha256) &&
        (!input.quran_review_id || !/^[0-9a-f]{64}$/.test(input.quran_review_sha256 ?? "")))) {
      throw new Error("Tarteel production requires the campaign caption style and valid Quran bindings when present");
    }
    if (
      input.campaign_overlay.campaign_id !== "tarteel" ||
      input.campaign_overlay.cta_background_removal !== "chroma_key_v1" ||
      (input.campaign_overlay.cta_render_mode !== "alpha_video_v1" && input.campaign_overlay.cta_render_mode !== "alpha_png_sequence_v1") ||
      (input.campaign_overlay.cta_position !== "foreground_attention_v1" && input.campaign_overlay.cta_position !== "top_left_brand_rail_v1") ||
      input.campaign_overlay.overlay_coordinate_space !== "foreground_v1" ||
      input.campaign_overlay.watermark_mode !== "alpha_v1" ||
      input.campaign_overlay.sizing_method !== "source_frame_scan_v1" ||
      !/^[0-9a-f]{64}$/.test(input.campaign_overlay.sizing_measurement_sha256) ||
      (input.campaign_overlay.watermark_position !== "foreground_top_right_v1" && input.campaign_overlay.watermark_position !== "top_right") ||
      names[input.campaign_overlay.cta_asset_id] !== (input.campaign_overlay.cta_render_mode === "alpha_video_v1" ? input.campaign_overlay.cta_asset_name : input.campaign_overlay.cta_frame_prefix) ||
      names[input.campaign_overlay.watermark_asset_id] !== input.campaign_overlay.watermark_asset_name
    ) {
      throw new Error("invalid Tarteel campaign overlay binding");
    }
  }
  const captions = input.captions ?? [];
  const typography = input.typography ?? [];
  const visibleType = typography.filter(
    (item) => active(frame, item.interval) && (item.text ?? "").trim().length > 0,
  );
  const visibleNativeText = (input.source_native_text ?? []).filter(
    (item) => active(frame, item.interval) && (item.text ?? "").trim().length > 0,
  );
  const visibleCaptions = captions.filter(
    (item) =>
      active(frame, item.interval) &&
      (item.text ?? "").trim().length > 0 &&
      !visibleNativeText.some((native) => nativeCaptionDuplicate(item, native)),
  );
  const rawLanguage = input.language?.trim();
  // Legacy/offline fixtures may omit locale evidence. Keep the layout
  // deterministic without treating the sentinel as a supported locale claim.
  const language = !rawLanguage || rawLanguage === "missing" ? "en-US" : rawLanguage;
  // Every active diagram is drawn. The plan refuses overlapping diagram intervals before
  // authorization, so at most one is active here; filtering rather than taking the first
  // means an authorized event can never be silently dropped.
  const diagrams = (input.diagrams ?? []).filter((item) => active(frame, item.interval));
  const motionGraphics = (input.motion_graphics ?? []).filter((item) => active(frame, item.interval));
  const transitions = (input.transitions ?? []).filter((item) => active(frame, item.interval));
  const cameraMotion = input.camera_motion ?? [];
  validateCameraEvents(cameraMotion);
  validateMotionRecipes(input.motion_recipe_ids ?? [], input.motion_catalog_sha256);
  for (const item of diagrams) {
    if ((item.payload?.kind ?? "number_comparison") !== "number_comparison") {
      throw new Error(`unsupported production diagram kind ${String(item.payload?.kind)}`);
    }
    const x = item.x ?? 120;
    const y = item.y ?? 280;
    const width = item.width ?? 840;
    const height = item.height ?? 360;
    if (x < 48 || y < 48 || width < 80 || height < 80 || x + width > 1032 || y + height > 1872) {
      throw new Error("diagram geometry is outside the production safe area");
    }
  }
  // Paint-time refusal. The plate publishes the box it actually drew, because a
  // body caption is bottom-pinned and its font is shrunk to fit; that drawn box
  // is the authority, so a plan that slipped past the Python policy still cannot
  // deliver a frame with the graphic inside the gap.
  const activeDiagram = diagrams[0];
  const diagramRect: FrameBox | null =
    activeDiagram === undefined
      ? null
      : {
          left: activeDiagram.x ?? 120,
          top: activeDiagram.y ?? 280,
          width: activeDiagram.width ?? 840,
          height: activeDiagram.height ?? 360,
        };
  useLayoutEffect(() => {
    if (diagramRect === null) return;
    const published = Array.from(document.querySelectorAll("[data-caption-box]")).flatMap(
      (element): FrameBox[] => {
        try {
          const parsed = JSON.parse(element.getAttribute("data-caption-box") ?? "null") as FrameBox | null;
          return parsed && Number.isFinite(parsed.top) ? [parsed] : [];
        } catch {
          return [];
        }
      },
    );
    for (const caption of published) {
      const clearance = verticalClearance(caption, diagramRect);
      if (clearance !== null && clearance < CAPTION_GAP_PX) {
        throw new CaptionCollisionError(
          `diagram ${activeDiagram?.event_id ?? "unknown"} at ${diagramRect.left},${diagramRect.top} ${diagramRect.width}x${diagramRect.height} has ${clearance} px clearance from the drawn caption at ${caption.left},${caption.top} ${caption.width}x${caption.height}, under the ${CAPTION_GAP_PX} px gap`,
        );
      }
    }
  });
  const emphasis = (input.emphasis ?? []).filter(
    (item) => frame >= frameAtOrAfter(item.output_start_us) && frame < frameAtOrAfter(item.output_end_us),
  );
  const activeEmphasis = emphasis[0]?.text?.replace(/\s+/g, " ").trim();
  const speech = input.speech_name ?? "asr.flac";
  const picture = input.base_video_name ?? "analysis.mp4";
  const contained = { width: "100%", height: "100%", objectFit: "contain" as const };
  const sourceWindow = input.windows?.[0];
  const legacyGeometry = input.renderer_recipe_version !== "advanced-hero-renderer-directed-v4";
  if (!legacyGeometry && !sourceWindow) {
    throw new Error("portrait transform requires source dimensions in a reframing window");
  }
  const containBox = sourceWindow
    ? containRect(sourceWindow.frame_width, sourceWindow.frame_height, 1080, 1920)
    : containRect(1080, 1920, 1080, 1920);
  const frameBox = frameTheme && frameLayoutId === "platform-bleed-v1"
    ? {
        left: 0,
        top: Math.round((1920 - Math.round(1080 * (sourceWindow?.frame_height ?? 1920) / (sourceWindow?.frame_width ?? 1080))) / 2),
        width: 1080,
        height: Math.round(1080 * (sourceWindow?.frame_height ?? 1920) / (sourceWindow?.frame_width ?? 1080)),
      }
    : containBox;
  // Directed contain layouts use a restrained foreground push-in so the
  // source remains readable without returning to the old black-bar frame.
  // Campaign foreground branding must keep source-native logos fully inside
  // the visible picture.  The measured source logo has only a small left
  // margin, so the campaign path uses the same restrained 1.04 scale as the
  // no-overlay path instead of cropping that margin at 1.08.
  const foregroundScale = frameTheme && frameLayoutId === "platform-bleed-v1"
    ? 1
    : platformResilientPortrait ? 0.9 : 1.04;
  const reviewMediaScale = reviewForegroundScale / 1000;
  const reviewUsesMediaScale = reviewForegroundScale !== 1000;
  const reviewFrameBox = frameTheme && reviewUsesMediaScale
    ? {
        left: 0,
        top: Math.round((1920 - frameBox.height * reviewMediaScale) / 2),
        width: 1080,
        height: Math.round(frameBox.height * reviewMediaScale),
      }
    : frameBox;
  const campaignForegroundTransform = legacyGeometry
    ? {}
    : reviewUsesMediaScale
      ? {}
      : {
          transform: `scale(${foregroundScale})`,
          transformOrigin: "center center",
        };
  const reviewMediaTransform = {};
  const followed =
    strategy === "face_follow" || strategy === "center_crop" || strategy === "manual_window"
      ? placedVideo(windowAt(frame, input.windows ?? []))
      : null;
  const dimBlurredFrameBackdrop = frameTheme !== null && frameBackdropId === "blurred-source-v1";
  if (!fontsReady) return null;
  return (
      <AbsoluteFill style={{ backgroundColor: NEUTRAL_DARK }}>
      {followed === null ? (
        <AbsoluteFill style={{ overflow: "hidden" }}>
          {frameBackdropId === "palette-solid-v1" && input.frame_palette ? (
            <AbsoluteFill
              style={{
                background: `linear-gradient(145deg, ${input.frame_palette.backdrop_hex}, ${input.frame_palette.backdrop_alt_hex})`,
              }}
            />
          ) : (
            <Video
              src={staticFile(picture)}
              durationInFrames={input.duration_in_frames}
              muted
              style={{ ...contained, objectFit: "cover", filter: "blur(24px)", transform: "scale(1.08)", opacity: 0.72 }}
            />
          )}
          {dimBlurredFrameBackdrop ? (
            <AbsoluteFill
              aria-hidden="true"
              style={{ backgroundColor: "rgba(0,0,0,0.34)", pointerEvents: "none" }}
            />
          ) : null}
          {legacyGeometry ? (
            <AbsoluteFill style={sourceWindow ? { width: "100%", aspectRatio: `${sourceWindow.frame_width} / ${sourceWindow.frame_height}`, top: "50%", transform: "translateY(-50%)" } : { inset: 0 }}>
              <Video src={staticFile(picture)} durationInFrames={input.duration_in_frames} muted style={{ width: "100%", height: "100%", objectFit: "fill" }} />
            </AbsoluteFill>
          ) : <div
            style={{
              position: "absolute",
              ...reviewFrameBox,
              ...campaignForegroundTransform,
              overflow: frameTheme ? "hidden" : undefined,
              borderRadius: frameTheme?.borderRadius,
              backgroundColor: frameTheme && reviewUsesMediaScale ? "rgba(15,24,20,0.42)" : undefined,
            }}
          >
            <Video
              src={staticFile(picture)}
              durationInFrames={input.duration_in_frames}
              muted
              style={{
                width: "100%",
                height: "100%",
                objectFit: "contain",
                ...cameraFor(frame, cameraMotion),
                ...reviewMediaTransform,
              }}
            />
            {frameTheme ? (
              <div
                aria-hidden="true"
                style={{
                  position: "absolute",
                  inset: 0,
                  boxSizing: "border-box",
                  border: frameTheme.border,
                  borderRadius: frameTheme.borderRadius,
                  boxShadow: frameTheme.boxShadow,
                  pointerEvents: "none",
                }}
              />
            ) : null}
          </div>}
        </AbsoluteFill>
      ) : (
        <AbsoluteFill style={{ overflow: "hidden" }}>
          <Video
            src={staticFile(picture)}
            durationInFrames={input.duration_in_frames}
            muted
            style={{ position: "absolute", ...followed, ...cameraFor(frame, cameraMotion) }}
          />
        </AbsoluteFill>
      )}
      <Audio
        src={staticFile(speech)}
        durationInFrames={input.duration_in_frames}
        volume={(frame) => {
          const mix = input.treatment_audio_mix;
          if (!mix || (!mix.speech_overlap_windows?.length && !mix.speech_overlap_windows_v2?.length)) {
            return linearVolume(input.source_gain_db ?? 0);
          }
          const duck = (mix.speech_overlap_windows_v2?.length
            ? mix.speech_overlap_windows_v2
            : (mix.speech_overlap_windows ?? []).map((interval) => (interval ? [interval] : []))
          ).reduce((maximum, windows, index) => {
            if (!windows.some((interval) => active(frame, interval))) return maximum;
            return Math.max(maximum, mix.duck_db?.[index] ?? 0);
          }, 0);
          const duckedGain = Math.max(-24, (input.source_gain_db ?? 0) - duck);
          return linearVolume(duckedGain);
        }}
      />
      {input.campaign_overlay &&
      reviewWatermarkSlot ? (
        <Img
          src={staticFile(input.campaign_overlay.watermark_asset_name)}
          style={{
            position: "absolute",
            left: "50%",
            top: reviewWatermarkSlot === "upper_context_v1" ? 500 : 1370,
            width: `${input.campaign_overlay.watermark_width_permille / 10}%`,
            height: "auto",
            objectFit: "contain",
            transform: "translateX(-50%)",
            filter: "drop-shadow(0 4px 9px rgba(0,0,0,.6))",
            zIndex: 14,
          }}
        />
      ) : null}
      {input.campaign_overlay ? (
        <div
          style={
            followed === null && !legacyGeometry
              ? { position: "absolute", ...reviewFrameBox, ...campaignForegroundTransform, overflow: "hidden" }
              : { position: "absolute", inset: 0, overflow: "hidden" }
          }
        >
          {input.campaign_overlay.watermark_visibility === "source_visible_v1" || reviewWatermarkSlot ? null : (
            <Img
              src={staticFile(input.campaign_overlay.watermark_asset_name)}
              style={{
                position: "absolute",
                top: 18,
                right: 18,
                width: `${input.campaign_overlay.watermark_width_permille / 10}%`,
                height: "auto",
                objectFit: "contain",
                filter: "drop-shadow(0 4px 9px rgba(0,0,0,.6))",
              }}
            />
          )}
          <Sequence
            from={cueWindow(input.campaign_overlay.cta_start_us, input.campaign_overlay.cta_end_us).from}
            durationInFrames={cueWindow(input.campaign_overlay.cta_start_us, input.campaign_overlay.cta_end_us).duration}
          >
            <CampaignCta
              overlay={input.campaign_overlay}
              localFrame={frame - cueWindow(input.campaign_overlay.cta_start_us, input.campaign_overlay.cta_end_us).from}
            />
          </Sequence>
        </div>
      ) : null}
      {names.narration && /^[A-Za-z0-9._-]{1,80}$/.test(names.narration) ? (
        <Audio
          src={staticFile(names.narration)}
          durationInFrames={input.duration_in_frames}
          volume={linearVolume(input.narration_gain_db ?? 0)}
        />
      ) : null}
      {(input.broll ?? []).map((item) => {
        const name = item.asset_id ? names[item.asset_id] : undefined;
        if (!name) {
          return null;
        }
        const window = span(item.interval);
        return (
          <Sequence key={`broll-${name}-${window.from}`} from={window.from} durationInFrames={window.duration}>
            <AbsoluteFill>
              <Video
                src={staticFile(name)}
                trimBefore={frameAtOrAfter(item.broll_source_in_us)}
                durationInFrames={window.duration}
                muted
                style={{ ...contained, objectFit: "cover" }}
              />
            </AbsoluteFill>
          </Sequence>
        );
      })}
      {(input.sfx ?? []).map((item) => {
        const name = item.asset_id ? names[item.asset_id] : undefined;
        if (!name || item.role === "music") {
          return null;
        }
        const window = span(item.interval);
        const fadeIn = Math.max(0, Math.round((item.fade_in_us ?? 20_000) * FPS / 1_000_000));
        const fadeOut = Math.max(0, Math.round((item.fade_out_us ?? 60_000) * FPS / 1_000_000));
        const baseGain = linearVolume(item.gain_db ?? -18);
        return (
          <Sequence key={`sfx-${name}-${window.from}`} from={window.from} durationInFrames={window.duration}>
            <Audio
              src={staticFile(name)}
              trimBefore={frameAtOrAfter(item.sfx_source_in_us)}
              volume={(localFrame) => {
                const remaining = window.duration - localFrame;
                const inScale = fadeIn > 0 ? Math.min(1, (localFrame + 1) / fadeIn) : 1;
                const outScale = fadeOut > 0 ? Math.min(1, Math.max(0, remaining / fadeOut)) : 1;
                return baseGain * Math.min(inScale, outScale);
              }}
            />
          </Sequence>
        );
      })}
      {diagrams.map((diagram) => (
        <AbsoluteFill key={diagram.event_id} style={{ left: diagram.x ?? 120, top: diagram.y ?? 280, width: diagram.width ?? 840, height: diagram.height ?? 360, display: "flex", justifyContent: "center" }}>
          <div
            style={{
              width: "100%",
              height: "100%",
              borderRadius: 28,
              background: "linear-gradient(135deg, rgba(8,14,28,0.95), rgba(21,48,59,0.9))",
              border: "2px solid rgba(255,207,74,0.78)",
              color: "#ffffff",
              fontFamily: "'Arial Black', 'Liberation Sans Narrow', 'DejaVu Sans', sans-serif",
              fontSize: 36,
              fontWeight: 800,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-evenly",
              textAlign: "center",
              boxShadow: "0 16px 40px rgba(0,0,0,0.4)",
            }}
          >
            <div>
              <div>{diagram.payload?.left_label}</div>
              <strong>{diagram.payload?.left_display ?? diagram.payload?.left_value}</strong>
            </div>
            <div style={{ opacity: 0.6 }}>vs</div>
            <div>
              <div>{diagram.payload?.right_label}</div>
              <strong>{diagram.payload?.right_display ?? diagram.payload?.right_value}</strong>
            </div>
          </div>
        </AbsoluteFill>
      ))}
      {motionGraphics.map((graphic) => {
        if (
          graphic.template !== "kinetic_typography" &&
          graphic.template !== "image_reveal" &&
          graphic.template !== "mask_reveal" &&
          graphic.template !== "text_stack_3d" &&
          graphic.template !== "sticky_grid" &&
          graphic.template !== "credit_card" &&
          graphic.template !== "travel_postcard" &&
          graphic.template !== "business_identity" &&
          graphic.template !== "business_spotlight" &&
          graphic.template !== "quran_challenge" &&
          graphic.template !== "visual_language"
        ) {
          throw new Error(`unsupported production motion graphic ${String(graphic.template)}`);
        }
        if (!graphic.source_evidence_ids?.length || !(graphic.display_text ?? "").trim()) {
          throw new Error("production motion graphic requires source evidence and source text");
        }
        if (graphic.recipe_id) {
          if (!(input.motion_recipe_ids ?? []).includes(graphic.recipe_id)) {
            throw new Error("motion graphic recipe is not selected by the render input");
          }
          const route = motionRecipeRoute(graphic.recipe_id);
          if (
            graphic.component_id !== route.componentId ||
            graphic.recipe_version !== route.recipeVersion ||
            graphic.recipe_sha256 !== route.recipeSha256 ||
            graphic.resolved_recipe_id !== graphic.recipe_id ||
            graphic.resolved_component_id !== graphic.component_id ||
            !/^[0-9a-f]{64}$/.test(graphic.geometry_dependency_sha256 ?? "")
          ) {
            throw new Error("motion graphic resolution or geometry identity is stale");
          }
          if ((graphic.template === "image_reveal" || graphic.template === "mask_reveal" || graphic.template === "sticky_grid") && !graphic.asset_id) {
            throw new Error("creative motion asset reveal requires an asset binding");
          }
        }
        const x = graphic.x ?? 72;
        const y = graphic.y ?? 760;
        const width = graphic.width ?? 420;
        const height = graphic.height ?? 300;
        const maxGraphicBottom = platformResilientPortrait ? 1320 : 1480;
        // 320x240 is the smallest box a visual language inset may declare; the other templates keep
        // their own floor. The renderer enforces the same number the plan does, on the graphic it is
        // about to draw rather than on a copy of it.
        const minWidth = graphic.template === "visual_language" ? 320 : 220;
        const minHeight = graphic.template === "visual_language" ? 240 : 180;
        if (x < 48 || y < 270 || width < minWidth || height < minHeight || x + width > 1032 || y + height > maxGraphicBottom) {
          throw new Error("motion graphic geometry is outside the production graphic region");
        }
        const graphicText = (graphic.display_text ?? "").replace(/\s+/g, " ").trim().toLowerCase();
        const duplicateCaption = visibleCaptions.some((caption) => {
          const captionText = (caption.text ?? "").replace(/\s+/g, " ").trim().toLowerCase();
          return Boolean(graphicText) && (captionText.includes(graphicText) || graphicText.includes(captionText));
        });
        if (graphic.recipe_id && graphic.template !== "credit_card" && graphic.template !== "travel_postcard" && graphic.template !== "business_identity" && graphic.template !== "business_spotlight" && graphic.template !== "quran_challenge") {
          return (
            <CreativeMotionGraphic
              key={graphic.event_id ?? `${graphic.template}-${graphic.display_text}`}
              graphic={graphic}
              assetName={graphic.asset_id ? names[graphic.asset_id] : undefined}
              assetNames={names}
              accent={motionStyle?.accent ?? "#64d8ff"}
              fontFamily={captionFontFamily(motionStyle?.font_identity, "typography")}
            />
          );
        }
        return (
          <MotionGraphicCard
            key={graphic.event_id ?? `${graphic.template}-${graphic.display_text}`}
            graphic={graphic}
            accent={motionStyle?.accent ?? "#64d8ff"}
            fontFamily={captionFontFamily(motionStyle?.font_identity, "typography")}
            showLabel={!duplicateCaption}
          />
        );
      })}
      {transitions.map((transition) => {
        if (
          transition.style !== undefined &&
          transition.style !== "clean_cut_v1" &&
          transition.style !== "concat_push_v1" &&
          transition.style !== "concat_blur_dissolve_v1"
        ) {
          throw new Error(`unsupported production transition ${String(transition.style)}`);
        }
        const start = frameAtOrAfter(transition.interval?.output_start_us);
        const local = Math.max(0, frame - start);
        const duration = Math.max(1, frameAtOrAfter(transition.interval?.output_end_us) - start);
        const progress = Math.min(1, local / duration);
        return (
          <ConcatTransitionOverlay
            key={`transition-${transition.event_id ?? start}`}
            style={transition.style ?? "clean_cut_v1"}
            progress={eased(progress, motionStyle?.easing)}
            accent={motionStyle?.accent ?? "#ffcf4a"}
          />
        );
      })}
      {visibleCaptions.map((item) => (
        (() => {
          const activeWord =
            style !== "legacy-v1" &&
            motionStyle?.caption_mode === "phrase_active_word" &&
            Boolean(item.words?.length)
              ? item.words?.find(
                  (word) =>
                    frame >= Number(word.output_start_frame ?? frameAtOrAfter(word.output_start_us)) &&
                    frame < Number(word.output_end_frame_exclusive ?? frameAtOrAfter(word.output_end_us)),
                )?.text
              : undefined;
          const activeWordRecord =
            style !== "legacy-v1" &&
            motionStyle?.caption_mode === "phrase_active_word" &&
            Boolean(item.words?.length)
              ? item.words?.find(
                  (word) =>
                    frame >= Number(word.output_start_frame ?? frameAtOrAfter(word.output_start_us)) &&
                    frame < Number(word.output_end_frame_exclusive ?? frameAtOrAfter(word.output_end_us)),
                )
              : undefined;
          return (
            <AbsoluteFill
              key={`${item.component_id ?? "caption"}-${item.event_id ?? ""}-${item.text}`}
              style={{ pointerEvents: "none", ...motionFor(frame, item.interval, layoutMotionStyle) }}
            >
              <CaptionPlate
                text={(item.text ?? "").trim()}
                language={item.language || language}
                emoji={item.emoji}
                variant="body"
                emphasisText={activeWord ?? (style !== "legacy-v1" ? activeEmphasis : undefined)}
                emphasisStatus={activeWordRecord?.verification_status}
                activeWordId={activeWordRecord?.word_id}
                centeredLarge={style === "quran-readable-v2"}
                maxLines={modernLayout ? (layoutMotionStyle?.caption_max_lines ?? 1) : (style === "quran-readable-v2" ? 1 : undefined)}
                fontSize={style === "quran-readable-v2" ? item.font_size : undefined}
                y={style === "quran-readable-v2" ? item.y : undefined}
                wordStatuses={item.words}
                style={modernLayout ? layoutMotionStyle : undefined}
                layoutVersion={modernLayout ? "caption-layout-v2" : "caption-layout-v1"}
              />
            </AbsoluteFill>
          );
        })()
      ))}
      {visibleType.map((item) => {
        const text = (item.text ?? "").replace(/\s+/g, " ").trim().toLowerCase();
        const duplicatesCaption = visibleCaptions.some((caption) =>
          (() => {
            const captionText = caption.text?.replace(/\s+/g, " ").trim().toLowerCase() ?? "";
            return captionText.includes(text) || text.includes(captionText);
          })(),
        );
        const duplicatesNativeText = visibleNativeText.some((native) =>
          nativeCaptionDuplicate(item, native),
        );
        const isHook = item.component_id === "hook-card-v1";
        const isPunch = item.component_id === "punch-card-v1";
        const isContext = item.component_id === "context-line-v1";
        const left = item.x ?? 72;
        const top = item.y ?? (isHook ? 220 : isPunch ? 1450 : 360);
        const accent = motionStyle?.accent ?? "#ffcf4a";
        return (
          <AbsoluteFill
            key={`${item.component_id ?? "type"}-${item.event_id ?? ""}-${item.text}`}
          style={{ pointerEvents: "none", ...motionFor(frame, item.interval, layoutMotionStyle) }}
          >
            {isContext ? (
              <div
                style={{
                  position: "absolute",
                  left: platformResilientPortrait ? 96 : left,
                  top,
                  width: platformResilientPortrait ? 824 : 936,
                  color: "#ffffff",
                  fontFamily: captionFontFamily(layoutMotionStyle?.font_identity, "typography"),
                  fontWeight: 700,
                  fontSize: item.font_size ?? 48,
                  lineHeight: style === "quran-readable-v2" ? 1.3 : 1.12,
                  whiteSpace: "normal",
                  overflow: "visible",
                  textOverflow: "clip",
                  direction: style === "quran-readable-v2" ? "rtl" : language.startsWith("ar") ? "rtl" : "ltr",
                  textAlign: style === "quran-readable-v2" ? "center" : language.startsWith("ar") ? "right" : "left",
                  textShadow: "0 3px 12px rgba(0,0,0,0.72)",
                  background: style === "quran-readable-v2"
                    ? "linear-gradient(270deg, rgba(7,10,18,0.78), rgba(7,10,18,0.22), transparent)"
                    : "linear-gradient(90deg, rgba(7,10,18,0.78), rgba(7,10,18,0.22), transparent)",
                  padding: style === "quran-readable-v2" ? "16px 18px 30px" : "12px 18px",
                  borderLeft: style === "quran-readable-v2" ? undefined : `5px solid ${accent}`,
                  borderRight: style === "quran-readable-v2" ? `5px solid ${accent}` : undefined,
                  borderRadius: 10,
                  boxSizing: "border-box",
                }}
              >
                <ContextEmoji emoji={item.emoji} />{item.text}
              </div>
            ) : null}
            {!isContext && (duplicatesCaption || duplicatesNativeText) ? (
              <div
                style={{
                  position: "absolute",
                  left,
                  top: top + (isPunch ? -34 : 68),
                  width: isPunch ? 760 : isHook ? 620 : 520,
                  height: 14,
                  borderRadius: 7,
                  background: `linear-gradient(90deg, ${accent}, #3ddbd6 72%, transparent)`,
                  boxShadow: `0 4px 18px ${accent}55`,
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    right: -2,
                    top: -5,
                    width: 24,
                    height: 24,
                    borderRadius: "50%",
                    border: `3px solid ${accent}`,
                    background: "rgba(11,18,32,0.9)",
                  }}
                />
              </div>
            ) : null}
            {!isContext && !duplicatesCaption && !duplicatesNativeText ? (
              <CaptionPlate
                text={item.text ?? ""}
                language={item.language || language}
                variant={style !== "legacy-v1" && isHook ? "hook" : style !== "legacy-v1" && isPunch ? "punch" : "typography"}
                emphasisText={style !== "legacy-v1" ? activeEmphasis : undefined}
                x={item.x}
                y={item.y}
                fontSize={item.font_size}
                  style={modernLayout ? layoutMotionStyle : undefined}
                layoutVersion={modernLayout ? "caption-layout-v2" : "caption-layout-v1"}
              />
            ) : null}
          </AbsoluteFill>
        );
      })}
      {style !== "legacy-v1" ? <AbsoluteFill style={{ pointerEvents: "none" }}>
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "linear-gradient(115deg, rgba(255,207,74,0.18), transparent 24%, transparent 76%, rgba(61,219,214,0.16))",
            opacity: interpolate(frame, [0, 10, 24], [0.9, 0.22, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
          }}
        />
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: 12,
            background: `linear-gradient(90deg, ${motionStyle?.accent ?? "#ffcf4a"}, #3ddbd6, ${motionStyle?.accent ?? "#ffcf4a"})`,
            opacity: interpolate(frame, [0, 8, 18], [1, 0.7, 0.18], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
          }}
        />
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            height: 10,
            background: `linear-gradient(90deg, #3ddbd6, ${motionStyle?.accent ?? "#ffcf4a"})`,
            opacity: interpolate(
              frame,
              [Math.max(0, input.duration_in_frames - 18), Math.max(1, input.duration_in_frames - 6), input.duration_in_frames - 1],
              [0.12, 0.6, 1],
              { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
            ),
          }}
        />
      </AbsoluteFill> : null}
    </AbsoluteFill>
  );
}

function CampaignCta({
  overlay,
  localFrame,
}: {
  overlay: NonNullable<AdvancedHeroInput["campaign_overlay"]>;
  localFrame: number;
}) {
  const placement = {
    position: "absolute" as const,
    left: `${overlay.cta_left_permille / 10}%`,
    top: `${overlay.cta_top_permille / 10}%`,
    width: `${overlay.cta_width_permille / 10}%`,
    height: "auto",
    objectFit: "contain" as const,
    zIndex: 12,
  };
  if (overlay.cta_render_mode === "alpha_video_v1") {
    const durationInFrames = cueWindow(overlay.cta_start_us, overlay.cta_end_us).duration;
    return (
      <Video
        src={staticFile(overlay.cta_asset_name)}
        trimBefore={0}
        durationInFrames={durationInFrames}
        muted
        style={placement}
      />
    );
  }
  if (overlay.cta_frame_prefix === undefined || overlay.cta_frame_count === undefined) {
    throw new Error("PNG CTA overlay is missing its frame sequence");
  }
  const index = Math.min(overlay.cta_frame_count - 1, Math.max(0, localFrame));
  const name = `${overlay.cta_frame_prefix}-${String(index + 1).padStart(4, "0")}.png`;
  return (
    <Img
      src={staticFile(name)}
      style={{
        ...placement,
      }}
    />
  );
}

/**
 * Pinned emoji artwork, drawn inline at one em of the surrounding type size.
 *
 * The span uses logical inline spacing (marginInlineEnd), so an RTL context line puts the
 * glyph on the right and an LTR line puts it on the left without a separate branch. The
 * baseline offset keeps a 128-unit artwork sitting on the text baseline instead of
 * floating above it. Unsupported sequences never reach here: requireEmojiGlyph refuses
 * them during validation, and the text fallback exists only for non-production previews.
 */
const ContextEmoji: React.FC<{ emoji?: string | null }> = ({ emoji }) => {
  if (!emoji) return null;
  const glyph = resolveEmojiGlyph(emoji);
  if (!glyph) return <span aria-hidden="true">{emoji} </span>;
  return (
    <span
      aria-hidden="true"
      data-emoji-sequence={emoji}
      style={{
        display: "inline-block",
        width: "1em",
        height: "1em",
        verticalAlign: "-0.125em",
        marginInlineEnd: "0.25em",
      }}
    >
      {renderEmojiGlyph(glyph)}
    </span>
  );
};
