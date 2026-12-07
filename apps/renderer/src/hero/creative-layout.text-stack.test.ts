import { describe, expect, it } from "vitest";

import { CreativeLayoutError, resolveTextStackLayout } from "./creative-layout.js";

const base = {
  width: 920,
  height: 420,
  depthPx: 20,
  layerCount: 4,
  perspectivePermille: 900,
  rotationXDeg: 0,
  rotationYDeg: 0,
};

describe("resolveTextStackLayout", () => {
  it("insets the content box by the projected depth", () => {
    const layout = resolveTextStackLayout(base);
    expect(layout.maxOffsetPx).toBe(80);
    expect(layout.scale).toBeCloseTo(900 / 820, 6);
    expect(layout.contentWidth).toBeLessThan(base.width);
    expect(layout.contentHeight).toBeLessThan(base.height);
    expect(layout.occupiedLeft).toBeLessThan(0);
    expect(layout.occupiedRight).toBeGreaterThan(base.width);
  });

  it("rejects depth that reaches the perspective plane", () => {
    // The maxima the schema admits: 8 layers at 80px reach 640px into a 500px
    // perspective, so the back layers sit behind the camera and the projection
    // is unbounded. This is the configuration that painted 298px past the frame.
    expect(() =>
      resolveTextStackLayout({ ...base, depthPx: 80, layerCount: 8, perspectivePermille: 500 }),
    ).toThrow(CreativeLayoutError);
  });

  it("rejects a projection that cannot fit the declared rectangle", () => {
    expect(() =>
      resolveTextStackLayout({ ...base, width: 300, height: 120, rotationXDeg: 20, rotationYDeg: 20 }),
    ).toThrow(/cannot fit/);
  });

  it("reports an occupied extent wider than the declared rectangle", () => {
    const layout = resolveTextStackLayout({ ...base, depthPx: 10 });
    expect(layout.occupiedLeft).toBeLessThan(0);
    expect(layout.occupiedRight).toBeGreaterThan(base.width);
    expect(layout.occupiedBottom).toBeGreaterThan(base.height);
    expect(layout.contentWidth).toBeGreaterThan(0);
    expect(layout.contentHeight).toBeGreaterThan(0);
  });
});
