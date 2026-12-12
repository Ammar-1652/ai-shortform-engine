import { describe, it } from "vitest";
import { resolveTextStackLayout } from "./creative-layout.js";

// Probe, not an assertion suite: sweeps one parameter at a time through the real resolver the
// renderer runs, so the admitted maxima can be derived from measurements instead of taste.
const BOX = { width: 984, height: 420 };
const MEASURED = { width: 826, height: 156 };
const DEFAULTS = { depthPx: 18, layerCount: 4, perspectivePermille: 900, rotationXDeg: 0, rotationYDeg: 8 };

function fits(overrides: Partial<typeof DEFAULTS> = {}): string | true {
  try {
    resolveTextStackLayout({
      ...BOX,
      ...DEFAULTS,
      ...overrides,
      textLength: 36,
      maxFontSizePx: 105,
      measuredBlock: MEASURED,
    });
    return true;
  } catch (error) {
    return (error as Error).message;
  }
}

function sweep(name: keyof typeof DEFAULTS, from: number, to: number) {
  let largest: number | undefined;
  for (let value = from; value <= to; value += 1) {
    const result = fits({ [name]: value } as Partial<typeof DEFAULTS>);
    if (result === true) largest = value;
    else {
      console.log(`${name}=${value}: ${result}`);
      break;
    }
  }
  console.log(`${name}: largest accepted ${largest} of ${to}`);
}

describe("text stack limits probe", () => {
  it("sweeps each parameter through the real resolver", () => {
    console.log("reviewed defaults:", fits());
    sweep("depthPx", 18, 80);
    sweep("layerCount", 4, 8);
    sweep("perspectivePermille", 900, 1400);
    sweep("rotationXDeg", 0, 20);
    sweep("rotationYDeg", 8, 20);
  });
});
