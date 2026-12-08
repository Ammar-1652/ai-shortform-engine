import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { CreativeLayoutError, resolveStickyGridLayout } from "./creative-layout.js";

type FixtureCase = {
  name: string;
  axis: "x" | "y";
  count: number;
  gapPx: number;
  width: number;
  height: number;
  rejects?: boolean;
  expected?: Record<string, unknown>;
};

const fixtures = JSON.parse(
  readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "creative-layout.fixtures.json"), "utf8"),
) as { cases: FixtureCase[] };

describe("sticky grid layout contract", () => {
  it("reproduces the shared cross-language fixtures", () => {
    expect(fixtures.cases.length).toBeGreaterThan(3);
    for (const fixture of fixtures.cases) {
      const input = {
        axis: fixture.axis,
        count: fixture.count,
        gapPx: fixture.gapPx,
        width: fixture.width,
        height: fixture.height,
      };
      if (fixture.rejects) {
        expect(() => resolveStickyGridLayout(input), fixture.name).toThrow(CreativeLayoutError);
        continue;
      }
      const layout = resolveStickyGridLayout(input);
      expect(
        {
          cardWidth: layout.cardWidth,
          cardHeight: layout.cardHeight,
          entryTravelPx: layout.entryTravelPx,
          cards: layout.cards,
          contentWidth: layout.contentWidth,
          contentHeight: layout.contentHeight,
          occupiedLeft: layout.occupiedLeft,
          occupiedTop: layout.occupiedTop,
          occupiedRight: layout.occupiedRight,
          occupiedBottom: layout.occupiedBottom,
        },
        fixture.name,
      ).toEqual(fixture.expected);
    }
  });

  it("reproduces the generated parity cases, including how it refuses", () => {
    const parity = JSON.parse(
      readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "creative-layout.parity.json"), "utf8"),
    ) as {
      cases: (FixtureCase & { rejects?: boolean; reason?: string })[];
    };
    expect(parity.cases.length).toBeGreaterThan(100);
    const reasonFor = (message: string): string => {
      if (message.startsWith("sticky grid axis")) return "axis";
      if (message.startsWith("sticky grid supports")) return "count";
      if (message.startsWith("sticky grid gap")) return "gap";
      if (message.startsWith("sticky grid box")) return "box";
      if (message.startsWith("sticky grid cards cannot fit")) return "cannot-fit";
      return "unknown";
    };
    let accepted = 0;
    let refused = 0;
    for (const fixture of parity.cases) {
      const input = {
        axis: fixture.axis,
        count: fixture.count,
        gapPx: fixture.gapPx,
        width: fixture.width,
        height: fixture.height,
      };
      if (fixture.rejects) {
        refused += 1;
        let message = "";
        try {
          resolveStickyGridLayout(input);
        } catch (error) {
          message = error instanceof CreativeLayoutError ? error.message : String(error);
        }
        expect(message, fixture.name).not.toBe("");
        expect(reasonFor(message), fixture.name).toBe(fixture.reason);
        continue;
      }
      accepted += 1;
      const layout = resolveStickyGridLayout(input);
      expect(
        {
          cardWidth: layout.cardWidth,
          cardHeight: layout.cardHeight,
          entryTravelPx: layout.entryTravelPx,
          cards: layout.cards,
          contentWidth: layout.contentWidth,
          contentHeight: layout.contentHeight,
          occupiedLeft: layout.occupiedLeft,
          occupiedTop: layout.occupiedTop,
          occupiedRight: layout.occupiedRight,
          occupiedBottom: layout.occupiedBottom,
        },
        fixture.name,
      ).toEqual(fixture.expected);
    }
    expect(accepted).toBeGreaterThan(50);
    expect(refused).toBeGreaterThan(20);
  });

  it("never lets a card exceed the declared box", () => {
    const layout = resolveStickyGridLayout({ axis: "x", count: 4, gapPx: 80, width: 700, height: 320 });
    for (const card of layout.cards) {
      expect(card.width).toBeGreaterThanOrEqual(96);
      expect(card.left + card.width).toBeLessThanOrEqual(700);
    }
  });

  it("rejects a grid that cannot hold its cards instead of clamping", () => {
    expect(() => resolveStickyGridLayout({ axis: "x", count: 4, gapPx: 80, width: 500, height: 300 })).toThrow(
      /cannot fit/,
    );
    expect(() => resolveStickyGridLayout({ axis: "y", count: 3, gapPx: 40, width: 300, height: 300 })).toThrow(
      /cannot fit/,
    );
  });
});
