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
  | "pictogram-motion"
  | "swiss-motion-fixture";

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
  /** The face this language's Latin text is drawn in, named as the box draws it.
   *
   *  These stacks used to open with "Archivo", "Inter", "Caveat" and "IBM Plex Mono", none of which
   *  is installed anywhere in this pipeline: every Latin label on every frame has been drawing in the
   *  fallback, and the declaration named faces that were never present. Naming the face that actually
   *  draws changes no pixel and makes the declaration checkable - `scripts/check_font_faces.mjs`
   *  fails when a declared family is not on the box. A real Archivo or Inter is a download and a
   *  decision, not a token edit. */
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
 * The quantity ink: the colour a measured value is drawn in, in every language, stated once.
 *
 * One identity, two lightnesses. The identity is that a value is drawn in the quantity ink and never
 * in a language's own accent; the lightness varies with the ground because one hex cannot serve both.
 * Same hue (24 degrees), two values, each clearing 4.5:1 on every ground it can land on:
 *   on light grounds  #602D0B  swiss 9.21, whiteboard 10.35, iso 9.76, pictogram 10.45
 *   on dark grounds   #EBAD84  dark-keynote 10.17, blueprint 5.88
 *
 * The dark ink was #E49058, which cleared blueprint by 0.07 (4.57 against 4.5) and was the binding
 * ground. Lightening it is free on contrast, so the limit is not contrast but distinctness: at
 * #EBAD84 it sits 32.8 ΔE from blueprint's gold signal and 26.2 from keynote's near-white ink, and
 * past that it stops reading as a colour of its own and starts reading as body text (at #F4D0B9 the
 * distance to keynote's ink is 23.1). #EBAD84 is the lightest value that keeps a real margin on
 * both: 1.38x the floor on blueprint, and a colour still distinguishable from the two inks and the
 * two signals it has to live beside.
 *
 * The light ink was #A2511A and the distinctness test rejected it: it sat 15 ΔE from iso's signal
 * #C4661F, so a value drawn in the quantity ink on iso would have read as iso's own accent, which is
 * the thing the two-ink decision exists to prevent. #602D0B is the same hue at a lightness that
 * keeps 37 ΔE from every ink and signal on a light ground, and it still clears 4.5:1 by a wide
 * margin (9.2:1 at the worst).
 *
 * The single hex this replaces, #CC6A22, was rejected: it topped out at 3.06:1 (swiss 3.06,
 * blueprint 3.07), which is the large-text threshold and only survives if every language is forced
 * to draw the value at display size. That is a composition rule invented to rescue a colour, not a
 * property of the design. tokens.test.ts keeps the 3.06 figure and asserts it is under 4.5, so it
 * cannot be re-proposed later as an improvement.
 */
export const QUANTITY_INK_ON_LIGHT = "#602D0B";
export const QUANTITY_INK_ON_DARK = "#EBAD84";
/** The hex that was rejected, kept for the test that says why. */
export const QUANTITY_INK_REJECTED = "#CC6A22";

export const TOKENS: Record<LanguageId, LanguageTokens> = {
  "swiss-motion": {
    surfaces: ["#EAE9E5", "#FFFFFF"],
    ink: "#111111",
    signal: "#E30613",
    quiet: "#9A9893",
    type: { display: 320, headline: 96, body: 44, note: 40 },
    fontLatin: '"Noto Sans", sans-serif',
    fontArabic: '"Noto Sans Arabic", "Noto Kufi Arabic", sans-serif',
    stroke: { hair: 1, rule: 3, heavy: 12 },
    radius: 0,
    dark: false,
  },
  // The fixture variant inherits swiss tokens unchanged: same palette, same type scale, same grid.
  "swiss-motion-fixture": {
    surfaces: ["#EAE9E5", "#FFFFFF"],
    ink: "#111111",
    signal: "#E30613",
    quiet: "#9A9893",
    type: { display: 320, headline: 96, body: 44, note: 40 },
    fontLatin: '"Noto Sans", sans-serif',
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
    type: { display: 210, headline: 84, body: 46, note: 40 },
    fontLatin: '"Liberation Sans", sans-serif',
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
    type: { display: 150, headline: 76, body: 42, note: 40 },
    fontLatin: '"Liberation Sans", sans-serif',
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
    type: { display: 190, headline: 88, body: 44, note: 40 },
    fontLatin: '"Liberation Sans", sans-serif',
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
    type: { display: 150, headline: 78, body: 40, note: 40 },
    fontLatin: '"DejaVu Sans Mono", monospace',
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
    type: { display: 210, headline: 92, body: 44, note: 40 },
    fontLatin: '"Liberation Sans", sans-serif',
    fontArabic: '"Noto Sans Arabic", sans-serif',
    stroke: { hair: 2, rule: 6, heavy: 18 },
    radius: 0,
    dark: false,
  },
};

/**
 * The quantity ink a language draws its values in, chosen by the ground under the value.
 *
 * The choice is made here rather than in each component so a component cannot pick the ink that
 * suits its composition: the value's colour follows the ground, and the two constants above are the
 * only values it can be. `tokens.test.ts` holds both floors and the distinctness, and this accessor
 * is what the six components call.
 */
export function quantityInk(language: LanguageId): string {
  const value = TOKENS[language];
  if (!value) throw new Error(`unknown visual language ${language}`);
  return value.dark ? QUANTITY_INK_ON_DARK : QUANTITY_INK_ON_LIGHT;
}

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

/** The widest empty strip each language has ever left between two of its own elements, in px.
 *
 *  A recorded baseline, not a design intent, in the same sense as `band_box_fill`: it is the widest
 *  strip the language has opened on a settled frame of the eighteen films, used as a ratchet so that a
 *  composition cannot open a wider one unnoticed. Read it that way. It cannot find a strip that is too
 *  wide today, only one that gets wider than the language has already drawn, and "iso 160" does not
 *  mean iso should have 160 px of air.
 *
 *  A void is a hole in the picture that a fill ratio cannot see. The first rule for it was a share of
 *  the band (10 percent), which is a number about the frame rather than about the composition: it never
 *  fired on an iso frame that held a 60 percent empty bottom third, and on 9 December it fired on iso's
 *  staircase step - 147 px between two stations, identical between every pair of stations, because four
 *  stations in a 1248 px band leave more air than five do. A share of the band cannot tell that apart
 *  from a missing station.
 *
 *  Every figure is the widest strip that language drew on a settled frame of the eighteen films of
 *  9 December, with the film and frame it came from, rounded up to the next 10 px:
 *
 *    swiss-motion      529  all three films, frames 568 / 800 / 965  -> 560
 *    iso-infographic   147  heat-pump, frame 792                      -> 160
 *    dark-keynote       97  all three films, frames 568 / 800 / 965   -> 110
 *    blueprint          91  spacing, frame 978                        -> 100
 *    pictogram-motion   78  gps, frame 533                            ->  90
 *    whiteboard         35  gps frame 581 and spacing frame 978       ->  40
 *
 *  Two of these are worth a second look rather than acceptance because the film did it. Swiss's 529 px
 *  is the same on all three films, which reads as structure rather than accident: the gap between its
 *  headline block and its statement rows. Swiss is not judged by this check at all (`sceneIsArtwork`
 *  excludes it, because a statement-row composition is not a drawing), so the number is recorded for
 *  completeness and its 529 px is a composition question, not a limit that passed. iso's 147 px is the
 *  step between four stations, which is the case the percentage rule could not read; it is the one
 *  language whose baseline was checked against a second scene (99 px on gps, 112 px on spacing) and
 *  shown to follow the station count.
 *
 *  A composition that opens a wider hole than its own design has ever opened is what a missing or
 *  misplaced element looks like, and that is what fires. The plant that keeps this honest: declare a
 *  limit below the strip the film draws and the film must fail, then restore it and the same film must
 *  pass. A number nobody can contradict is a comment. */
export const MAX_EMPTY_STRIP: Record<LanguageId, number> = {
  "swiss-motion": 560,
  whiteboard: 40,
  "iso-infographic": 160,
  "dark-keynote": 110,
  blueprint: 100,
  "pictogram-motion": 90,
  // The fixture variant is not measured by the eighteen-film pass; the limit is its own.
  "swiss-motion-fixture": 560,
};
