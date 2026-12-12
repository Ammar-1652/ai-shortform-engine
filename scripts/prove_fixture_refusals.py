"""Fire every refusal the fixture build path can produce, by planting the thing each one exists to catch.

A proof film whose build refused nothing is a film whose build checked nothing, so this is not a
formality: each row below is a mutation of the real direction that must be refused, with the sentence
the contract produced. If a mutation compiles, the script exits non-zero and names the gate that has
gone quiet.
"""

from __future__ import annotations

import json
import sys
from copy import deepcopy
from pathlib import Path

from pydantic import ValidationError

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from clipforge.hero.declared_alignment import DeclaredAlignmentDocument  # noqa: E402
from clipforge.hero.fixture_compiler import compile_fixture_props  # noqa: E402
from clipforge.hero.fixture_direction import FixtureDirection  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
DIRECTION = ROOT / "configs" / "fixtures" / "round41-heatpump-direction-v1.json"
ALIGNMENT = Path("/tmp/probe/fixture41/round41-heatpump-synthetic-v1.declared-alignment.json")
SCENE = ROOT / "apps/renderer/src/languages/heatpump-scene.generated.json"
CONTENT = ROOT / "configs/editorial/visual-language-heatpump-v1.json"


def beat(direction, beat_id):
    return next(item for item in direction["beats"] if item["beat_id"] == beat_id)


# --- mutations: (rule id, what it plants, mutation, expected sentence fragment) -------------------
def m_quiet_over_speech(d):
    d["quiet_intervals"][0]["start_us"] = 20_000_000
    d["quiet_intervals"][0]["end_us"] = 21_000_000


def m_quiet_not_a_gap(d):
    # After the last word, so it cannot overlap speech: the point is that it is not a gap BETWEEN beats.
    d["quiet_intervals"][0]["start_us"] = 27_200_000
    d["quiet_intervals"][0]["end_us"] = 27_600_000


def m_display_reproduces_sentence(d):
    b = beat(d, "B2")
    b["display_mode"] = "sentence"
    b["display_number"] = ""


def m_comparison_one_value(d):
    b = beat(d, "B4")
    b["display_values"] = b["display_values"][:1]


def m_comparison_carries_sentence(d):
    beat(d, "B4")["display_number"] = "10% مقابل أكثر من 40% غاز"


def m_values_outside_comparison(d):
    beat(d, "B2")["display_values"] = [{"value": "3", "label": ""}, {"value": "5", "label": ""}]


def m_number_only_without_number(d):
    beat(d, "B3")["display_number"] = ""


def m_sentence_with_number(d):
    beat(d, "B5")["display_number"] = "60%"


def m_changed_relation_without_note(d):
    b = beat(d, "B3")
    b["relation_role"] = "counters_objection"
    b["relation_note"] = ""


def m_graphic_on_wrong_beat(d):
    beat(d, "B2")["graphic"]["beat_id"] = "B1"


def m_duplicate_beat_id(d):
    beat(d, "B5")["beat_id"] = "B4"


def m_beat_with_no_words(d):
    item = beat(d, "B2")
    item["beat_id"] = "B9"
    item["graphic"]["beat_id"] = "B9"


def m_span_gap(d):
    quote = d["quotes"][0]
    quote["spans"][0]["end_char"] = max(0, quote["spans"][0]["end_char"] - 3)


def m_span_overlap(d):
    quote = max(d["quotes"], key=lambda item: len(item["spans"]))
    quote["spans"][1]["start_char"] = quote["spans"][0]["start_char"] + 1


CASES = [
    ("quiet-overlaps-words", "a declared quiet laid over the words that are being spoken", m_quiet_over_speech,
     "cannot fall silent over speech"),
    ("quiet-not-between-beats", "a quiet at the very start of the film, which is not a gap between beats", m_quiet_not_a_gap,
     "not a gap between two beats"),
    ("display-reproduces-spoken-line", "B2 flipped to sentence, so the screen repeats the line that is heard", m_display_reproduces_sentence,
     "refuses display text that reproduces the spoken sentence"),
    ("comparison-needs-two-values", "a comparison with one side removed", m_comparison_one_value,
     "exactly two values"),
    ("comparison-is-not-a-sentence", "B4 carrying a sentence as well as its two values", m_comparison_carries_sentence,
     "two values, not a sentence"),
    ("values-only-in-a-comparison", "display_values on a beat that is not a comparison", m_values_outside_comparison,
     "only a comparison carries display_values"),
    ("number-only-needs-a-number", "a number_only beat with the number removed", m_number_only_without_number,
     "needs the number"),
    ("sentence-carries-no-number", "a sentence beat that also carries a number", m_sentence_with_number,
     "does not also carry a number"),
    ("changed-relation-needs-a-note", "a relation read differently with no note saying why", m_changed_relation_without_note,
     "must say why"),
    ("graphic-names-its-beat", "a graphic filed under a beat that is not its own", m_graphic_on_wrong_beat,
     "must name the beat it belongs to"),
    ("ids-are-unique", "two beats with the same id", m_duplicate_beat_id,
     "unique"),
    ("beat-has-words", "a beat id the alignment holds no words for", m_beat_with_no_words,
     "holds no words for this beat"),
    ("spans-have-no-gap", "a quote whose spans stop short of its own text", m_span_gap,
     "spans stop at"),
    ("spans-do-not-overlap", "a span starting inside the span before it", m_span_overlap,
     "overlaps the span before it"),
]


def main() -> int:
    # A fixture that is not on this box is a check that could not run, which is a third state and not a
    # failure: reporting it as exit 1 makes an environment fault read as a product that refuses nothing.
    if not ALIGNMENT.is_file():
        print(f"the built fixture {ALIGNMENT} is not on this box; run scripts/build_alignment_fixture.py", file=sys.stderr)
        return 3
    direction = json.loads(DIRECTION.read_text(encoding="utf-8"))
    alignment = DeclaredAlignmentDocument.model_validate_json(ALIGNMENT.read_text())
    base = json.loads(SCENE.read_text(encoding="utf-8"))["scene"]
    edges = json.loads(CONTENT.read_text(encoding="utf-8"))["edges"]

    honest, honest_problems = compile_fixture_props(FixtureDirection.model_validate(direction), alignment, base, edges)
    rows = []
    if honest_problems:
        rows.append(("build", "the pair as authored", "REFUSED", "; ".join(honest_problems)))
    else:
        rows.append(("build", "the pair as authored", "compiled", f"fingerprint {honest.fingerprint()[:16]}"))

    failures = []
    for rule_id, planted, mutate, expected in CASES:
        mutated = deepcopy(direction)
        mutate(mutated)
        try:
            props, problems = compile_fixture_props(FixtureDirection.model_validate(mutated), alignment, base, edges)
        except ValidationError as error:
            sentence = error.errors()[0]["msg"]
            fired = expected in sentence
            rows.append((rule_id, planted, "refused (schema)" if fired else "refused, other reason", sentence))
            if not fired:
                failures.append(f"{rule_id}: refused for the wrong reason: {sentence}")
            continue
        if props is not None:
            rows.append((rule_id, planted, "COMPILED, gate silent", ""))
            failures.append(f"{rule_id}: the mutation compiled; this refusal no longer bites")
            continue
        sentence = "; ".join(problems)
        fired = expected in sentence
        rows.append((rule_id, planted, "refused (compiler)" if fired else "refused, other reason", sentence))
        if not fired:
            failures.append(f"{rule_id}: refused for the wrong reason: {sentence}")

    width = max(len(r[0]) for r in rows)
    print("| rule | what was planted | result | the sentence it produced |")
    print("| --- | --- | --- | --- |")
    for rule_id, planted, result, sentence in rows:
        print(f"| `{rule_id}` | {planted} | {result} | {sentence} |")

    out = Path("/tmp/probe/film/refusals.json")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps([{"rule": r[0], "planted": r[1], "result": r[2], "sentence": r[3]} for r in rows],
                              ensure_ascii=False, indent=2) + "\n")
    print()
    print(f"{len(rows)} rows; {len(failures)} gates silent or wrong")
    for failure in failures:
        print(f"  FAILED {failure}")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
