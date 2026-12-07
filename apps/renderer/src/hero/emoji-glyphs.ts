import { EMOJI_GLYPHS, type EmojiGlyph } from "./emoji-glyphs.generated.js";

const VARIATION_SELECTORS = /[\uFE0E\uFE0F]/gu;

/**
 * The pinned set is keyed by lowercase hex codepoints joined with underscores, which is
 * how the upstream artwork is named. Variation selectors are dropped first because the
 * artwork for U+2764 is the same whether or not the text carries U+FE0F.
 */
export function emojiSequenceKey(text: string): string {
  const cleaned = text.replace(VARIATION_SELECTORS, "").trim();
  return [...cleaned]
    .map((character) => (character.codePointAt(0) ?? 0).toString(16))
    .join("_");
}

export function resolveEmojiGlyph(text: string | null | undefined): EmojiGlyph | null {
  if (!text) return null;
  return EMOJI_GLYPHS[emojiSequenceKey(text)] ?? null;
}

export function supportedEmojiSequences(): string[] {
  return Object.keys(EMOJI_GLYPHS).sort();
}

/**
 * A render-time error, not a silent substitution: an emoji that is not in the pinned set
 * would paint a hollow box, and the amendment forbids that.
 */
export function requireEmojiGlyph(text: string, where: string): EmojiGlyph {
  const glyph = resolveEmojiGlyph(text);
  if (glyph) return glyph;
  throw new Error(
    `${where}: emoji "${text}" (${emojiSequenceKey(text)}) is not in the pinned emoji set; ` +
      `omit it at plan time or add the sequence to configs/emoji/noto-emoji.lock.json`,
  );
}
