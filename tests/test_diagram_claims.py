"""The diagram evidence chain: a printed number must be the authorised number."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from clipforge.hero.advanced_build import MediaError, _diagrams
from clipforge.schemas.claims import ClaimError, claim_display_agrees, display_magnitude
from clipforge.schemas.direction import (
    DirectionDiagramClaim,
    DirectionDiagramInstruction,
    DirectionEvidence,
    DirectionOption,
)
from clipforge.schemas.editorial import MotionPurpose, OutputInterval


def _evidence(evidence_id: str = "evidence-1") -> DirectionEvidence:
    return DirectionEvidence(
        evidence_id=evidence_id,
        source_word_ids=["word-1"],
        source_segment_ids=["segment-1"],
        source_text="the price is 1.2 million dollars",
        note="spoken price",
    )


def _claim(**overrides: object) -> DirectionDiagramClaim:
    payload: dict[str, object] = {
        "side": "left",
        "evidence_id": "evidence-1",
        "metric": "price",
        "value": 1_200_000,
        "unit": "USD",
        "display": "$1.2M",
        "verification": "operator_verified",
    }
    payload.update(overrides)
    return DirectionDiagramClaim(**payload)  # type: ignore[arg-type]


def _instruction(**overrides: object) -> DirectionDiagramInstruction:
    payload: dict[str, object] = {
        "instruction_id": "diagram-1",
        "left_label": "before",
        "right_label": "after",
        "left_value": 1_200_000,
        "right_value": 900_000,
        "left_display": "$1.2M",
        "right_display": "$900K",
        "interval": OutputInterval(output_start_us=0, output_end_us=1_000_000),
        "purpose": MotionPurpose.COMPARISON,
        "source_evidence_ids": ["evidence-1"],
        "claims": [_claim()],
    }
    payload.update(overrides)
    return DirectionDiagramInstruction(**payload)  # type: ignore[arg-type]


def _option(instruction: DirectionDiagramInstruction) -> DirectionOption:
    return DirectionOption(
        option_id="option-a",
        style_id="documentary-broll-v1",
        segment_order=["segment-1"],
        selection_score=0.9,
        selection_reason="closest to the spoken price",
        title="option a",
        beats=[
            {
                "beat_id": "beat-1",
                "kind": "hook",
                "purpose": "context",
                "source_segment_ids": ["segment-1"],
                "evidence_ids": ["evidence-1"],
            },
            {
                "beat_id": "beat-2",
                "kind": "body",
                "purpose": "contrast",
                "source_segment_ids": ["segment-1"],
                "evidence_ids": ["evidence-1"],
            },
            {
                "beat_id": "beat-3",
                "kind": "punch",
                "purpose": "payoff",
                "source_segment_ids": ["segment-1"],
                "evidence_ids": ["evidence-1"],
            },
        ],
        evidence=[_evidence()],
        diagram_instructions=[instruction],
    )


def test_display_parser_reads_scaled_and_plain_magnitudes() -> None:
    assert display_magnitude("$1.2M", "USD") == 1_200_000
    assert display_magnitude("12 million", "USD") == 12_000_000
    assert display_magnitude("1,200", "USD") == 1_200
    assert display_magnitude("900K USD", "USD") == 900_000


def test_display_parser_refuses_a_string_without_a_number() -> None:
    with pytest.raises(ClaimError, match="states no number"):
        display_magnitude("a lot", "USD")


def test_display_parser_refuses_two_numbers() -> None:
    with pytest.raises(ClaimError, match="more than one number"):
        display_magnitude("12 to 15", "USD")


def test_display_that_contradicts_its_value_is_refused() -> None:
    assert claim_display_agrees("$1.2M", 1_200_000, "USD") is True
    assert claim_display_agrees("$1.3M", 1_200_000, "USD") is False


def test_claim_with_an_inconsistent_display_is_rejected() -> None:
    with pytest.raises(ValidationError, match="does not state its value"):
        _claim(display="$2.4M")


def test_claim_value_must_match_the_instruction_value() -> None:
    with pytest.raises(ValidationError, match="disagrees with the left value"):
        _instruction(claims=[_claim(value=1_300_000, display="$1.3M")])


def test_claim_display_must_match_the_declared_display() -> None:
    with pytest.raises(ValidationError, match="disagrees with the declared left display"):
        _instruction(claims=[_claim(display="$1,200,000")])


def test_claim_cannot_cite_evidence_the_instruction_does_not_cite() -> None:
    with pytest.raises(ValidationError, match="evidence the instruction does not cite"):
        _instruction(claims=[_claim(evidence_id="evidence-9")])


def test_two_claims_for_one_side_are_refused() -> None:
    with pytest.raises(ValidationError, match="two claims for one side"):
        _instruction(claims=[_claim(), _claim(display="$1.2M")])


def test_claim_citing_evidence_the_direction_does_not_carry_is_refused_at_build_time() -> None:
    instruction = _instruction()
    option = _option(instruction)
    stray = _evidence("evidence-1").model_copy(update={"evidence_id": "evidence-2"})
    stray_option = option.model_copy(update={"evidence": [stray]})
    with pytest.raises(MediaError, match="diagram instruction cites evidence"):
        _diagrams(stray_option)


def test_claims_travel_into_the_plan_payload() -> None:
    events = _diagrams(_option(_instruction()))
    assert len(events) == 1
    claims = events[0].payload.claims
    assert [claim.side for claim in claims] == ["left"]
    assert claims[0].evidence_id == "evidence-1"
    assert claims[0].value == 1_200_000
    assert claims[0].unit == "USD"
    assert claims[0].verification == "operator_verified"


def test_a_payload_claim_that_disagrees_with_the_payload_is_refused() -> None:
    from clipforge.schemas.advanced import DiagramPayload

    with pytest.raises(ValidationError, match="disagrees with the left value"):
        DiagramPayload(
            kind="number_comparison",
            left_label="before",
            right_label="after",
            left_value=1_200_000,
            right_value=900_000,
            left_display="$1.2M",
            right_display="$900K",
            claims=[_claim(value=1_100_000, display="$1.1M")],
        )
