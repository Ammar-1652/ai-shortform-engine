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


def _verified_instruction() -> DirectionDiagramInstruction:
    return _instruction(
        claims=[
            _claim(side="left", value=1_200_000, display="$1.2M"),
            _claim(side="right", value=900_000, display="$900K"),
        ]
    )


def test_grounded_diagram_needs_a_claim_for_each_side() -> None:
    with pytest.raises(MediaError, match="needs a claim for each side"):
        _diagrams(_option(_instruction()), require_grounded=True)


def test_grounded_diagram_refuses_an_unverified_claim() -> None:
    instruction = _verified_instruction()
    unverified = instruction.claims[0].model_copy(update={"verification": "unverified"})
    patched = instruction.model_copy(update={"claims": [unverified, instruction.claims[1]]})
    with pytest.raises(MediaError, match="not operator-verified: left"):
        _diagrams(_option(patched), require_grounded=True)


def test_grounded_diagram_with_verified_claims_builds_and_carries_them() -> None:
    events = _diagrams(_option(_verified_instruction()), require_grounded=True)
    assert [claim.side for claim in events[0].payload.claims] == ["left", "right"]
    assert {claim.verification for claim in events[0].payload.claims} == {"operator_verified"}


def test_legacy_route_still_accepts_a_direction_without_claims() -> None:
    events = _diagrams(_option(_instruction(claims=[])), require_grounded=False)
    assert events[0].payload.claims == []


def test_a_claim_bound_to_evidence_no_beat_uses_is_stale() -> None:
    instruction = _verified_instruction()
    option = _option(instruction)
    orphan = _evidence("evidence-2")
    beats = [beat.model_copy(update={"evidence_ids": ["evidence-1"]}) for beat in option.beats]
    stale_option = option.model_copy(update={"evidence": [*option.evidence, orphan], "beats": beats})
    # evidence-2 is carried by the direction but no beat cites it, so a claim bound to it is stale.
    stale_claim = instruction.claims[0].model_copy(update={"evidence_id": "evidence-2"})
    patched_instruction = instruction.model_copy(
        update={
            "source_evidence_ids": ["evidence-1", "evidence-2"],
            "claims": [stale_claim, instruction.claims[1]],
        }
    )
    stale_option = stale_option.model_copy(update={"diagram_instructions": [patched_instruction]})
    with pytest.raises(MediaError, match="stale"):
        _diagrams(stale_option, require_grounded=True)


def _plan_with_claims(claims: list[DirectionDiagramClaim]) -> object:
    from types import SimpleNamespace

    from clipforge.schemas.advanced import DiagramEvent, DiagramPayload

    payload = DiagramPayload(
        kind="number_comparison",
        left_label="before",
        right_label="after",
        left_value=1_200_000,
        right_value=900_000,
        left_display="$1.2M",
        right_display="$900K",
        claims=claims,
    )
    event = DiagramEvent(
        event_id="diagram-1",
        interval=OutputInterval(output_start_us=0, output_end_us=1_000_000),
        purpose=MotionPurpose.COMPARISON,
        component_id="number-comparison-v1",
        payload=payload,
        x=120,
        y=280,
        width=840,
        height=360,
    )
    return SimpleNamespace(diagrams=[event])


def test_qa_reports_an_unverified_claim() -> None:
    from clipforge.qa.technical import _diagram_claim_blocker

    plan = _plan_with_claims([_claim(verification="unverified")])
    selected = _option(_instruction())
    assert _diagram_claim_blocker(plan, selected) == "diagram_claim_unverified"


def test_qa_reports_a_claim_bound_to_evidence_the_direction_lost() -> None:
    from clipforge.qa.technical import _diagram_claim_blocker

    plan = _plan_with_claims([_claim()])
    selected = _option(_instruction()).model_copy(update={"evidence": []})
    assert _diagram_claim_blocker(plan, selected) == "diagram_claim_evidence_stale"


def test_qa_accepts_a_verified_claim_on_evidence_the_direction_carries() -> None:
    from clipforge.qa.technical import _diagram_claim_blocker

    plan = _plan_with_claims([_claim()])
    selected = _option(_instruction())
    assert _diagram_claim_blocker(plan, selected) is None


def test_qa_ignores_a_legacy_diagram_without_claims() -> None:
    from clipforge.qa.technical import _diagram_claim_blocker

    plan = _plan_with_claims([])
    selected = _option(_instruction())
    assert _diagram_claim_blocker(plan, selected) is None


def test_overlapping_diagram_instructions_are_refused_before_authorization() -> None:
    first = _verified_instruction()
    second = _verified_instruction().model_copy(
        update={
            "instruction_id": "diagram-2",
            "interval": OutputInterval(output_start_us=500_000, output_end_us=1_500_000),
        }
    )
    option = _option(first).model_copy(update={"diagram_instructions": [first, second]})
    with pytest.raises(MediaError, match="diagram instructions overlap"):
        _diagrams(option, require_grounded=True)


def test_adjacent_diagrams_do_not_overlap() -> None:
    first = _verified_instruction()
    second = _verified_instruction().model_copy(
        update={
            "instruction_id": "diagram-2",
            "interval": OutputInterval(output_start_us=1_000_000, output_end_us=2_000_000),
        }
    )
    option = _option(first).model_copy(update={"diagram_instructions": [first, second]})
    events = _diagrams(option, require_grounded=True)
    assert [event.event_id for event in events] == ["diagram-1", "diagram-2"]
