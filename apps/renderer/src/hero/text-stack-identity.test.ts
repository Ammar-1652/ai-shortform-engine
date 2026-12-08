import { describe, expect, it } from "vitest";
import {
  TEXT_STACK_COMPONENT_VERSION,
  textStackMeasurementIdentity,
  textStackMeasurementIsCurrent,
  type TextStackMeasurementInputs,
} from "./creative-layout.js";

const base: TextStackMeasurementInputs = {
  text: "every seat at the table",
  fontFamily: "Inter",
  fontsReady: true,
  language: "en-US",
  direction: "ltr",
  contentWidth: 984,
  contentHeight: 300,
  depthPx: 18,
  layerCount: 4,
  perspectivePermille: 900,
  rotationXDeg: 0,
  rotationYDeg: 8,
  maxFontPx: 105,
};

const identity = (overrides: Partial<TextStackMeasurementInputs> = {}) =>
  textStackMeasurementIdentity({ ...base, ...overrides });

describe("text stack measurement identity", () => {
  it("names the component version it was taken with", () => {
    expect(identity()).toContain(TEXT_STACK_COMPONENT_VERSION);
  });

  it("is stable for the same text up to whitespace", () => {
    expect(identity({ text: "  every   seat at the table\n" })).toBe(identity());
  });

  it("changes with the actual text", () => {
    expect(identity({ text: "every seat at the table, twice" })).not.toBe(identity());
  });

  it("changes with the font identity", () => {
    expect(identity({ fontFamily: "Noto Sans Arabic" })).not.toBe(identity());
    expect(identity({ fontFamily: " inter " })).toBe(identity());
  });

  it("changes when the face was not ready", () => {
    expect(identity({ fontsReady: false })).not.toBe(identity());
  });

  it("changes with language and direction", () => {
    expect(identity({ language: "ar-EG" })).not.toBe(identity());
    expect(identity({ direction: "rtl" })).not.toBe(identity());
  });

  it("changes with the layout box", () => {
    expect(identity({ contentWidth: 1032 })).not.toBe(identity());
    expect(identity({ contentHeight: 420 })).not.toBe(identity());
  });

  it("changes with depth, perspective, rotation and size", () => {
    expect(identity({ depthPx: 24 })).not.toBe(identity());
    expect(identity({ perspectivePermille: 1200 })).not.toBe(identity());
    expect(identity({ rotationXDeg: 4 })).not.toBe(identity());
    expect(identity({ rotationYDeg: 0 })).not.toBe(identity());
    expect(identity({ maxFontPx: 96 })).not.toBe(identity());
    expect(identity({ layerCount: 6 })).not.toBe(identity());
  });

  it("refuses a measurement with nothing to measure", () => {
    expect(() => identity({ text: "   " })).toThrow(/actual text/);
    expect(() => identity({ fontFamily: "  " })).toThrow(/font identity/);
    expect(() => identity({ direction: "auto" as unknown as "ltr" })).toThrow(/ltr or rtl/);
  });

  it("treats a measurement as current only for its own identity", () => {
    const current = identity();
    expect(textStackMeasurementIsCurrent({ identity: current }, current)).toBe(true);
    expect(textStackMeasurementIsCurrent(undefined, current)).toBe(false);
    expect(textStackMeasurementIsCurrent({ identity: identity({ depthPx: 24 }) }, current)).toBe(false);
  });
});
