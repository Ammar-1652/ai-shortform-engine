import { describe, expect, it } from "vitest";

import { EMOJI_GLYPHS } from "./emoji-glyphs.generated.js";
import {
  emojiSequenceKey,
  requireEmojiGlyph,
  resolveEmojiGlyph,
  supportedEmojiSequences,
} from "./emoji-glyphs.js";

const fromKey = (key: string) =>
  String.fromCodePoint(...key.split("_").map((part) => Number.parseInt(part, 16)));

describe("emoji glyph resolution", () => {
  it("resolves every pinned sequence from its own codepoints", () => {
    const sequences = supportedEmojiSequences();
    expect(sequences.length).toBe(Object.keys(EMOJI_GLYPHS).length);
    for (const key of sequences) {
      const glyph = resolveEmojiGlyph(fromKey(key));
      expect(glyph, key).not.toBeNull();
      expect(glyph?.markup).toContain("<svg");
      expect(glyph?.markup).toContain('width="100%"');
      expect(glyph?.viewBox).toBe("0 0 128 128");
    }
  });

  it("normalises variation selectors so the text form and the emoji form agree", () => {
    expect(emojiSequenceKey("\u2764\uFE0F")).toBe("2764");
    expect(resolveEmojiGlyph("\u2764\uFE0F")).toEqual(resolveEmojiGlyph("\u2764"));
  });

  it("resolves a ZWJ sequence and a skin-tone sequence, not their prefixes", () => {
    expect(resolveEmojiGlyph("\u2764\u200D\u{1F525}")?.viewBox).toBe("0 0 128 128");
    expect(emojiSequenceKey("\u2764\u200D\u{1F525}")).toBe("2764_200d_1f525");
    expect(emojiSequenceKey("\u{1F44D}\u{1F3FB}")).toBe("1f44d_1f3fb");
  });

  it("refuses an unpinned emoji with the sequence named instead of painting tofu", () => {
    expect(resolveEmojiGlyph("\u{1F984}")).toBeNull();
    expect(() => requireEmojiGlyph("\u{1F984}", "context line")).toThrow(/1f984/);
    expect(() => requireEmojiGlyph("\u{1F984}", "context line")).toThrow(/pinned emoji set/);
  });

  it("treats an empty or missing emoji as absent", () => {
    expect(resolveEmojiGlyph("")).toBeNull();
    expect(resolveEmojiGlyph(null)).toBeNull();
    expect(resolveEmojiGlyph(undefined)).toBeNull();
  });
});
