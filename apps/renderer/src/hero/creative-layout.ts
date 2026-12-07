export type StickyGridLayout = {
  count: number;
  axis: "x" | "y";
  gap: number;
  cardWidth: number;
  cardHeight: number;
  occupiedWidth: number;
  occupiedHeight: number;
  entryTravel: number;
  border: number;
  shadowExtent: number;
};

/**
 * Canonical bounded layout for StickyGrid. The same arithmetic is mirrored by
 * the Python geometry validator; changing it requires updating both contracts
 * and their digest/version tests.
 */
export function resolveStickyGridLayout(width: number, height: number, count = 3, gap = 24, axis: "x" | "y" = "x"): StickyGridLayout {
  const normalizedCount = Math.max(1, Math.min(4, Math.floor(count)));
  const normalizedGap = Math.max(0, Math.floor(gap));
  const cardWidth = axis === "x" ? Math.floor((width - normalizedGap * (normalizedCount - 1)) / normalizedCount) : width;
  const cardHeight = axis === "y" ? Math.floor((height - normalizedGap * (normalizedCount - 1)) / normalizedCount) : height;
  if (cardWidth < 80 || cardHeight < 80) throw new Error("sticky grid cards do not fit the declared region");
  const entryTravel = axis === "x" ? 52 : 42;
  const border = 2;
  const shadowExtent = 18;
  return { count: normalizedCount, axis, gap: normalizedGap, cardWidth, cardHeight, occupiedWidth: width + 2 * (entryTravel + border + shadowExtent), occupiedHeight: height + 2 * (entryTravel + border + shadowExtent), entryTravel, border, shadowExtent };
}
