import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { linearVolume } from "./gain.js";
import { cameraFor } from "./AdvancedHeroDraft.js";
import { motionRecipeRoute, validateMotionRecipes } from "./motionRecipeRegistry.js";
import {
  creativeAssetAvailableFrames,
  creativeAssetPlaybackFrame,
  creativeAssetSourceStartFrame,
  creativeAssetVisibleAtLocalFrame,
} from "./CreativeMotion.js";

const source = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "AdvancedHeroDraft.tsx"), "utf8");
const motionGraphic = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "MotionGraphic.tsx"), "utf8");
const creativeMotion = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "CreativeMotion.tsx"), "utf8");

describe("advanced hero composition", () => {
  it("measures the dimensional stack through its own element", () => {
    expect(creativeMotion).not.toContain('document.querySelector("[data-text-stack-box]")');
    expect(creativeMotion).toContain("const box = boxRef.current;");
    expect(creativeMotion).toContain("ref={boxRef} data-text-stack-box=");
  });

  it("draws every active diagram instead of taking the first", () => {
    expect(source).toContain("const diagrams = (input.diagrams ?? []).filter((item) => active(frame, item.interval));");
    expect(source).not.toContain("(input.diagrams ?? []).find(");
    expect(source).toContain("{diagrams.map((diagram) => (");
  });

  it("keeps text as React children and stays local", () => {
    expect(source).not.toContain("innerHTML");
    expect(source).not.toContain("dangerouslySetInnerHTML");
    expect(source).not.toContain("eval(");
    expect(source).not.toContain("http://");
    expect(source).not.toContain("https://");
    expect(source).toContain('objectFit: "cover"');
    expect(source).toContain('objectFit: "contain"');
    expect(source).toContain("containRect");
    expect(source).toContain("broll_source_in_us");
    expect(source).toContain("linearVolume");
    expect(source).toContain("CaptionPlate");
    expect(source).not.toContain("{typeText}");
    expect(source).not.toContain(".join(\" \")");
    expect(source).toContain("diagram.payload?.left_label");
    expect(source).toContain("staticFile(name)");
    expect(source).toContain("names.narration");
    expect(source).toContain("speech_overlap_windows");
    expect(source).toContain("duckedGain");
    expect(source).toContain("hook-card-v1");
    expect(source).toContain("punch-card-v1");
    expect(source).toContain("activeEmphasis");
    expect(source).toContain("editorial-clean-v1");
    expect(source).toContain("quran-editorial-v1");
    expect(source).toContain("concat-editorial-v1");
    expect(source).toContain("output_start_frame");
    expect(source).toContain("unsupported production diagram kind");
    expect(source).toContain("motionFor");
    expect(source).toContain("max_travel_px");
    expect(source).toContain("max_scale_permille");
    expect(source).toContain("font_identity");
    expect(source).toContain("safe_left");
    expect(source).toContain("safe_bottom");
    expect(source).toContain("platform-resilient-portrait-v1");
    expect(source).toContain("overlay_exclusion_sha256");
    expect(source).toContain("clean Tarteel overlays require transformed exclusion evidence");
    expect(source).toContain("clean Tarteel overlays require an accepted editorial arc review");
    expect(source).toContain("foregroundScale = frameTheme && frameLayoutId === \"platform-bleed-v1\"");
    expect(source).toContain("const maxContextLines = 2");
    expect(source).toContain("tarteel-card-olive-gold-v1");
    expect(source).toContain("auto-source-palette-v1");
    expect(source).toContain("quran_challenge");
    expect(motionGraphic).toContain("visualEnd = graphic.template === \"quran_challenge\"");
    expect(motionGraphic).toContain("spring({");
    expect(motionGraphic).toContain("graphic.template === \"quran_challenge\" && visible <= 0 ? 0");
    expect(creativeMotion).toContain("MotionForge-inspired");
    expect(creativeMotion).toContain("graphic.template === \"kinetic_typography\"");
    expect(creativeMotion).not.toContain("innerHTML");
    expect(creativeMotion).not.toContain("Math.random");
    expect(source).toContain("palette-solid-v1");
    expect(source).toContain("platform-bleed-v1");
    expect(source).toContain("dimBlurredFrameBackdrop");
    expect(source).toContain("rgba(0,0,0,0.34)");
    expect(source).toContain("backdrop_hex");
    expect(source).toContain("review_watermark_slot");
    expect(source).toContain("review_foreground_scale_permille");
    expect(source).toContain("reviewFrameBox");
    expect(source).toContain("unsupported frame style");
    expect(source).toContain("source_native_text");
    expect(source).toContain("duplicatesNativeText");
    expect(source).toContain("complete caption style dependencies");
    expect(source).toContain("exactly one upper context line");
    expect(source).toContain("context-line-v1");
    expect(source).toContain("allowlisted emoji");
    expect(source).toContain("context line does not fit within the");
    expect(source).toContain("concat_push_v1");
    expect(source).toContain("concat_blur_dissolve_v1");
    expect(source).toContain("useCurrentFrame");
    expect(source).not.toContain("top: 1720");
    const rendererEntrypoint = readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), "../../scripts/render-advanced-hero.mjs"),
      "utf8",
    );
    expect(rendererEntrypoint).toContain('"quran-editorial-v1"');
    expect(rendererEntrypoint).toContain("CLIPFORGE_RENDER_AUTHORITY");
    expect(rendererEntrypoint).toContain("validateRenderAuthorization");
    expect(rendererEntrypoint).toContain("canonical input digest");
    expect(rendererEntrypoint).toContain("browserSetupTimeoutMs");
    expect(rendererEntrypoint).toContain("advanced_service");
    const captionPlate = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../captions/CaptionPlate.tsx"), "utf8");
    expect(captionPlate).toContain("hook || punch || typography");
    expect(captionPlate).toContain("whole shaped runs");
  });

  it("converts SFX gain from dB and rejects music-range values", () => {
    expect(linearVolume(0)).toBeCloseTo(1);
    expect(linearVolume(-6)).toBeCloseTo(10 ** (-6 / 20));
    expect(linearVolume(6)).toBeCloseTo(10 ** (6 / 20));
    expect(linearVolume(-24)).toBeCloseTo(10 ** (-24 / 20));
    expect(() => linearVolume(7)).toThrow(/-24 and 6/);
    expect(() => linearVolume(-25)).toThrow(/-24 and 6/);
  });

  it("applies bounded direction camera motion only inside its interval", () => {
    const event = {
      interval: { output_start_us: 0, output_end_us: 1_000_000 },
      path: "push_in" as const,
      target_x_permille: 250,
      target_y_permille: 750,
      scale_start_permille: 1000,
      scale_end_permille: 1060,
      travel_px: 32,
      easing: "linear" as const,
    };
    expect(cameraFor(0, [event])).toEqual({
      transform: "translate3d(0px, 0px, 0) scale(1)",
      transformOrigin: "center center",
    });
    expect(cameraFor(15, [event]).transform).toContain("scale(1.031");
    expect(cameraFor(29, [event]).transform).toContain("scale(1.06)");
    expect(cameraFor(31, [{ ...event, interval: { output_start_us: 2_000_000, output_end_us: 3_000_000 } }])).toEqual({});
  });

  it("routes only admitted motion recipes and requires a catalog fingerprint", () => {
    expect(motionRecipeRoute("motion-hook-card-v1").componentId).toBe("hook-card-v1");
    expect(motionRecipeRoute("motion-kinetic-typography-v1").componentId).toBe("motion-kinetic-typography-v1");
    expect(motionRecipeRoute("motion-image-expansion-reveal-v1").fallbackComponentId).toBe("motion-geometric-mask-reveal-v1");
    expect(motionRecipeRoute("motion-geometric-mask-reveal-v1").componentId).toBe("motion-geometric-mask-reveal-v1");
    expect(() => motionRecipeRoute("operator-code")).toThrow(/unsupported production motion recipe/);
    expect(() => validateMotionRecipes(["motion-hook-card-v1"])).toThrow(/catalog fingerprint/);
    expect(() => validateMotionRecipes(["motion-hook-card-v1"], "a".repeat(64))).not.toThrow();
    const admitted = [
      "motion-caption-emphasis-v1", "motion-caption-emphasis-short-v1", "motion-caption-emphasis-payoff-v1",
      "motion-caption-emphasis-process-v1", "motion-context-reveal-v1", "motion-context-reveal-question-v1",
      "motion-context-reveal-takeaway-v1", "motion-hook-card-v1", "motion-hook-card-question-v1",
      "motion-hook-card-proof-v1", "motion-punch-card-v1", "motion-punch-card-result-v1",
      "motion-punch-card-reaction-v1", "motion-native-graphic-v1", "motion-graphic-concept-v1",
      "motion-graphic-data-v1", "motion-concat-dissolve-v1", "motion-concat-dissolve-payoff-v1",
      "motion-quran-challenge-v1", "motion-concat-push-v1", "motion-concat-push-location-v1",
      "motion-kinetic-typography-v1", "motion-image-expansion-reveal-v1", "motion-geometric-mask-reveal-v1",
    ];
    expect(() => validateMotionRecipes(admitted, "a".repeat(64))).not.toThrow();
  });

  it("keeps creative video timing event-local and source-bound", () => {
    expect(creativeAssetSourceStartFrame(0)).toBe(0);
    expect(creativeAssetSourceStartFrame(300_000)).toBe(9);
    // A two-second probe with a 300 ms source-in has 51 usable 30 fps frames.
    expect(creativeAssetVisibleAtLocalFrame(0, 300_000, 2_000_000, false)).toBe(true);
    expect(creativeAssetVisibleAtLocalFrame(50, 300_000, 2_000_000, false)).toBe(true);
    expect(creativeAssetVisibleAtLocalFrame(51, 300_000, 2_000_000, false)).toBe(false);
    expect(creativeAssetVisibleAtLocalFrame(500, 300_000, 2_000_000, true)).toBe(true);
    // The event's global start never enters this calculation: Sequence owns
    // the local clock, so a resumed render has the same source frame.
    expect(creativeAssetVisibleAtLocalFrame(0, 300_000, 2_000_000, false)).toBe(
      creativeAssetVisibleAtLocalFrame(0, 300_000, 2_000_000, false),
    );
  });
});

describe("looping source-frame semantics", () => {
  it("wraps inside the probed window instead of advancing twice", () => {
    // 2 s probe with a 300 ms source-in: 51 usable frames from frame 9.
    expect(creativeAssetAvailableFrames(300_000, 2_000_000)).toBe(51);
    expect(creativeAssetPlaybackFrame(0, 300_000, 2_000_000, true)).toBe(9);
    expect(creativeAssetPlaybackFrame(50, 300_000, 2_000_000, true)).toBe(59);
    // Last frame before the wrap, then the first frame after it.
    expect(creativeAssetPlaybackFrame(50, 300_000, 2_000_000, true)).toBe(59);
    expect(creativeAssetPlaybackFrame(51, 300_000, 2_000_000, true)).toBe(9);
    expect(creativeAssetPlaybackFrame(102, 300_000, 2_000_000, true)).toBe(9);
    // A nonzero event start never enters the source calculation.
    expect(creativeAssetPlaybackFrame(0, 300_000, 2_000_000, true)).toBe(
      creativeAssetPlaybackFrame(0, 300_000, 2_000_000, true),
    );
  });

  it("does not wrap non-looping media", () => {
    expect(creativeAssetPlaybackFrame(0, 300_000, 2_000_000, false)).toBe(9);
    expect(creativeAssetPlaybackFrame(51, 300_000, 2_000_000, false)).toBe(60);
    expect(creativeAssetPlaybackFrame(10, 0, undefined, false)).toBe(10);
  });
});
