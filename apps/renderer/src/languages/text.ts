/**
 * The first of these that actually says something.
 *
 * `a ?? b` looks like it does this and does not: `??` only falls through on null and undefined, so an
 * empty string - which is a perfectly ordinary value for a field a direction leaves blank - wins over
 * a real fallback and the board draws nothing where it had words. The same shape in the board's own
 * direction test set an Arabic line left to right with every glyph correct and the words in the wrong
 * order. Every place that chooses between text sources goes through this instead.
 */
export function firstText(...candidates: (string | null | undefined)[]): string {
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim().length > 0) return candidate;
  }
  return "";
}
