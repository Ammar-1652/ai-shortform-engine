/**
 * The mark means "built on a declared alignment of this audio". A film that cannot claim that must be
 * refused rather than quietly marked, so the guard is tested field by field.
 */

import { describe, expect, it } from "vitest";

import { VisualLanguage, type VisualLanguageProps } from "./VisualLanguageComposition.js";

const base = {
  language: "swiss-motion",
  scene: { title: "t", subtitle: "s", nodes: [], edges: [], statements: ["one"] },
} as unknown as VisualLanguageProps;

/** The guard is what is under test, so a deliberately incomplete slate is handed in as one. */
const slate = (value: object) => value as unknown as VisualLanguageProps["slate"];

const provenance = {
  label: "TEST FIXTURE - NOT SPEECH",
  declaredAlignmentId: "declared-round41-heatpump-synthetic-v1",
  audioSha256: "a".repeat(64),
  verificationSha256: "b".repeat(64),
};

describe("the slate mark", () => {
  it("is refused when it names no declared alignment", () => {
    const { declaredAlignmentId, ...rest } = provenance;
    expect(() => VisualLanguage({ ...base, slate: slate(rest) })).toThrow(/declared alignment/);
  });

  it("is refused when it names no audio", () => {
    const { audioSha256, ...rest } = provenance;
    expect(() => VisualLanguage({ ...base, slate: slate(rest) })).toThrow(/audioSha256/);
  });

  it("is refused when it names no verification", () => {
    const { verificationSha256, ...rest } = provenance;
    expect(() => VisualLanguage({ ...base, slate: slate(rest) })).toThrow(/verificationSha256/);
  });

  it("names every missing field rather than the first", () => {
    expect(() => VisualLanguage({ ...base, slate: slate({ label: "TEST FIXTURE - NOT SPEECH" }) })).toThrow(
      /declaredAlignmentId, audioSha256, verificationSha256/,
    );
  });
});
