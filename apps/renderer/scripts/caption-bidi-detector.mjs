/**
 * The caption detector: a number-with-percent is one token, and a token is one line.
 *
 * One home for it, because two copies of a detector is two answers. The live sweep and the pre-fix
 * fixture are both judged by this function: the sweep asks whether today's frames break a token, and
 * the fixture asks whether this detector still sees a break that is known to be there. A fixture
 * judged by a second implementation would prove that the second implementation works.
 *
 * The input is what the page measured: characters in DOM order, each with its own box top (`y`) and
 * height (`h`). Nothing here reads the text and guesses; a token's spread is the spread of the boxes
 * the renderer drew.
 */

/** Every number-with-percent in the drawn text, as [start, length] over the character list. */
export const TOKEN = /[\d\u0660-\u0669]+(?:[.,][\d\u0660-\u0669]+)?(?:\s*[-\u2013\u2014]\s*[\d\u0660-\u0669]+(?:[.,][\d\u0660-\u0669]+)?)?\s*[%\u066a]/g;

export function splits(characters) {
  const flat = characters.map((entry) => entry.char).join("");
  const found = [];
  for (const match of flat.matchAll(TOKEN)) {
    const from = match.index ?? 0;
    const indices = Array.from({ length: match[0].length }, (_, offset) => from + offset);
    const ys = indices.map((index) => characters[index]?.y).filter((y) => typeof y === "number");
    if (ys.length !== indices.length) continue;
    const spread = Math.max(...ys) - Math.min(...ys);
    if (spread > 3) found.push({ token: match[0].trim(), spread_px: spread, line_tops: [...new Set(ys)] });
  }
  // A line whose first drawn character is a percent sign: the sign left behind by a token that broke.
  const orphan = characters.some(
    (entry, index) =>
      index > 0 &&
      entry.y !== characters[index - 1].y &&
      entry.char.trim() === "%",
  )
    ? [{ token: "%", spread_px: 0, note: "percent at the start of a line" }]
    : [];
  return [...found, ...orphan];
}
