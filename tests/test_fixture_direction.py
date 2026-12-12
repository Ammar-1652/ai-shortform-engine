"""The direction's omissions, quiet intervals and interval rules must refuse, not describe."""

import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from clipforge.hero.declared_alignment import DeclaredAlignmentDocument
from clipforge.hero.fixture_direction import (
    FixtureDirection,
    check_direction,
    check_quiet_is_silent,
    edge_id,
)

ROOT = Path(__file__).resolve().parents[1]
DIRECTION = ROOT / "configs" / "fixtures" / "round41-heatpump-direction-v1.json"
CONTENT = ROOT / "configs" / "editorial" / "visual-language-heatpump-v1.json"
ALIGNMENT = Path("/tmp/probe/fixture41/round41-heatpump-synthetic-v1.declared-alignment.json")


needs_fixture = pytest.mark.skipif(
    not ALIGNMENT.exists(), reason="the built fixture is not on this box; run scripts/build_alignment_fixture.py"
)


@pytest.fixture()
def pieces():
    # The guard belongs inside the fixture as well as on the tests: a fixture that opens a missing file
    # errors every test that asks for it, and an error reads as a product failure in a gate summary while
    # a skip reads as what it is, a check that this box could not run.
    if not ALIGNMENT.exists():
        pytest.skip(f"the built fixture {ALIGNMENT} is not on this box; run scripts/build_alignment_fixture.py")
    direction = json.loads(DIRECTION.read_text(encoding="utf-8"))
    content = json.loads(CONTENT.read_text(encoding="utf-8"))
    alignment = DeclaredAlignmentDocument.model_validate(json.loads(ALIGNMENT.read_text(encoding="utf-8")))
    return direction, content, alignment


def _problems(direction, content, alignment):
    return check_direction(FixtureDirection.model_validate(direction), content, alignment)


@needs_fixture
def test_the_real_direction_passes_every_refusal_it_names(pieces):
    direction, content, alignment = pieces
    assert _problems(direction, content, alignment) == []


@needs_fixture
def test_the_real_quiet_holds_no_burst(pieces):
    """The 1.2 s after B3 is measured silence, not a spacing in the document."""
    import sys

    sys.path.insert(0, str(ROOT / "scripts"))
    from build_alignment_fixture import detect_bursts

    direction, _, alignment = pieces
    bursts = detect_bursts(
        {"audio": {"filename": "round41-heatpump-synthetic-v1.wav", "sample_rate": 44100}},
        ALIGNMENT.parent,
    )
    assert len(bursts) == len(alignment.words)
    problems, notes = check_quiet_is_silent(FixtureDirection.model_validate(direction), bursts, 1995)
    assert problems == []
    assert all("within the 1995 us detection window" in note for note in notes)


def test_a_burst_inside_a_declared_quiet_is_refused(pieces):
    direction, _, _ = pieces
    quiet = direction["quiet_intervals"][0]
    middle = (quiet["start_us"] + quiet["end_us"]) // 2
    problems, _ = check_quiet_is_silent(
        FixtureDirection.model_validate(direction), [(middle, middle + 100_000)], 1995
    )
    assert problems and "not silence" in problems[0]


def test_a_span_gap_is_refused(pieces):
    direction, content, alignment = pieces
    direction["quotes"][2]["spans"][0]["end_char"] -= 5
    with pytest.raises(ValidationError, match="are in no span"):
        FixtureDirection.model_validate(direction)


def test_overlapping_spans_are_refused(pieces):
    direction, content, alignment = pieces
    direction["quotes"][2]["spans"][0]["end_char"] += 5
    with pytest.raises(ValidationError, match="overlaps the span before it"):
        FixtureDirection.model_validate(direction)


def test_a_quote_the_content_set_does_not_hold_is_refused(pieces):
    direction, content, alignment = pieces
    direction["quotes"][0]["quoted_text"] = "heat pumps are twice as efficient as boilers, always"
    with pytest.raises(ValidationError):
        FixtureDirection.model_validate(direction)


def test_an_invented_quotation_of_a_held_source_is_refused(pieces):
    direction, content, alignment = pieces
    quote = direction["quotes"][0]
    quote["quoted_text"] = "are ten times more efficient than boilers"
    quote["spans"] = [{"span_id": "sp1", "start_char": 0, "end_char": len(quote["quoted_text"]), "cited_by_beat": "B2"}]
    problems = _problems(direction, content, alignment)
    assert any("may not invent a quotation" in problem for problem in problems)


def test_an_omission_without_a_span_is_refused(pieces):
    direction, content, alignment = pieces
    direction["omissions"][0].pop("quote_span_id")
    with pytest.raises(ValidationError):
        FixtureDirection.model_validate(direction)


def test_an_exclusion_is_not_span_checked_and_does_not_claim_to_be(pieces):
    """An exclusion is a choice made visible, not a claim about a text we hold."""
    direction, content, alignment = pieces
    direction["editorial_exclusions"].append(
        {
            "exclusion_id": "O9",
            "evidence_id": "s2",
            "not_said": "a clause that is not inside any quoted span",
            "reason": "the film does not say it",
            "decided_by": "codex",
        }
    )
    assert _problems(direction, content, alignment) == []
    held = {row["omission_id"] for row in direction["omissions"]}
    assert "O9" not in held, "an exclusion must not appear in the provable list"


def test_an_evidence_item_used_and_dropped_at_once_is_allowed(pieces):
    """O1 to O4 cite evidence the beats also cite; coverage is a union, so that is not a defect."""
    direction, content, alignment = pieces
    used = {evidence for beat in direction["beats"] for evidence in beat["evidence_ids"]}
    omitted = {omission["evidence_id"] for omission in direction["omissions"]}
    assert used & omitted, "the fixture no longer exercises the used-and-dropped case"


def test_a_source_the_content_set_holds_but_no_quote_covers_is_refused(pieces):
    direction, content, alignment = pieces
    content["sources"].extend(["a fourth source the direction quotes", "a fifth no quote covers"])
    problems = _problems(direction, content, alignment)
    assert any(problem.startswith("A: evidence s4") for problem in problems)


def test_a_span_dropped_by_an_omission_that_does_not_exist_is_refused(pieces):
    direction, content, alignment = pieces
    for quote in direction["quotes"]:
        for span in quote["spans"]:
            if span.get("omitted_by") == "O1":
                span["omitted_by"] = "O9"
    problems = _problems(direction, content, alignment)
    assert any("which is not an omission" in problem for problem in problems)


def test_a_relation_the_content_set_does_not_hold_is_refused(pieces):
    direction, content, alignment = pieces
    direction["beats"][2]["relation_ids"] = ["norway.share:counterexample"]
    problems = _problems(direction, content, alignment)
    assert any(problem.startswith("D: beat B3") for problem in problems)


def test_a_graphic_outside_its_beat_is_refused_not_clamped(pieces):
    direction, content, alignment = pieces
    direction["beats"][1]["graphic"]["end_us"] = 13_500_000
    problems = _problems(direction, content, alignment)
    assert any(problem.startswith("E: graphic g-b2-range") and "not contained" in problem for problem in problems)


def test_a_graphic_before_its_claim_word_is_refused(pieces):
    direction, content, alignment = pieces
    direction["beats"][1]["graphic"]["start_us"] = 5_920_000
    problems = _problems(direction, content, alignment)
    assert any("before the word" in problem for problem in problems)


def test_a_beat_reading_a_relation_differently_must_say_why(pieces):
    direction, content, alignment = pieces
    direction["beats"][2]["relation_note"] = ""
    with pytest.raises(ValidationError, match="must say why"):
        FixtureDirection.model_validate(direction)


def test_a_beat_citing_evidence_the_content_set_does_not_hold_is_refused(pieces):
    direction, content, alignment = pieces
    direction["beats"][0]["evidence_ids"] = ["s9"]
    problems = _problems(direction, content, alignment)
    assert any("which the content set does not hold" in problem for problem in problems)


def test_a_graphic_naming_another_beat_is_refused(pieces):
    direction, content, alignment = pieces
    direction["beats"][0]["graphic"]["beat_id"] = "B2"
    with pytest.raises(ValidationError, match="must name the beat it belongs to"):
        FixtureDirection.model_validate(direction)


def test_relation_ids_are_derived_from_what_the_relation_connects():
    edge = {"from": "norway", "to": "share", "relation": "supports"}
    assert edge_id(edge) == "norway.share:supports"
