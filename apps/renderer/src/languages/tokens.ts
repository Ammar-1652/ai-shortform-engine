/**
 * Visual-language tokens: the palette, type scale and stroke weights that make each
 * upstream language look like itself. Values are read from the upstream STYLE.md files
 * (lemo-opuscar @ 439b98af) and are the only place colour or type is allowed to be decided.
 */

export type LanguageId =
  | "swiss-motion"
  | "whiteboard"
  | "iso-infographic"
  | "dark-keynote"
  | "blueprint"
  | "pictogram-motion";

export type LanguageTokens = {
  /** Page and surface colours, back to front. */
  surfaces: string[];
  /** Ink used for the primary text and lines. */
  ink: string;
  /** The one signal colour. Swiss allows exactly one; the others use it for emphasis. */
  signal: string;
  /** Secondary marks: hairlines, notes, dimmed elements. */
  quiet: string;
  /** Type scale in px at 1080x1920 portrait, largest first. */
  type: { display: number; headline: number; body: number; note: number };
  /** Font stacks. Latin first, Arabic fallback resolved by the renderer's staged fonts. */
  fontLatin: string;
  fontArabic: string;
  /** Stroke weights in px. */
  stroke: { hair: number; rule: number; heavy: number };
  /** Corner radius; 0 keeps the language rectilinear. */
  radius: number;
  /** Whether the language is light-on-dark. */
  dark: boolean;
};

/**
 * The one colour a measured value is drawn in, in every language, stated once.
 *
 * The six grounds bracket it: four light papers, a near-black keynote and blueprint's mid-blue.
 * A single colour has to sit between a luminance that clears the papers and one that clears
 * blueprint's #123A6B, and that window is narrow. #CC6A22 is the best single value in it and
 * measures 3.06:1 at its worst (swiss 3.06, blueprint 3.07, iso 3.24, whiteboard 3.44, pictogram
 * 3.47, dark-keynote 5.30). Three to one is the large-text threshold, so a value drawn at display
 * or headline size clears it and a value drawn at body size does not: where a language paints the
 * quantity at body size it needs a ground-side fix, not a different colour.
 *
 * tokens.test.ts holds those ratios, so a later edit to this colour or to a ground fails there
 * rather than in a film.
 */
export const QUANTITY_INK = "#CC6A22";

export const TOKENS: Record<LanguageId, LanguageTokens> = {
  "swiss-motion": {
    surfaces: ["#EAE9E5", "#FFFFFF"],
    ink: "#111111",
    signal: "#E30613",
    quiet: "#9A9893",
    type: { display: 320, headline: 96, body: 44, note: 26 },
    fontLatin: '"Archivo", "Inter", "Noto Sans", sans-serif',
    fontArabic: '"Noto Sans Arabic", "Noto Kufi Arabic", sans-serif',
    stroke: { hair: 1, rule: 3, heavy: 12 },
    radius: 0,
    dark: false,
  },
  whiteboard: {
    surfaces: ["#F7F6F2", "#FFFFFF"],
    ink: "#232323",
    signal: "#2F6FB0",
    quiet: "#8C8A84",
    type: { display: 210, headline: 84, body: 46, note: 28 },
    fontLatin: '"Caveat", "Archivo", sans-serif',
    fontArabic: '"Noto Naskh Arabic", "Noto Sans Arabic", sans-serif',
    stroke: { hair: 2, rule: 5, heavy: 14 },
    radius: 6,
    dark: false,
  },
  "iso-infographic": {
    surfaces: ["#F4EFE6", "#FFFFFF"],
    ink: "#2A2A28",
    signal: "#C4661F",
    quiet: "#A79E8E",
    type: { display: 150, headline: 76, body: 42, note: 26 },
    fontLatin: '"Archivo", "Inter", sans-serif',
    fontArabic: '"Noto Sans Arabic", sans-serif',
    stroke: { hair: 1, rule: 3, heavy: 8 },
    radius: 4,
    dark: false,
  },
  "dark-keynote": {
    surfaces: ["#0A0B0D", "#12141A"],
    ink: "#F4F6FA",
    signal: "#5B8CFF",
    quiet: "#5A6272",
    type: { display: 190, headline: 88, body: 44, note: 26 },
    fontLatin: '"Inter", "Archivo", sans-serif',
    fontArabic: '"Noto Sans Arabic", sans-serif',
    stroke: { hair: 1, rule: 2, heavy: 10 },
    radius: 18,
    dark: true,
  },
  blueprint: {
    surfaces: ["#123A6B", "#17457D"],
    ink: "#EAF1FA",
    signal: "#FFD166",
    quiet: "#8FB0D6",
    type: { display: 150, headline: 78, body: 40, note: 24 },
    fontLatin: '"IBM Plex Mono", "Archivo", monospace',
    fontArabic: '"Noto Kufi Arabic", sans-serif',
    stroke: { hair: 1, rule: 2, heavy: 6 },
    radius: 0,
    dark: true,
  },
  "pictogram-motion": {
    surfaces: ["#FFF6E8", "#FFFFFF"],
    ink: "#1C1C1C",
    signal: "#F5C518",
    quiet: "#B9B2A4",
    type: { display: 210, headline: 92, body: 44, note: 26 },
    fontLatin: '"Archivo", "Inter", sans-serif',
    fontArabic: '"Noto Sans Arabic", sans-serif',
    stroke: { hair: 2, rule: 6, heavy: 18 },
    radius: 0,
    dark: false,
  },
};

export function tokens(language: LanguageId): LanguageTokens {
  const value = TOKENS[language];
  if (!value) throw new Error(`unknown visual language ${language}`);
  return value;
}

/** Whether a string needs the Arabic stack. Kept explicit so mixed lines resolve per run. */
export function isArabic(text: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(text);
}

export function fontFor(language: LanguageId, text: string): string {
  const t = tokens(language);
  return isArabic(text) ? t.fontArabic : t.fontLatin;
}
