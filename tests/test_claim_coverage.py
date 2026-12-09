"""The coverage check has to bite on the output it was written for, before any content repair."""

from __future__ import annotations

import json
from pathlib import Path

from clipforge.hero.claim_coverage import Claim, Repetition, RequiredClaims, Statement, coverage, numbers_in

SCENE = Path("apps/renderer/src/languages/spacing-scene.generated.json")


def _statements() -> list[Statement]:
    payload = json.loads(SCENE.read_text(encoding="utf-8"))
    scene = payload.get("scene", payload)
    return [Statement(source="scene", index=index, text=text) for index, text in enumerate(scene["statements"])]


def test_the_spacing_scene_states_the_meta_analysis_fact_twice() -> None:
    findings = coverage(RequiredClaims(claims=(), order=()), _statements())
    duplicates = [finding for finding in findings if finding.kind == "unintended_duplicate"]
    # The reported defect: 839 assessments across 317 experiments in two adjacent rows.
    reported = next(
        finding for finding in duplicates if "839" in finding.numbers and "317" in finding.numbers
    )
    assert reported.statements == ("scene[0]", "scene[1]")
    assert set(reported.numbers) >= {"839", "317"}
    assert "no repetition is declared" in reported.detail


def test_the_gap_recommendation_is_also_stated_twice() -> None:
    findings = coverage(RequiredClaims(claims=(), order=()), _statements())
    duplicates = {finding.statements for finding in findings if finding.kind == "unintended_duplicate"}
    assert ("scene[0]", "scene[2]") in duplicates


def test_a_declared_repetition_is_not_a_defect() -> None:
    claims = (
        Claim(claim_id="meta-analysis", fact="839 assessments in 317 experiments", evidence_id="e1", numbers=frozenset({"839", "317", "2006"})),
    )
    repetition = Repetition(claim_id="meta-analysis", purpose="later_payoff", reason="the opening states the number, the payoff explains it")
    findings = coverage(RequiredClaims(claims=claims, order=("meta-analysis",), repetitions=(repetition,)), _statements())
    kinds = [finding.kind for finding in findings]
    assert "declared_repetition" in kinds
    assert "unintended_duplicate" not in [finding.kind for finding in findings if "839" in finding.numbers]


def test_a_missing_required_claim_is_reported() -> None:
    claims = (Claim(claim_id="ghost", fact="a fact the film never states", evidence_id="e9", numbers=frozenset({"9999"})),)
    findings = coverage(RequiredClaims(claims=claims, order=("ghost",)), _statements())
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
