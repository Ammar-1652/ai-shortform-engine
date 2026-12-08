"""A visual-language direction owns its semantic scene, not just the language name.

Round 39 shipped fixed artwork with swapped text: the direction named a language and the renderer
drew the demo scene. These tests hold the scene inside the direction, bind it to its own digest, and
stop a multi-beat scene from passing a one-beat frame check.
"""

from __future__ import annotations

import hashlib
import json

import pytest
from pydantic import ValidationError

from clipforge.editorial.motion_catalog import MotionCatalog
from clipforge.schemas.direction import DirectionMotionGraphic
from clipforge.schemas.editorial import MotionPurpose, OutputInterval
from clipforge.schemas.motion_catalog import MotionGraphicParameters

SCENE = {
    "title": "GPS needs four satellites",
    "nodes": [
        {"id": "sat-1", "label": "satellite one", "role": "object"},
        {"id": "sat-2", "label": "satellite two", "role": "object"},
    ],
    "edges": [{"from": "sat-1", "to": "sat-2", "kind": "relation"}],
    "statements": ["Four satellites fix a position."],
}


def scene_digest(scene: dict) -> str:
    return hashlib.sha256(
        json.dumps(scene, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()


def graphic_fields(span_us: int = 4_000_000) -> dict:
    recipe = MotionCatalog.load().find("motion-visual-language-swiss-v1")
    return {
        "graphic_id": "visual-language-1",
        "template": "visual_language",
        "interval": OutputInterval(output_start_us=0, output_end_us=span_us),
        "source_evidence_ids": ["e-option-a-0"],
        "purpose": MotionPurpose.CONCEPT,
        "display_text": "GPS needs four satellites",
        "x": 72,
        "y": 900,
        "width": 840,
        "height": 520,
        "recipe_id": recipe.recipe_id,
        "recipe_version": recipe.recipe_version,
        "recipe_sha256": recipe.recipe_sha256,
        "component_id": recipe.component_id,
        "parameters": MotionGraphicParameters(
            parameter_set="visual_language", visual_language="swiss-motion", beat_frames=24
        ),
    }


def test_direction_carries_the_scene_it_authorized() -> None:
    graphic = DirectionMotionGraphic(
        **graphic_fields(),
        scene_id="gps-four-satellites",
        scene_sha256=scene_digest(SCENE),
        scene=SCENE,
    )
    assert graphic.scene is not None
    assert graphic.scene["nodes"][0]["label"] == "satellite one"
    assert graphic.scene_sha256 == scene_digest(graphic.scene)


def test_scene_digest_must_match_the_content() -> None:
    with pytest.raises(ValidationError, match="scene digest does not match"):
        DirectionMotionGraphic(
            **graphic_fields(),
            scene_id="gps-four-satellites",
            scene_sha256="0" * 64,
            scene=SCENE,
        )


def test_scene_fields_arrive_together() -> None:
    with pytest.raises(ValidationError, match="together"):
        DirectionMotionGraphic(**graphic_fields(), scene_id="gps-four-satellites")


def test_only_visual_language_graphics_carry_a_scene() -> None:
    recipe = MotionCatalog.load().find("motion-kinetic-typography-v1")
    fields = {
        "graphic_id": "kinetic-1",
        "template": "kinetic_typography",
        "interval": OutputInterval(output_start_us=0, output_end_us=4_000_000),
        "source_evidence_ids": ["e-option-a-0"],
        "purpose": MotionPurpose.CONCEPT,
        "display_text": "GPS needs four satellites",
        "x": 72,
        "y": 900,
        "width": 840,
        "height": 520,
        "recipe_id": recipe.recipe_id,
        "recipe_version": recipe.recipe_version,
        "recipe_sha256": recipe.recipe_sha256,
        "component_id": recipe.component_id,
        "parameters": MotionGraphicParameters(parameter_set="kinetic_typography", duration_frames=8, stagger_frames=1),
    }
    with pytest.raises(ValidationError, match="cannot carry a visual language scene"):
        DirectionMotionGraphic(
            **fields, scene_id="gps-four-satellites", scene_sha256=scene_digest(SCENE), scene=SCENE
        )


def test_every_beat_has_to_fit_the_authorized_interval() -> None:
    # Three beats at 24 frames plus the 30-frame tail need 102 frames; this interval holds 60.
    with pytest.raises(ValidationError, match="frames but has"):
        DirectionMotionGraphic(
            **graphic_fields(span_us=2_000_000),
            scene_id="gps-four-satellites",
            scene_sha256=scene_digest(SCENE),
            scene=SCENE,
        )
