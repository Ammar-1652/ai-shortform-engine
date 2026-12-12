/**
 * Draw a pinned emoji artwork as React elements.
 *
 * The generated module carries an element tree, not markup: the composition must never
 * inject HTML, and React refuses to treat a markup string as elements anyway. Each glyph
 * is converted once and memoised, because the same artwork repeats across frames.
 */
import { createElement, type ReactElement } from "react";

import type { EmojiGlyph, EmojiGlyphNode } from "./emoji-glyphs.generated.js";

const toElement = (node: EmojiGlyphNode, key: number): ReactElement =>
  createElement(
    node.tag,
    { key, ...node.props },
    node.children.length
      ? node.children.map((child, index) => toElement(child, index))
      : undefined,
  );

const cache = new WeakMap<EmojiGlyph, ReactElement>();

export const renderEmojiGlyph = (glyph: EmojiGlyph): ReactElement => {
  const cached = cache.get(glyph);
  if (cached) return cached;
  if (glyph.root.tag !== "svg") throw new Error("emoji artwork root must be svg");
  if (!glyph.root.props.viewBox) throw new Error("emoji artwork root must declare a viewBox");
  const element = toElement(glyph.root, 0);
  cache.set(glyph, element);
  return element;
};
