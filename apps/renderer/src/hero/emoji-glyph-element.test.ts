import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EMOJI_GLYPHS } from "./emoji-glyphs.generated.js";
import { renderEmojiGlyph } from "./emoji-glyph-element.js";

describe("emoji artwork elements", () => {
  it("draws the pinned artwork as svg elements, not markup", () => {
    const glyph = EMOJI_GLYPHS["2728"];
    if (!glyph) throw new Error("pinned glyph 2728 is missing");
    const html = renderToStaticMarkup(renderEmojiGlyph(glyph));
    expect(html.startsWith("<svg")).toBe(true);
    expect(html).toContain('viewBox="0 0 128 128"');
    expect(html).toContain('width="100%"');
    expect((html.match(/<path/g) ?? []).length).toBeGreaterThan(0);
    expect(html).not.toContain("&lt;");
  });

  it("keeps every pinned glyph drawable and memoises it", () => {
    for (const [sequence, glyph] of Object.entries(EMOJI_GLYPHS)) {
      const element = renderEmojiGlyph(glyph);
      expect(element, sequence).toBe(renderEmojiGlyph(glyph));
      expect(element.type, sequence).toBe("svg");
    }
  });

  it("refuses a glyph whose root is not svg", () => {
    const broken = { viewBox: "0 0 1 1", root: { tag: "div", props: {}, children: [] } };
    expect(() => renderEmojiGlyph(broken)).toThrow(/root must be svg/);
  });
});
