import { describe, expect, it } from "vitest";

import { CreativeLayoutError, cardPlaybackWindow } from "./creative-layout.js";

describe("sticky-grid card playback", () => {
  it("plays a card that starts at the graphic's own start for the whole graphic", () => {
    const window = cardPlaybackWindow({
      graphicStartFrame: 12,
      graphicEndFrame: 36,
      localStartFrame: 0,
      localEndFrameExclusive: null,
    });
    expect(window).toEqual({ startFrame: 12, durationFrames: 24 });
  });

  it("starts a late card at its own entrance, not at the graphic's start", () => {
    const early = cardPlaybackWindow({
      graphicStartFrame: 12,
      graphicEndFrame: 36,
      localStartFrame: 0,
      localEndFrameExclusive: 10,
    });
    const late = cardPlaybackWindow({
      graphicStartFrame: 12,
      graphicEndFrame: 36,
      localStartFrame: 8,
      localEndFrameExclusive: 20,
    });
    expect(early).toEqual({ startFrame: 12, durationFrames: 10 });
    expect(late).toEqual({ startFrame: 20, durationFrames: 12 });
    // The two cards are playing different parts of their own media at the same graphic frame.
    expect(late.startFrame).toBeGreaterThan(early.startFrame);
  });

  it("clamps a card window that runs past the graphic to the graphic's end", () => {
    const window = cardPlaybackWindow({
      graphicStartFrame: 0,
      graphicEndFrame: 24,
      localStartFrame: 18,
      localEndFrameExclusive: 60,
    });
    expect(window).toEqual({ startFrame: 18, durationFrames: 6 });
  });

  it("refuses a card that starts after the graphic has ended", () => {
    expect(() =>
      cardPlaybackWindow({
        graphicStartFrame: 0,
        graphicEndFrame: 24,
        localStartFrame: 24,
        localEndFrameExclusive: null,
      }),
    ).toThrow(CreativeLayoutError);
  });

  it("refuses a card window that holds no frames", () => {
    expect(() =>
      cardPlaybackWindow({
        graphicStartFrame: 0,
        graphicEndFrame: 24,
        localStartFrame: 10,
        localEndFrameExclusive: 10,
      }),
    ).toThrow(/holds no frames/);
  });

  it("refuses a negative or fractional card start", () => {
    expect(() =>
      cardPlaybackWindow({
        graphicStartFrame: 0,
        graphicEndFrame: 24,
        localStartFrame: -1,
        localEndFrameExclusive: null,
      }),
    ).toThrow(/non-negative integer/);
    expect(() =>
      cardPlaybackWindow({
        graphicStartFrame: 0,
        graphicEndFrame: 24,
        localStartFrame: 1.5,
        localEndFrameExclusive: null,
      }),
    ).toThrow(/non-negative integer/);
  });
});
