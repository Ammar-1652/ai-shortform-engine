"""The lint has to refuse a visual-language graphic that does not say, in words, what it claims."""

from __future__ import annotations

import json
from pathlib import Path

from clipforge.hero.direction_lint import claim_contract_findings
from clipforge.schemas.direction import DirectionMotionGraphic

SCENE = Path("apps/renderer/src/languages/spacing-scene.generated.json")
CLAIMS = Path("configs/editorial/visual-language-spacing-v1.claims.json")


def _contract() -> dict:
    payload = json.loads(CLAIMS.read_text(encoding="utf-8"))
    return {
        "claims": payload["claims"],
        "order": payload["order"],
        "repetitions": payload.get("repetitions", []),
    }


def _scene() -> dict:
    payload = json.loads(SCENE.read_text(encoding="utf-8"))
    return payload.get("scene", payload)


def _graphic(**overrides) -> DirectionMotionGraphic:
    scene = _scene()
    base = {
        "graphic_id": "visual-language-swiss-1",
        "template": "visual_language",
        "interval": {"output_start_us": 0, "output_end_us": 8_000_000},
        "source_evidence_ids": ["evidence-1"],
        "purpose": "data",
        "display_text": "spacing",
        "presentation": "inset",
        "x": 72,
        "y": 645,
        "width": 840,
        "height": 400,
        "component_id": "motion-visual-language-swiss-v1",
        "recipe_id": "motion-visual-language-swiss-v1",
        "recipe_version": "1.0.0",
        "recipe_sha256": "0" * 64,
        "parameters": {"parameter_set": "visual_language"},
        "scene_id": scene["scene_id"],
        "scene_sha256": None,
        "scene": scene,
    }
    base.update(overrides)
    return DirectionMotionGraphic(**base)


def _with_digest(payload: dict) -> dict:
    import hashlib

    digest = hashlib.sha256(
        json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()
    return digest


def test_a_graphic_that_declares_no_claims_is_an_error() -> None:
    scene = _scene()
    graphic = _graphic(scene_sha256=_with_digest(scene))
    findings = claim_contract_findings(graphic)
    assert [finding.code for finding in findings] == ["claims_missing"]
    assert findings[0].severity == "error"


def test_the_placeholder_direction_fails_on_its_placeholder_claims() -> None:
    # The fixtures state "point0 point1 point2" as their words. A claim built from that cannot be found
    # in the scene, and the lint says so rather than passing a film whose words are untraceable.
    scene = _scene()
    graphic = _graphic(
        scene_sha256=_with_digest(scene),
        claims={
            "claims": [
                {"claim_id": "placeholder", "fact": "point0 point1 point2", "evidence_id": "evidence-1", "numbers": []}
            ],
            "order": ["placeholder"],
            "repetitions": [],
        },
    )
    findings = claim_contract_findings(graphic)
    assert [finding.code for finding in findings] == ["claim_missing_required_claim"]
    assert findings[0].severity == "error"


def test_the_repaired_scene_satisfies_its_declared_claims() -> None:
    scene = _scene()
    contract = _contract()
    graphic = _graphic(scene_sha256=_with_digest(scene), claims=contract)
    findings = claim_contract_findings(graphic)
    errors = [finding for finding in findings if finding.severity == "error"]
    assert errors == []
    # Every declared claim was found, and the declared order is the order the film states them in.
    assert {finding.code for finding in findings} == {"claim_distinct_required_claims"}
    assert len(findings) == 3


def test_a_graphic_whose_scene_contradicts_its_claims_is_an_error() -> None:
    scene = json.loads(json.dumps(_scene()))
    # The double attribution the film used to carry: the ratio stated under the 2006 review as well.
    scene["statements"] = [
        "سنة 1885 قاس إبنغهاوس النسيان: بعد ساعة يبقى نصف الجهد.",
        "تحليل 2006: 839 قياسا في 317 تجربة، والفجوة المثلى 20-40% من مدة التأجيل.",
        "وفي 2008: 1354 مشاركا، وأفضل فجوة نحو 20-40% من مدة التأجيل لأسبوع.",
    ]
    contract = _contract()
    graphic = _graphic(scene_sha256=_with_digest(scene), scene=scene, claims=contract)
    findings = claim_contract_findings(graphic)
    codes = {finding.code for finding in findings}
    assert "claim_contradictory_attribution" in codes
