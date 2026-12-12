/**
 * Refuse a scene whose value lines the advance table has not measured, before a single frame is drawn.
 *
 * THE REFUSAL HAS TO RUN OUTSIDE THE REACT TREE. The value line already refuses a string the table
 * does not carry (`assertAdvances` in ValueLine.tsx), and that refusal does not stop a film. Measured
 * on this box: a blueprint still whose quantity was changed to the numeral 2.5 - a numeral the table
 * has never measured - wrote a 48138-byte 1080x1920 PNG with every pixel transparent, `renderStill`
 * resolved, and no browser log or error was reported. The same frame with the published props is
 * opaque. A plain `throw` at the top of the composition behaves the same way, so no error boundary
 * or `cancelRender` inside the tree can be trusted to fail the render either: React unmounts the
 * tree, the page draws nothing, and the screenshot of nothing is reported as success.
 *
 * So the check runs where the renderer can see it - in the composition's `calculateMetadata`, in the
 * renderer's own process, before frame 0 - and it names the scene and the numeral.
 *
 * THE SET IT CHECKS IS THE TABLE'S OWN INVARIANT. Every measured numeral is present at every size in
 * the language's declared type scale, because the harvest draws each item at all four sizes; a new
 * numeral is present at none of them. So the rule is the table's, not a guess about which size a
 * component will draw at: a numeral is drawable only if the table carries it at the whole scale.
 */
import type { BoardBeat } from "./BoardBeats.js";
import { tokens, type LanguageId } from "./tokens.js";
import { advanceOf, type AdvanceRole } from "./ValueLine.js";
import { valueLine, type Scene, type SceneQuantity } from "./scene.js";

export type AdvanceGap = {
  role: AdvanceRole;
  /** The exact string the value line would draw, before any size is applied. */
  text: string;
  size: number;
  /** The quantity the string belongs to, so a refusal can say which fact it was. */
  metric: string;
};

/** A numeral as a person reads it: the isolate marks the value line wraps it in are bidi machinery,
 *  not part of the number, and they are invisible in a refusal. The table is still keyed by the exact
 *  drawn string; only the message is cleaned. */
function visible(text: string): string {
  return text.replace(/[\u2066\u2067\u2068\u2069]/g, "");
}

/** The sizes a language draws at: its declared scale, largest first. */
export function declaredSizes(language: LanguageId): number[] {
  const scale = tokens(language).type;
  // Deduped: blueprint's body and note are both 40, and a refusal that says "40, 40 px" reads like a
  // second missing size.
  return [...new Set([scale.display, scale.headline, scale.body, scale.note])];
}

/** Every (role, string, size) a scene's value lines need and the table does not carry. */
export function advanceGaps(language: LanguageId, scene: Scene): AdvanceGap[] {
  return scene.nodes.flatMap((node) => (node.quantity ? advanceGapsForQuantity(language, node.quantity) : []));
}

/** The gaps one quantity's value line would hit, at every size the language declares. */
export function advanceGapsForQuantity(language: LanguageId, quantity: SceneQuantity): AdvanceGap[] {
  const sizes = declaredSizes(language);
  const gaps: AdvanceGap[] = [];
  {
    const line = valueLine(quantity);
    const wanted: { role: AdvanceRole; text: string }[] = [];
    for (const row of line.rows) {
      wanted.push({ role: "numbers", text: row.number });
      if (line.unit) wanted.push({ role: "notes", text: line.unit });
      if (row.side) wanted.push({ role: "notes", text: row.side });
    }
    for (const { role, text } of wanted) {
      for (const size of sizes) {
        if (advanceOf(language, role, size, text) === undefined) {
          gaps.push({ role, text, size, metric: quantity.metric });
        }
      }
    }
  }
  return gaps;
}

/** The quantity the board builds for one side of a share pair, exactly as BoardBeats draws it.
 *
 *  The board is the second door into the same value line. Its quantities are not in the scene at all:
 *  BoardBeats builds each one from a beat's own `values[].value` string, so a scene check alone leaves
 *  the board able to draw a numeral the table has never measured - the same transparent frame, the
 *  same successful report. This is that door, checked at the same place and against the same table.
 */
export function boardQuantity(side: { value: string; label: string }): SceneQuantity {
  return { value: Number(side.value), metric: side.label, unit: side.label, unit_ar: side.label, scope: "", comparison: "" };
}

/** Every gap the board's own value lines would hit, per beat. */
export function boardAdvanceGaps(language: LanguageId, beats: BoardBeat[]): AdvanceGap[] {
  const gaps: AdvanceGap[] = [];
  for (const beat of beats) {
    for (const side of beat.values ?? []) {
      gaps.push(...advanceGapsForQuantity(language, boardQuantity(side)));
    }
  }
  return gaps;
}

/** Throw, naming the board and the numeral, when a beat's value line cannot be drawn from a measurement. */
export function assertBoardAdvances(language: LanguageId, boardId: string, beats: BoardBeat[]): void {
  const gaps = boardAdvanceGaps(language, beats);
  if (gaps.length === 0) return;
  throw new Error(refusalMessage(`board ${JSON.stringify(boardId)}`, language, gaps));
}

/** Throw, naming the scene and the numeral, when a value line cannot be drawn from a measurement. */
export function assertSceneAdvances(language: LanguageId, sceneId: string, scene: Scene): void {
  const gaps = advanceGaps(language, scene);
  if (gaps.length === 0) return;
  throw new Error(refusalMessage(`scene ${JSON.stringify(sceneId)}`, language, gaps));
}

/** The refusal as one sentence: what it was about, the numeral, the sizes, and what to do next. */
function refusalMessage(what: string, language: LanguageId, gaps: AdvanceGap[]): string {
  // One clause per string, with the sizes it is missing at, in the order the line draws them.
  const byText = new Map<string, AdvanceGap>();
  for (const gap of gaps) {
    const key = `${gap.role}\u0000${gap.text}`;
    const seen = byText.get(key);
    if (seen) continue;
    byText.set(key, gap);
  }
  const clauses = [...byText.values()].map((gap) => {
    const sizes = gaps.filter((other) => other.role === gap.role && other.text === gap.text).map((other) => other.size);
    const noun = gap.role === "numbers" ? "numeral" : "unit or side";
    return `${noun} ${JSON.stringify(visible(gap.text))} (${gap.metric}) at ${sizes.join(", ")} px`;
  });
  return (
    `${what}: the advance table for ${language} has not measured ` +
    `${clauses.join("; ")}. A value line drawn from a missing measurement draws nothing, and the ` +
    `frame it leaves behind is transparent while the render reports success, so the film refuses ` +
    `before its first frame. Regenerate the table with apps/renderer/scripts/measure-unit-advance.mjs.`
  );
}
