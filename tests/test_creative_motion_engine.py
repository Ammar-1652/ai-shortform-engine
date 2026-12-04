from __future__ import annotations

import pytest

from clipforge.editorial.motion_catalog import MotionCatalog
from clipforge.schemas.advanced import MotionGraphicEvent
from clipforge.schemas.editorial import MotionPurpose, OutputInterval
from clipforge.schemas.motion_catalog import MotionGraphicParameters


def _event(**overrides: object) -> MotionGraphicEvent:
    values: dict[str, object] = {
        "event_id": "graphic-1",
        "template": "kinetic_typography",
        "interval": OutputInterval(output_start_us=0, output_end_us=900_000),
        "purpose": MotionPurpose.KEY_PHRASE,
        "source_evidence_ids": ["evidence-1"],
        "display_text": "A grounded phrase",
        "x": 72,
        "y": 420,
        "width": 840,
        "height": 260,
        "recipe_id": "motion-kinetic-typography-v1",
        "recipe_version": "1.0.0",
        "recipe_sha256": "e" * 64,
        "component_id": "motion-kinetic-typography-v1",
        "parameters": MotionGraphicParameters(),
    }
    values.update(overrides)
    return MotionGraphicEvent.model_validate(values)


def test_motionforge_recipes_are_admitted_and_bound_to_local_components() -> None:
    catalog = MotionCatalog.load()
    assert len(catalog.document.recipes) == 24
    assert catalog.find("motion-kinetic-typography-v1").component_id == "motion-kinetic-typography-v1"
    assert catalog.find("motion-image-expansion-reveal-v1").fallback_component_id == (
        "motion-geometric-mask-reveal-v1"
    )
    assert catalog.find("motion-geometric-mask-reveal-v1").supports_rtl is True


def test_creative_motion_event_requires_complete_recipe_binding() -> None:
    event = _event()
    assert event.recipe_id == "motion-kinetic-typography-v1"
    assert event.parameters is not None

    with pytest.raises(ValueError, match="version, fingerprint, and component"):
        _event(recipe_version=None)


def test_asset_motion_event_requires_a_rights_bound_asset_reference() -> None:
    with pytest.raises(ValueError, match="bound graphic asset"):
        _event(template="image_reveal", component_id="motion-image-expansion-reveal-v1", asset_id=None)

    image = _event(
        template="image_reveal",
        component_id="motion-image-expansion-reveal-v1",
        recipe_id="motion-image-expansion-reveal-v1",
        asset_id="asset-graphic-1",
    )
    assert image.asset_id == "asset-graphic-1"


def test_unbound_parameters_are_rejected_for_legacy_graphics() -> None:
    with pytest.raises(ValueError, match="recipe fields require recipe_id"):
        MotionGraphicEvent.model_validate(
            {
                "event_id": "legacy-1",
                "template": "credit_card",
                "interval": {"output_start_us": 0, "output_end_us": 800_000},
                "purpose": "concept",
                "source_evidence_ids": ["evidence-1"],
                "display_text": "credit card",
                "x": 72,
                "y": 420,
                "width": 420,
                "height": 260,
                "parameters": {"variant": "velocity"},
            }
        )
