"""The rule table must point at fields that exist, and must name the contract items it serves."""

from clipforge.hero.direction_rules import RULES, check_against_scene


def test_every_rule_targets_a_field_the_scene_or_props_carry():
    assert check_against_scene() == []


def test_a_rule_pointing_at_a_field_that_does_not_exist_is_refused():
    from clipforge.hero.direction_rules import DirectionRule

    invented = DirectionRule(
        rule_id="invented",
        element="something the direction does not have",
        target="scene.storyboard",
        refusal="a field the scene does not carry",
    )
    problems = check_against_scene(RULES + (invented,))
    assert problems and "storyboard" in problems[0]


def test_a_rule_may_not_point_at_a_bare_root():
    import pytest
    from pydantic import ValidationError

    from clipforge.hero.direction_rules import DirectionRule

    with pytest.raises(ValidationError, match="must name a field"):
        DirectionRule(rule_id="bare", element="x", target="scene.", refusal="y")


def test_every_contract_item_the_direction_asked_for_has_a_rule():
    covered = {rule.contract_item for rule in RULES}
    assert {"A", "B", "C", "D", "E"} <= covered


def test_the_scene_field_the_rules_name_is_the_one_the_fixture_holds():
    import json
    from pathlib import Path

    artifact = json.loads(
        (Path(__file__).resolve().parents[1] / "apps/renderer/src/languages/heatpump-scene.generated.json").read_text(encoding="utf-8")
    )
    scene = artifact["scene"]
    for rule in RULES:
        root, _, field = rule.target.partition(".")
        if root != "scene":
            continue
        name = field.split(".", 1)[0].split("[", 1)[0]
        assert name in scene, f"{rule.rule_id} names scene.{name}, which the artifact does not hold"
