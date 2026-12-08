from __future__ import annotations

import pytest

from clipforge.editorial.motion_catalog import MotionCatalog, MotionCatalogError
from clipforge.errors import MediaError
from clipforge.hero.direction_service import validate_motion_recipe_bindings
from clipforge.schemas.advanced import MotionGraphicEvent, motion_graphic_geometry_digest
from clipforge.schemas.direction import DirectionAssetPlacement, DirectionMotionGraphic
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
        "x": 120,
        "y": 420,
        "width": 840,
        "height": 260,
        "recipe_id": "motion-kinetic-typography-v1",
        "recipe_version": "1.0.0",
        "recipe_sha256": "e" * 64,
        "resolved_recipe_id": "motion-kinetic-typography-v1",
        "resolved_component_id": "motion-kinetic-typography-v1",
        "resolution_reason": "primary_available",
        "component_id": "motion-kinetic-typography-v1",
        "parameters": MotionGraphicParameters(
            parameter_set="kinetic_typography",
            duration_frames=8,
            stagger_frames=1,
        ),
        "language": "en-US",
    }
    values.update(overrides)
    template = str(values["template"])
    if template in {"image_reveal", "mask_reveal"} and "parameters" not in overrides:
        values["parameters"] = MotionGraphicParameters(
            parameter_set=template,  # type: ignore[arg-type]
            duration_frames=12,
        )
    if template in {"image_reveal", "mask_reveal"}:
        values.setdefault("asset_media_type", "video")
        values.setdefault("asset_duration_us", 2_000_000)
    if values.get("recipe_id") is not None:
        values["resolved_recipe_id"] = values["recipe_id"]
        values["resolved_component_id"] = values["component_id"]
    if values.get("geometry_dependency_sha256") is None:
        values["geometry_dependency_sha256"] = motion_graphic_geometry_digest(
            template=str(values["template"]),
            recipe_id=str(values["recipe_id"]),
            component_id=str(values["component_id"]),
            interval=values["interval"],  # type: ignore[arg-type]
            x=int(values["x"]),
            y=int(values["y"]),
            width=int(values["width"]),
            height=int(values["height"]),
            parameters=values["parameters"],  # type: ignore[arg-type]
            safe_region_id="platform-resilient-portrait-v1",
            language="en-US",
            asset_source_in_us=int(values.get("asset_source_in_us", 0)),
            asset_duration_us=(
                int(values["asset_duration_us"]) if values.get("asset_duration_us") is not None else None
            ),
            asset_loop=bool(values.get("asset_loop", False)),
        )
    return MotionGraphicEvent.model_validate(values)


def test_motionforge_recipes_are_admitted_and_bound_to_local_components() -> None:
    catalog = MotionCatalog.load()
    assert len(catalog.document.recipes) == 32
    assert catalog.find("motion-kinetic-typography-v1").component_id == "motion-kinetic-typography-v1"
    assert catalog.find("motion-image-expansion-reveal-v1").fallback_component_id == (
        "motion-geometric-mask-reveal-v1"
    )
    assert catalog.find("motion-geometric-mask-reveal-v1").supports_rtl is True
    assert catalog.find("motion-text-stack-3d-v1").component_id == "motion-text-stack-3d-v1"
    visual_language = catalog.find("motion-visual-language-swiss-v1")
    assert visual_language.component_id == "motion-visual-language-swiss-v1"
    assert visual_language.purposes == ["concept"]
    for short, language in (
        ("whiteboard", "whiteboard"),
        ("iso", "iso-infographic"),
        ("keynote", "dark-keynote"),
        ("blueprint", "blueprint"),
        ("pictogram", "pictogram-motion"),
    ):
        recipe = catalog.find(f"motion-visual-language-{short}-v1")
        assert recipe.component_id == f"motion-visual-language-{short}-v1"
        assert [p.default_value for p in recipe.parameters if p.name == "visual_language"] == [language]
    assert catalog.find("motion-sticky-grid-v1").required_inputs == [
        "source_evidence_ids",
        "output_interval",
        "asset_id",
    ]


def test_fallback_is_fail_closed_before_authorization() -> None:
    catalog = MotionCatalog.load()
    assert catalog.resolve("motion-image-expansion-reveal-v1").component_id == (
        "motion-image-expansion-reveal-v1"
    )
    with pytest.raises(MotionCatalogError, match="fallback execution is deferred"):
        catalog.resolve(
            "motion-image-expansion-reveal-v1",
            unavailable_components={"motion-image-expansion-reveal-v1"},
        )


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


def test_dimensional_and_spatial_motion_events_have_closed_parameter_sets() -> None:
    text = _event(
        template="text_stack_3d",
        component_id="motion-text-stack-3d-v1",
        recipe_id="motion-text-stack-3d-v1",
        recipe_version="1.0.0",
        x=200,
        width=420,
        parameters=MotionGraphicParameters(
            parameter_set="text_stack_3d",
            depth_px=18,
            layer_count=4,
            perspective_permille=900,
            rotation_y_deg=8,
            duration_frames=16,
        ),
    )
    assert text.parameters is not None and text.parameters.parameter_set == "text_stack_3d"
    with pytest.raises(ValueError, match="unsupported"):
        MotionGraphicParameters(parameter_set="text_stack_3d", grid_count=4).validate_for_template(
            "text_stack_3d"
        )
    sticky = _event(
        template="sticky_grid",
        component_id="motion-sticky-grid-v1",
        recipe_id="motion-sticky-grid-v1",
        recipe_version="1.0.0",
        asset_id="asset-graphic-1",
        asset_media_type="image",
        x=180,
        width=420,
        parameters=MotionGraphicParameters(parameter_set="sticky_grid", grid_count=3, grid_axis="x"),
    )
    assert sticky.asset_id == "asset-graphic-1"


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


def test_direction_rejects_a_recipe_purpose_mismatch() -> None:
    from tests.test_direction import _document

    catalog = MotionCatalog.load()
    base = _document()
    selected = next(item for item in base.options if item.option_id == base.selected_option_id)
    recipe = catalog.find("motion-image-expansion-reveal-v1")
    graphic = DirectionMotionGraphic(
        graphic_id="graphic-purpose-mismatch",
        template="image_reveal",
        interval=OutputInterval(output_start_us=0, output_end_us=900_000),
        source_evidence_ids=["e-option-b-0"],
        purpose=MotionPurpose.KEY_PHRASE,
        display_text="The source",
        x=80,
        y=600,
        width=420,
        height=260,
        recipe_id=recipe.recipe_id,
        recipe_version=recipe.recipe_version,
        recipe_sha256=recipe.recipe_sha256,
        component_id=recipe.component_id,
        asset_id="graphic-asset-1",
        parameters=MotionGraphicParameters(duration_frames=12),
    )
    placement = DirectionAssetPlacement(
        placement_id="graphic-placement-1",
        asset_id="graphic-asset-1",
        kind="graphic",
        interval=graphic.interval,
        source_evidence_ids=["e-option-b-0"],
        purpose=MotionPurpose.VISUAL_REVEAL,
        relevance_note="The reviewed visual supports the source reveal.",
    )
    selected = selected.model_copy(
        update={
            "motion_graphics": [graphic],
            "asset_placements": [placement],
            "motion_recipe_ids": [recipe.recipe_id],
        }
    )
    document = base.model_copy(
        update={
            "options": [selected if item.option_id == selected.option_id else item for item in base.options],
            "motion_catalog_sha256": catalog.fingerprint(),
        }
    )
    with pytest.raises(MediaError, match="purpose"):
        validate_motion_recipe_bindings(document, language="en-US")


def test_component_parameter_contract_rejects_unsupported_fields() -> None:
    with pytest.raises(ValueError, match="unsupported for image_reveal"):
        MotionGraphicParameters(
            parameter_set="image_reveal",
            translate_px=20,
        ).validate_for_template("image_reveal")


def test_kinetic_envelope_rejects_a_phrase_that_cannot_finish() -> None:
    with pytest.raises(ValueError, match="does not fit its authorized interval"):
        _event(
            interval=OutputInterval(output_start_us=0, output_end_us=100_000),
            display_text="one two three four five six seven eight nine ten",
            parameters=MotionGraphicParameters(
                parameter_set="kinetic_typography",
                duration_frames=18,
                stagger_frames=3,
            ),
        )


def test_trajectory_validation_blocks_an_unsafe_thumbnail_start() -> None:
    with pytest.raises(ValueError, match="starting rectangle"):
        _event(
            template="image_reveal",
            component_id="motion-image-expansion-reveal-v1",
            recipe_id="motion-image-expansion-reveal-v1",
            asset_id="asset-graphic-1",
            parameters=MotionGraphicParameters(
                parameter_set="image_reveal",
                duration_frames=12,
                thumbnail_x=900,
                thumbnail_width=300,
            ),
        )


def test_geometry_identity_changes_with_effective_motion_parameters() -> None:
    base = _event().geometry_dependency_sha256
    changed = _event(
        parameters=MotionGraphicParameters(
            parameter_set="kinetic_typography",
            entry_direction="scale",
            accent_color="#FF0000",
            duration_frames=8,
            stagger_frames=1,
        )
    ).geometry_dependency_sha256
    assert base is not None and changed is not None and base != changed


def test_asset_binding_rejects_audio_as_a_graphic() -> None:
    from clipforge.schemas.advanced import AssetBinding

    with pytest.raises(ValueError, match="audio media"):
        AssetBinding(
            asset_id="asset-audio",
            project_id="project-1",
            kind="graphic",
            media_type="audio",
            sha256="a" * 64,
            license_record_id="license-1",
            license_status="owned",
            provenance_sha256="b" * 64,
            display_name="audio",
        )


def test_asset_source_in_cannot_be_after_declared_duration() -> None:
    with pytest.raises(ValueError, match="source-in must be before"):
        _event(
            template="image_reveal",
            component_id="motion-image-expansion-reveal-v1",
            recipe_id="motion-image-expansion-reveal-v1",
            asset_id="asset-graphic-1",
            asset_source_in_us=500_000,
            asset_duration_us=500_000,
            parameters=MotionGraphicParameters(parameter_set="image_reveal", duration_frames=12),
        )


def _shared_layout_fixtures() -> dict[str, object]:
    import json
    from pathlib import Path

    path = Path(__file__).resolve().parents[1] / "apps/renderer/src/hero/creative-layout.fixtures.json"
    return json.loads(path.read_text(encoding="utf-8"))


def test_sticky_grid_layout_matches_shared_renderer_fixtures() -> None:
    from clipforge.hero.creative_layout import CreativeLayoutError, resolve_sticky_grid_layout

    cases = _shared_layout_fixtures()["cases"]
    assert len(cases) >= 4
    for case in cases:
        kwargs = {
            "axis": case["axis"],
            "count": case["count"],
            "gap_px": case["gapPx"],
            "width": case["width"],
            "height": case["height"],
        }
        if case.get("rejects"):
            with pytest.raises(CreativeLayoutError, match="cannot fit"):
                resolve_sticky_grid_layout(**kwargs)
            continue
        layout = resolve_sticky_grid_layout(**kwargs)
        assert layout.card_width == case["expected"]["cardWidth"]
        assert layout.card_height == case["expected"]["cardHeight"]
        assert layout.entry_travel_px == case["expected"]["entryTravelPx"]
        assert [
            {"index": c.index, "left": c.left, "top": c.top, "width": c.width, "height": c.height}
            for c in layout.cards
        ] == case["expected"]["cards"]
        assert layout.occupied_left == case["expected"]["occupiedLeft"]
        assert layout.occupied_top == case["expected"]["occupiedTop"]
        assert layout.occupied_right == case["expected"]["occupiedRight"]
        assert layout.occupied_bottom == case["expected"]["occupiedBottom"]


def _parity_layout_cases() -> dict[str, object]:
    import json
    from pathlib import Path

    path = Path(__file__).resolve().parents[1] / "apps/renderer/src/hero/creative-layout.parity.json"
    return json.loads(path.read_text(encoding="utf-8"))


def _refusal_reason(message: str) -> str:
    if message.startswith("sticky grid axis"):
        return "axis"
    if message.startswith("sticky grid supports"):
        return "count"
    if message.startswith("sticky grid gap"):
        return "gap"
    if message.startswith("sticky grid box"):
        return "box"
    if message.startswith("sticky grid cards cannot fit"):
        return "cannot-fit"
    return "unknown"


def test_sticky_grid_layout_matches_generated_parity_cases() -> None:
    from clipforge.hero.creative_layout import CreativeLayoutError, resolve_sticky_grid_layout

    payload = _parity_layout_cases()
    cases = payload["cases"]
    assert len(cases) >= 100
    accepted = 0
    refused = 0
    for case in cases:
        kwargs = {
            "axis": case["axis"],
            "count": case["count"],
            "gap_px": case["gapPx"],
            "width": case["width"],
            "height": case["height"],
        }
        if case.get("rejects"):
            refused += 1
            with pytest.raises(CreativeLayoutError) as caught:
                resolve_sticky_grid_layout(**kwargs)
            assert _refusal_reason(str(caught.value)) == case["reason"], case["name"]
            continue
        accepted += 1
        layout = resolve_sticky_grid_layout(**kwargs)
        assert layout.card_width == case["expected"]["cardWidth"], case["name"]
        assert layout.card_height == case["expected"]["cardHeight"], case["name"]
        assert layout.entry_travel_px == case["expected"]["entryTravelPx"], case["name"]
        assert [
            {"index": c.index, "left": c.left, "top": c.top, "width": c.width, "height": c.height}
            for c in layout.cards
        ] == case["expected"]["cards"], case["name"]
        assert layout.content_width == case["expected"]["contentWidth"], case["name"]
        assert layout.content_height == case["expected"]["contentHeight"], case["name"]
        assert layout.occupied_left == case["expected"]["occupiedLeft"], case["name"]
        assert layout.occupied_top == case["expected"]["occupiedTop"], case["name"]
        assert layout.occupied_right == case["expected"]["occupiedRight"], case["name"]
        assert layout.occupied_bottom == case["expected"]["occupiedBottom"], case["name"]
    assert accepted > 50
    assert refused > 20


def test_generated_parity_file_is_current() -> None:
    import subprocess
    import sys
    from pathlib import Path

    root = Path(__file__).resolve().parents[1]
    result = subprocess.run(
        [sys.executable, "scripts/generate_layout_parity.py", "--check"],
        cwd=root,
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, result.stdout + result.stderr


def test_sticky_grid_cards_stay_inside_the_declared_box() -> None:
    from clipforge.hero.creative_layout import resolve_sticky_grid_layout

    layout = resolve_sticky_grid_layout(axis="x", count=4, gap_px=80, width=700, height=320)
    assert layout.card_width >= 96
    assert max(card.left + card.width for card in layout.cards) <= 700


def test_sticky_grid_occupied_bounds_include_entry_travel_and_shadow() -> None:
    from clipforge.schemas.advanced import motion_graphic_occupied_bounds

    left, top, right, bottom = motion_graphic_occupied_bounds(
        template="sticky_grid",
        x=180,
        y=760,
        width=420,
        height=300,
        parameters=MotionGraphicParameters(
            parameter_set="sticky_grid", grid_count=3, grid_gap_px=24, grid_axis="x"
        ),
        safe_region_id="platform-resilient-portrait-v1",
    )
    assert (left, top, right, bottom) == (180 - 32, 760 - 32, 180 + 504, 760 + 346)


def test_sticky_grid_that_cannot_fit_is_rejected_before_authorization() -> None:
    with pytest.raises(ValueError, match="cannot fit"):
        _event(
            template="sticky_grid",
            component_id="motion-sticky-grid-v1",
            recipe_id="motion-sticky-grid-v1",
            recipe_version="1.0.0",
            asset_id="asset-graphic-1",
            asset_media_type="image",
            x=180,
            y=760,
            width=500,
            height=300,
            parameters=MotionGraphicParameters(
                parameter_set="sticky_grid",
                grid_count=4,
                grid_gap_px=80,
                grid_axis="x",
            ),
        )


def test_text_stack_envelope_rejects_a_stack_that_cannot_settle() -> None:
    # 20 entrance frames + 2 read-hold + 6 exit inside a 24-frame interval: the
    # entrance and the exit overlap, so the stack never holds a settled frame.
    with pytest.raises(ValueError, match="text stack entrance does not fit"):
        _event(
            template="text_stack_3d",
            interval=OutputInterval(output_start_us=400_000, output_end_us=1_200_000),
            display_text="What does this moment reveal?",
            x=200,
            y=900,
            width=420,
            height=260,
            recipe_id="motion-text-stack-3d-v1",
            resolved_recipe_id="motion-text-stack-3d-v1",
            component_id="motion-text-stack-3d-v1",
            resolved_component_id="motion-text-stack-3d-v1",
            parameters=MotionGraphicParameters(
                parameter_set="text_stack_3d",
                duration_frames=20,
                layer_count=4,
                read_hold_frames=2,
                exit_frames=6,
            ),
        )


def test_text_stack_envelope_accepts_a_stack_that_settles_with_room_to_hold() -> None:
    event = _event(
        template="text_stack_3d",
        interval=OutputInterval(output_start_us=400_000, output_end_us=1_200_000),
        display_text="What does this moment reveal?",
        x=200,
        y=900,
        width=420,
        height=260,
        recipe_id="motion-text-stack-3d-v1",
        resolved_recipe_id="motion-text-stack-3d-v1",
        component_id="motion-text-stack-3d-v1",
        resolved_component_id="motion-text-stack-3d-v1",
        parameters=MotionGraphicParameters(
            parameter_set="text_stack_3d",
            duration_frames=8,
            layer_count=3,
            read_hold_frames=2,
            exit_frames=6,
        ),
    )
    assert event.template == "text_stack_3d"
