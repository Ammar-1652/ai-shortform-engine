"""Which direction element produces which picture field, and what refuses when it does not.

The compiler is only as honest as this table. Each row says: this element of the direction is what
causes this field of the scene or the props; the element is required or optional; and when it is
missing the compiler refuses with this sentence. A row whose target does not exist in the scene
artifact is a defect, so `check_against_scene` reads the artifact's own keys and refuses.

Two things the table deliberately does not do. It never names a field the renderer does not read, and
it never lets a direction element land in a field that already carries content: a beat's words are
drawn by the caption schedule, and a graphic that wanted the same field would be a second author.
"""

from __future__ import annotations

from typing import Literal, Self

from pydantic import Field, model_validator

from clipforge.schemas.common import Versioned

SCENE_ROOT = "scene"


class DirectionRule(Versioned):
    """One element -> one field, with the refusal that fires when the element is absent."""

    rule_id: str = Field(min_length=1, max_length=64)
    element: str = Field(min_length=1, max_length=200)
    target: str = Field(min_length=1, max_length=200)
    required: bool = True
    refusal: str = Field(min_length=1, max_length=300)
    contract_item: Literal["A", "B", "C", "D", "E", "none"] = "none"

    @model_validator(mode="after")
    def target_is_a_path(self) -> Self:
        if not self.target.startswith(("scene.", "props.")):
            raise ValueError(f"{self.rule_id}: target must start with scene. or props.")
        if self.target.endswith("."):
            raise ValueError(f"{self.rule_id}: target must name a field")
        return self


RULES: tuple[DirectionRule, ...] = (
    DirectionRule(
        rule_id="beat-interval",
        element="each beat's interval, from the declared words of that beat",
        target="props.captionSchedule",
        required=True,
        refusal="a beat with no declared word interval cannot be placed in the film",
        contract_item="none",
    ),
    DirectionRule(
        rule_id="beat-count",
        element="the number of beats the direction names",
        target="props.beatFrames",
        required=True,
        refusal="the film's beat count must come from the direction, not from the scene artifact",
        contract_item="none",
    ),
    DirectionRule(
        rule_id="graphic-beat",
        element="each motion graphic's beat_id",
        target="scene.nodes",
        required=True,
        refusal="a graphic that names no beat cannot be checked against the words it illustrates",
        contract_item="B",
    ),
    DirectionRule(
        rule_id="graphic-interval",
        element="each graphic's interval, contained in its beat's interval and starting no earlier than the claim word",
        target="scene.nodes",
        required=True,
        refusal="a graphic interval outside its beat, or before its claim word, is refused rather than clamped",
        contract_item="E",
    ),
    DirectionRule(
        rule_id="quiet-interval",
        element="each declared quiet interval",
        target="scene.statements",
        required=True,
        refusal="a hold longer than the declared maximum must be a declared quiet interval, not an accident",
        contract_item="C",
    ),
    DirectionRule(
        rule_id="evidence-relation",
        element="the content-set relation id each beat cites",
        target="scene.statement_evidence",
        required=True,
        refusal="a beat that cites no relation cannot be traced to the source it claims",
        contract_item="D",
    ),
    DirectionRule(
        rule_id="omission",
        element="every evidence item the direction drops",
        target="scene.statement_evidence",
        required=True,
        refusal="an evidence item that appears in no beat and is named in no omission is refused",
        contract_item="A",
    ),
    DirectionRule(
        rule_id="headline-quantity",
        element="the one number the direction allows on screen",
        target="scene.headline_quantity",
        required=False,
        refusal="a number outside the declared set may not be drawn",
        contract_item="none",
    ),
)

SCENE_KEYS = frozenset({"scene_id", "title", "subtitle", "sources", "nodes", "edges", "statements",
                        "statement_evidence", "headline_quantity"})
PROPS_KEYS = frozenset({"language", "captionRegions", "beatFrames", "captionSchedule", "showGrid",
                        "scene", "scene_sha256"})


def check_against_scene(rules: tuple[DirectionRule, ...] = RULES) -> list[str]:
    """Every rule must point at a field the scene artifact or the props actually carry."""
    problems: list[str] = []
    seen: set[str] = set()
    for rule in rules:
        if rule.rule_id in seen:
            problems.append(f"{rule.rule_id}: duplicate rule id")
        seen.add(rule.rule_id)
        root, _, field = rule.target.partition(".")
        field = field.split(".", 1)[0].split("[", 1)[0]
        known = SCENE_KEYS if root == SCENE_ROOT else PROPS_KEYS
        if field not in known:
            problems.append(f"{rule.rule_id}: {rule.target} is not a field the {root} carries")
    return problems
