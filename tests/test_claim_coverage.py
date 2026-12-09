"""The coverage check has to bite on the output it was written for, and stay quiet on the repair."""

from __future__ import annotations

import json
from pathlib import Path

from clipforge.hero.claim_coverage import Claim, Repetition, RequiredClaims, Statement, coverage, numbers_in

SCENE = Path("apps/renderer/src/languages/spacing-scene.generated.json")
BEFORE = Path("tests/fixtures/spacing-scene-before-repair.json")


def _rows(path: Path) -> list[Statement]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    scene = payload.get("scene", payload)
    return [Statement(source="scene", index=index, text=text) for index, text in enumerate(scene["statements"])]


def test_the_reported_defect_is_a_duplicate_in_the_rows_as_they_were() -> None:
    findings = coverage(RequiredClaims(claims=(), order=()), _rows(BEFORE))
    duplicates = [finding for finding in findings if finding.kind == "unintended_duplicate"]
    # The reported defect: 839 assessments across 317 experiments in two adjacent rows.
    reported = next(finding for finding in duplicates if "839" in finding.numbers and "317" in finding.numbers)
    assert reported.statements == ("scene[0]", "scene[1]")
    assert "no repetition is declared" in reported.detail


def test_one_figure_under_two_studies_is_a_contradictory_attribution() -> None:
    findings = coverage(RequiredClaims(claims=(), order=()), _rows(BEFORE))
    contradiction = [finding for finding in findings if finding.kind == "contradictory_attribution"]
    assert [finding.statements for finding in contradiction] == [("scene[0]", "scene[2]")]
    assert "one number cannot have two origins" in contradiction[0].detail
    # And it is not also reported as a duplicate or a possible duplicate.
    assert not [finding for finding in findings if finding.kind == "possible_duplicate"]


def test_a_prescription_is_not_a_duplicate_of_the_finding_it_draws_on() -> None:
    rows = [
        Statement(source="scene", index=0, text="وجد Cepeda أن الفجوة المثلى 20-40% من مدة التأجيل"),
        Statement(source="scene", index=1, text="وزّع المراجعات على 20-40% من مدة التأجيل"),
    ]
    findings = coverage(RequiredClaims(claims=(), order=()), rows)
    assert [finding.kind for finding in findings] == ["assertion_and_directive"]
    assert "not the same fact stated twice" in findings[0].detail


def test_the_repaired_scene_states_three_facts_and_no_duplicate() -> None:
    findings = coverage(RequiredClaims(claims=(), order=()), _rows(SCENE))
    assert [finding.kind for finding in findings] == []


def test_a_declared_repetition_is_not_a_defect() -> None:
    rows = [
        Statement(source="scene", index=0, text="839 assessments in 317 experiments"),
        Statement(source="scene", index=1, text="the forgetting curve is illustrative"),
        Statement(source="scene", index=2, text="839 assessments across 317 experiments, as the opening said"),
    ]
    claims = (
        Claim(claim_id="meta-analysis", fact="839 assessments in 317 experiments", evidence_id="e1", numbers=frozenset({"839", "317"})),
    )
    repetition = Repetition(claim_id="meta-analysis", purpose="later_payoff", reason="the opening states the scale, the payoff returns to it after the mechanism")
    findings = coverage(RequiredClaims(claims=claims, order=("meta-analysis",), repetitions=(repetition,)), rows)
    assert "declared_repetition" in [finding.kind for finding in findings]
    assert "unintended_duplicate" not in [finding.kind for finding in findings]


def test_a_missing_required_claim_is_reported() -> None:
    claims = (Claim(claim_id="ghost", fact="a fact the film never states", evidence_id="e9", numbers=frozenset({"9999"})),)
    findings = coverage(RequiredClaims(claims=claims, order=("ghost",)), _rows(SCENE))
    missing = [finding for finding in findings if finding.kind == "missing_required_claim"]
    assert len(missing) == 1
    assert "9999" in missing[0].detail


def test_order_is_compared_on_first_appearance() -> None:
    rows = [Statement(source="scene", index=0, text="11 ثم 22"), Statement(source="scene", index=1, text="33 ثم 44")]
    first = Claim(claim_id="a", fact="", evidence_id="e", numbers=frozenset({"33"}))
    second = Claim(claim_id="b", fact="", evidence_id="e", numbers=frozenset({"11"}))
    findings = coverage(RequiredClaims(claims=(first, second), order=("a", "b")), rows)
    order = [finding for finding in findings if finding.kind == "intended_order"][0]
    assert "declared order ['a', 'b']" in order.detail


def test_numbers_are_read_not_strings_matched() -> None:
    assert numbers_in("١٬٣٥٤ مشاركا") == {"1354"}
    assert numbers_in("1,354 participants") == {"1354"}
    assert numbers_in("الفجوة 20-40% من مدة التأجيل") == {"20", "40"}
