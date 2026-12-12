/**
 * The legibility floor, applied to the type size a composition chooses rather than to the ink it draws.
 *
 * The floor is 40 px in the delivered 1080-wide frame, which is 14.4 nominal at 390. It used to be
 * consulted only where a box was declared, so the boxed and compact presentations were measured and the
 * full-frame composition was exempt by silence: the Swiss block's condition labels were drawn at 26 px,
 * 9.4 at 390, under half the floor, beside a numeral at 65.
 *
 * Two decisions this module encodes, both of them the owner's:
 *
 *  - It gates on NOMINAL TYPE SIZE, not on measured ink. An ink band varies with which glyphs happen to
 *    be on the line - an Arabic line with no descenders measures less than one with them at the same
 *    size - so gating on ink produces false alarms on some lines and false passes on others. Ink bands
 *    are still reported, as a diagnostic about how the frame looks, not as a contract about the type.
 *  - Exemptions are NAMED and nowhere else. The chapter numeral, hairlines, the red rule and decorative
 *    marks are not words. Anything else that is not a word is a review question rather than an implicit
 *    pass, which is the failure mode this replaces.
 */

/** No text a viewer must read renders below this many px in the delivered 1080-wide frame. */
export const READABLE_FLOOR_PX = 40;

/** What a frame is judged at as well as its own width: 40 px at 1080 is 14.4 here. */
export const PHONE_WIDTH_PX = 390;

/** The elements the floor does not govern, each because it is not a word. */
export const TYPE_EXEMPTIONS = [
  "chapter-numeral",
  "hairline",
  "red-rule",
  "decorative-mark",
] as const;

export type TypeExemption = (typeof TYPE_EXEMPTIONS)[number];

export type TypeRole = "display" | "headline" | "body" | "note";

export class TypeFloorViolation extends Error {
  constructor(
    readonly role: TypeRole,
    readonly size: number,
    readonly where: string,
  ) {
    super(
      `type floor: ${where} draws ${role} at ${size} px, under the ${READABLE_FLOOR_PX} px floor ` +
        `(${phonePx(READABLE_FLOOR_PX)} px at ${PHONE_WIDTH_PX}); raise the size, shorten the words, ` +
        `or name it as an exemption if it is not a word`,
    );
    this.name = "TypeFloorViolation";
  }
}

export function phonePx(px: number): number {
  return (px * PHONE_WIDTH_PX) / 1080;
}

/**
 * The size an element draws at, refused when it is under the floor and not exempt.
 *
 * This is the function a composition calls where it chooses a size. Returning the size rather than
 * asserting keeps it usable in an expression, so the choice and the check cannot be separated.
 */
export function readableSize(role: TypeRole, size: number, where: string, exemption?: TypeExemption): number {
  if (exemption !== undefined) return size;
  if (size < READABLE_FLOOR_PX) throw new TypeFloorViolation(role, size, where);
  return size;
}

/** Whether an element is under the floor, for a report that lists them instead of failing a render. */
export function underFloor(role: TypeRole, size: number, where: string): string | null {
  if (size >= READABLE_FLOOR_PX) return null;
  return `${where}: ${role} at ${size} px (${phonePx(size).toFixed(1)} px at ${PHONE_WIDTH_PX})`;
}
