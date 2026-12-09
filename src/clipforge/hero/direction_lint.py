"""Deterministic editorial direction lint before Advanced Hero planning."""

from __future__ import annotations

from collections.abc import Sequence

from clipforge.errors import MediaError
from clipforge.hero.claim_coverage import Claim, Repetition, RequiredClaims, Statement, coverage
from clipforge.hero.direction_service import validate_source_evidence
from clipforge.hero.treatment import treatment_fingerprint
from clipforge.hero.treatment_policy import evaluate_treatment_policy
from clipforge.schemas.direction import (
    DirectionDocument,
    DirectionLintFinding,
    DirectionLintReport,
    DirectionMotionGraphic,
)
from clipforge.schemas.hero import AlignedWord
from clipforge.schemas.time import TimeMapDocument


_CLAIM_SEVERITY = {
    "unintended_duplicate": "error",
    "contradictory_attribution": "error",
    "missing_required_claim": "error",
    "possible_duplicate": "warning",
    "declared_repetition": "info",
    "distinct_required_claims": "info",
    "intended_order": "info",
}


def claim_contract_findings(graphic: DirectionMotionGraphic) -> list[DirectionLintFinding]:
    """What one visual-language graphic promises to state, checked against what it states.

    The direction carries the claim in words. A claim that pointed at the scene would be checked
    against itself, and the placeholder fixtures whose beats say "point0 point1 point2" cannot produce
    a claim that survives this - which is the point of the check rather than a side effect of it.
    """
    if graphic.template != "visual_language":
        return []
    if graphic.claims is None:
        return [
            DirectionLintFinding(
                severity="error",
                code="claims_missing",
                message=(
                    f"{graphic.graphic_id}: a visual language graphic must declare the claims it states, in "
                    f"words, so its output can be checked against them"
                ),
            )
        ]
    scene_statements = (graphic.scene or {}).get("statements") or []
    rows = [
        Statement(source="scene", index=index, text=text, beat_id=f"statement-{index}")
        for index, text in enumerate(scene_statements)
    ]
    required = RequiredClaims(
        claims=tuple(
            Claim(
                claim_id=claim.claim_id,
                fact=claim.fact,
                evidence_id=claim.evidence_id,
                numbers=frozenset(claim.numbers),
            )
            for claim in graphic.claims.claims
        ),
        order=tuple(graphic.claims.order),
        repetitions=tuple(
            Repetition(claim_id=item.claim_id, purpose=item.purpose, reason=item.reason)
            for item in graphic.claims.repetitions
        ),
    )
    findings: list[DirectionLintFinding] = []
    for finding in coverage(required, rows):
        if finding.kind == "intended_order" and finding.detail.startswith("declared order kept"):
            continue
        findings.append(
            DirectionLintFinding(
                severity=_CLAIM_SEVERITY[finding.kind],
                code=f"claim_{finding.kind}",
                message=f"{graphic.graphic_id}: {finding.detail}",
            )
        )
    return findings


def lint_direction(
    document: DirectionDocument,
    *,
    direction_sha256: str,
    words: Sequence[AlignedWord],
    time_map: TimeMapDocument,
    scene_ids: set[str],
) -> DirectionLintReport:
    """Return lint findings without modifying the direction document."""
    findings: list[DirectionLintFinding] = []
    try:
        validate_source_evidence(document, words, time_map, scene_ids)
    except MediaError as exc:
        findings.append(
            DirectionLintFinding(
                severity="error",
                code="source_evidence_invalid",
                message=str(exc),
            )
        )
    selected = next(option for option in document.options if option.option_id == document.selected_option_id)
    if document.direction_recipe_version in {"direction-v3", "direction-v4"}:
        if (
            document.direction_recipe_version == "direction-v4"
            and selected.asset_placements
            and document.treatment_revision is None
        ):
            findings.append(
                DirectionLintFinding(
                    severity="error",
                    code="treatment_revision_missing",
                    message="direction-v4 asset placements require a persisted treatment revision",
                )
            )
        if document.treatment_fingerprint is None:
            findings.append(
                DirectionLintFinding(
                    severity="error",
                    code="treatment_fingerprint_missing",
                    message="treatment-aware direction must carry a treatment fingerprint",
                )
            )
        else:
            expected_treatment = treatment_fingerprint(selected)
            if document.treatment_fingerprint != expected_treatment:
                findings.append(
                    DirectionLintFinding(
                        severity="error",
                        code="treatment_fingerprint_stale",
                        message="direction treatment decisions are stale against the selected option",
                    )
                )
        if len(selected.treatment_decisions) != len(selected.beats):
            findings.append(
                DirectionLintFinding(
                    severity="error",
                    code="treatment_coverage_missing",
                    message="every selected hook/body/punch beat needs treatment decisions",
                )
            )
        for decision in selected.treatment_decisions:
            if decision.dependency_fingerprint != document.treatment_fingerprint:
                findings.append(
                    DirectionLintFinding(
                        severity="error",
                        code="treatment_decision_stale",
                        message=f"treatment decision is stale: {decision.beat_id}",
                    )
                )
            for layer in (
                decision.broll,
                decision.camera,
                decision.transition,
                decision.sfx,
                decision.motion_graphics,
            ):
                if layer.state == "needs_review":
                    findings.append(
                        DirectionLintFinding(
                            severity="error",
                            code="treatment_needs_review",
                            message=(
                                f"{layer.layer} treatment needs asset or operator review "
                                f"on beat {decision.beat_id}"
                            ),
                        )
                    )
        if document.direction_recipe_version in {"direction-v3", "direction-v4"}:
            try:
                from clipforge.editorial.presets import PresetCatalog, PresetCatalogError

                preset_id = document.preset_id or "clean_explainer"
                policy = PresetCatalog.load().find(preset_id).treatment_policy
                findings.extend(evaluate_treatment_policy(selected, policy))
            except PresetCatalogError as exc:
                findings.append(
                    DirectionLintFinding(
                        severity="error",
                        code="treatment_policy_invalid",
                        message=str(exc),
                    )
                )
    if document.motion_catalog_sha256 is not None or selected.motion_recipe_ids:
        try:
            from clipforge.editorial.motion_catalog import MotionCatalog, MotionCatalogError

            catalog = MotionCatalog.load()
            if document.motion_catalog_sha256 != catalog.fingerprint():
                findings.append(
                    DirectionLintFinding(
                        severity="error",
                        code="motion_catalog_stale",
                        message="direction is bound to a stale motion catalog",
                    )
                )
            for recipe_id in selected.motion_recipe_ids:
                recipe = catalog.find(recipe_id)
                if recipe.state != "approved":
                    findings.append(
                        DirectionLintFinding(
                            severity="error",
                            code="motion_recipe_not_approved",
                            message=f"motion recipe is not approved: {recipe_id}",
                        )
                    )
        except MotionCatalogError as exc:
            findings.append(
                DirectionLintFinding(severity="error", code="motion_catalog_invalid", message=str(exc))
            )
    layer_count = len(selected.motion_graphics) + len(selected.asset_placements)
    if layer_count > 4:
        findings.append(
            DirectionLintFinding(
                severity="error",
                code="effect_density_high",
                message="selected direction has more than four optional graphic or asset layers",
            )
        )
    elif layer_count == 0:
        findings.append(
            DirectionLintFinding(
                severity="info",
                code="optional_layers_omitted",
                message="direction uses captions and source picture without optional assets or graphics",
            )
        )
    if document.direction_recipe_version == "direction-v2" and not (
        selected.motion_graphics or selected.asset_placements or selected.camera_motion or selected.transitions
    ):
        findings.append(
            DirectionLintFinding(
                severity="error",
                code="direction_layers_missing",
                message=(
                    "clean direction requires at least one purposeful camera, graphic, "
                    "asset, or transition layer"
                ),
            )
        )
    if len(selected.camera_motion) > 4:
        findings.append(
            DirectionLintFinding(
                severity="error",
                code="camera_density_high",
                message="selected direction has more than four camera moves",
            )
        )
    if len(selected.transitions) > 3:
        findings.append(
            DirectionLintFinding(
                severity="error",
                code="transition_density_high",
                message="selected direction has more than three transitions",
            )
        )
    if (
        selected.context_line is not None
        and selected.context_line.interval.output_end_us != time_map.to_time_map().total_output_duration()
    ):
        findings.append(
            DirectionLintFinding(
                severity="error",
                code="context_line_not_full_duration",
                message="context line must cover the complete approved output",
            )
        )
    if selected.source_native_text_status == "unavailable":
        findings.append(
            DirectionLintFinding(
                severity="warning",
                code="source_native_text_unreviewed",
                message="source-native text was not reviewed; optional typography may need human inspection",
            )
        )
    for graphic in selected.motion_graphics:
        findings.extend(claim_contract_findings(graphic))
    unique_findings: list[DirectionLintFinding] = []
    seen_findings: set[tuple[str, str]] = set()
    for finding in findings:
        key = (finding.code, finding.message)
        if key not in seen_findings:
            seen_findings.add(key)
            unique_findings.append(finding)
    return DirectionLintReport(
        direction_id=document.direction_id,
        direction_sha256=direction_sha256,
        status="fail" if any(item.severity == "error" for item in unique_findings) else "pass",
        findings=unique_findings,
    )
