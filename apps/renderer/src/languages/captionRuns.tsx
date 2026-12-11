import type { ReactNode } from "react";

/**
 * The statement's prose as runs: every number isolated from bidi, and each one held together so the
 * line breaker cannot split it from its percent sign.
 *
 * One home for this. The caption is the one place a film prints a citation, and the spacing caption
 * - "about 20-40% of the delay for a week, falling to 5-10% for a year" - was drawn with the first
 * range moved to the wrong end of the sentence and the second percent sign orphaned on its own line.
 * Every language draws that sentence, so every language uses this.
 */
export function captionRuns(text: string, proseRuns: (value: string) => { text: string; nowrap: boolean }[]): ReactNode[] {
  return proseRuns(text).map((run, index) =>
    run.nowrap ? (
      <span key={`run-${index}`} style={{ whiteSpace: "nowrap" }}>
        {run.text}
      </span>
    ) : (
      <span key={`run-${index}`}>{run.text}</span>
    ),
  );
}
