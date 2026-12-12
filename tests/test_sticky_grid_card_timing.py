"""Sticky-grid cards play their own media inside their own window."""

from __future__ import annotations

import hashlib

import pytest
from pydantic import ValidationError

from clipforge.schemas.advanced import (
    MotionGraphicAssetCard,
    MotionGraphicEvent,
    motion_graphic_geometry_digest,
)
from clipforge.schemas.editorial import MotionPurpose, OutputInterval
from clipforge.schemas.motion_catalog import MotionGraphicParameters


def _card(index: int, *, start: int, end: int | None) -> MotionGraphicAssetCard:
    return MotionGraphicAssetCard(
        card_id=f"card-{index}",
        asset_id=f"asset-graphic-{index}",
        source_evidence_ids=["evidence-1"],
        semantic_role="supporting frame",
        source_in_us=250_000,
        duration_us=1_000_000,
        loop=True,
        local_start_frame=start,
        local_end_frame_exclusive=end,
        content_sha256=hashlib.sha256(f"card-{index}".encode()).hexdigest(),
        license_record_id=f"license-{index}",
        license_status="licensed",
        media_type="video",
    )


def _event(cards: list[MotionGraphicAssetCard], *, frames: int = 24, grid_count: int = 3) -> MotionGraphicEvent:
    draft = _event_without_geometry(cards, frames=frames, grid_count=grid_count)
    digest = motion_graphic_geometry_digest(
        template=draft.template,
        recipe_id=draft.recipe_id or "",
        component_id=draft.component_id or "",
        interval=draft.interval,
        x=draft.x,
        y=draft.y,
        width=draft.width,
        height=draft.height,
        parameters=draft.parameters,
        safe_region_id="platform-resilient-portrait-v1",
        language=draft.language,
        asset_source_in_us=draft.asset_source_in_us,
        asset_duration_us=draft.asset_duration_us,
        asset_loop=draft.asset_loop,
        asset_cards=draft.asset_cards,
    )
    payload = draft.model_dump()
    payload["geometry_dependency_sha256"] = digest
    return MotionGraphicEvent.model_validate(payload)


def _event_without_geometry(
    cards: list[MotionGraphicAssetCard], *, frames: int = 24, grid_count: int = 3
) -> MotionGraphicEvent:
    return MotionGraphicEvent.model_construct(
        event_id="graphic-1",
        template="sticky_grid",
        component_id="motion-sticky-grid-v1",
        interval=OutputInterval(output_start_us=0, output_end_us=1_000_000),
        purpose=MotionPurpose.COMPARISON,
        source_evidence_ids=["evidence-1"],
        display_text="three frames",
        x=180,
        y=420,
        width=420,
        height=260,
        asset_id="asset-graphic-0",
        asset_media_type="video",
        recipe_id="motion-sticky-grid-v1",
        recipe_version="1.0.0",
        recipe_sha256="a" * 64,
        resolved_recipe_id="motion-sticky-grid-v1",
        resolved_component_id="motion-sticky-grid-v1",
        resolution_reason="primary_available",
        language="en-US",
        asset_duration_us=2_000_000,
        parameters=MotionGraphicParameters(
            parameter_set="sticky_grid", duration_frames=frames, grid_count=grid_count
        ),
        asset_cards=cards,
    )


def test_cards_with_windows_inside_the_graphic_are_accepted() -> None:
    event = _event([_card(0, start=0, end=10), _card(1, start=8, end=20), _card(2, start=12, end=None)])
    assert [card.local_start_frame for card in event.asset_cards] == [0, 8, 12]


def test_a_card_that_starts_after_the_graphic_ends_is_refused() -> None:
    with pytest.raises(ValidationError, match="past the 24-frame graphic"):
        _event([_card(0, start=24, end=None)])


def test_a_card_window_past_the_graphic_is_refused() -> None:
    with pytest.raises(ValidationError, match="outside the 24-frame graphic"):
        _event([_card(0, start=10, end=30)])


def test_an_empty_card_window_is_refused() -> None:
    with pytest.raises(ValidationError, match="local interval must be positive"):
        _event([_card(0, start=10, end=10)])


def test_more_card_assets_than_grid_cards_is_refused() -> None:
    cards = [_card(index, start=index, end=None) for index in range(4)]
    with pytest.raises(ValidationError, match="more card assets than the grid has cards"):
        _event(cards, grid_count=3)


def _binding(**overrides: object) -> object:
    from types import SimpleNamespace

    values: dict[str, object] = {
        "sha256": "c" * 64,
        "license_record_id": "license-1",
        "license_status": "licensed",
        "media_type": "video",
        "media_duration_us": 2_000_000,
    }
    values.update(overrides)
    return SimpleNamespace(**values)


def _graphic_with(cards: list[MotionGraphicAssetCard]) -> object:
    from types import SimpleNamespace

    return SimpleNamespace(asset_cards=cards)


def test_a_resolved_card_carries_its_content_and_license_evidence() -> None:
    from clipforge.hero.advanced_build import _enriched_cards

    card = _card(0, start=0, end=10)
    enriched = _enriched_cards(_graphic_with([card]), {"asset-graphic-0": _binding()})
    assert enriched[0].content_sha256 == "c" * 64
    assert enriched[0].license_record_id == "license-1"
    assert enriched[0].duration_us == 2_000_000


def test_an_unresolved_card_asset_is_refused_instead_of_falling_back() -> None:
    from clipforge.hero.advanced_build import MediaError, _enriched_cards

    with pytest.raises(MediaError, match="which was not resolved"):
        _enriched_cards(_graphic_with([_card(0, start=0, end=10)]), {})


def test_a_video_card_without_a_probed_duration_is_refused() -> None:
    from clipforge.hero.advanced_build import MediaError, _enriched_cards

    with pytest.raises(MediaError, match="without a probed duration"):
        _enriched_cards(
            _graphic_with([_card(0, start=0, end=10)]),
            {"asset-graphic-0": _binding(media_duration_us=None)},
        )


def test_a_card_source_in_past_the_media_duration_is_refused() -> None:
    from clipforge.hero.advanced_build import MediaError, _enriched_cards

    with pytest.raises(MediaError, match="source-in"):
        _enriched_cards(
            _graphic_with([_card(0, start=0, end=10)]),
            {"asset-graphic-0": _binding(media_duration_us=200_000)},
        )


def test_an_image_card_needs_no_probed_duration() -> None:
    from clipforge.hero.advanced_build import _enriched_cards

    card = _card(0, start=0, end=10).model_copy(update={"media_type": "image"})
    enriched = _enriched_cards(
        _graphic_with([card]), {"asset-graphic-0": _binding(media_type="image", media_duration_us=None)}
    )
    assert enriched[0].media_type == "image"
