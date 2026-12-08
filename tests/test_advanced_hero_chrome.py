"""Chrome proofs for the advanced Hero composition and review page."""

from __future__ import annotations

import hashlib
import json
import shutil
import subprocess
import threading
from copy import deepcopy
from datetime import UTC, datetime
from pathlib import Path

import pytest

from clipforge.editorial.motion_catalog import MotionCatalog
from clipforge.errors import MediaError
from clipforge.hero.advanced_service import (
    _context,
    default_advanced_profile,
    plan_advanced_candidate,
    render_advanced_drafts,
    select_advanced_backend,
)
from clipforge.hero.backend import FakeHeroRenderBackend
from clipforge.hero.direction_service import save_direction_brief
from clipforge.hero.motion_style import style_for_id
from clipforge.paths import find_repo_root
from clipforge.preview.backend import FakeRoughRenderBackend
from clipforge.preview.browser import resolve_browser
from clipforge.preview.isolation import run_remotion_script
from clipforge.review.hero_board import decision_context_for
from clipforge.review.server import open_review_server
from clipforge.review.service import (
    LOOPBACK_HOST,
    DecisionContext,
    record_decision,
    record_hero_decision,
    review_board,
)
from clipforge.schemas.advanced import MotionGraphicEvent, advanced_fingerprint, motion_graphic_geometry_digest
from clipforge.schemas.campaign import TarteelSpeechInterval, TarteelSpeechReview
from clipforge.schemas.direction import (
    DirectionAssetPlacement,
    DirectionBeat,
    DirectionCameraMotion,
    DirectionContextLine,
    DirectionDocument,
    DirectionEvidence,
    DirectionMotionGraphic,
    DirectionOption,
)
from clipforge.schemas.editorial import MotionPurpose, OutputInterval
from clipforge.schemas.motion_catalog import MotionGraphicAssetCard, MotionGraphicParameters
from clipforge.schemas.provenance import ArtifactProvenance
from tests.candidate_support import SOURCE_ID, segment
from tests.preview_support import mine, ready_stack, render, short_profile
from tests.test_advanced_hero import _register_asset
from tests.test_hero_review_browser import DebugPage
from tests.test_hero_service import CountingAligner, _hero

pytestmark = [pytest.mark.preview, pytest.mark.browser]
_PHRASE = "A credit card costs $12.50, Café 説明."
_ARABIC_PHRASE = "هل يستطيع الطفل إكمال الآية؟"


def _creative_template_key(value: str | None) -> str | None:
    """Map gallery variant labels to the admitted renderer template."""
    return {
        "kinetic_typography_expressive": "kinetic_typography",
        "image_reveal_product": "image_reveal",
        "image_reveal_video": "image_reveal",
        "mask_reveal_ellipse": "mask_reveal",
        "mask_reveal_rounded": "mask_reveal",
    }.get(value, value)


def _persist_clean_direction(
    fixture,
    candidate_id: str,
    broll_id: str,
    sfx_id: str,
    creative_template: str | None = None,
    card_assets: tuple[str, str] | None = None,
    second_stack: bool = False,
    max_stack: bool = False,
) -> None:
    """Create the same typed brief an operator would hand to the CLI."""
    template_key = _creative_template_key(creative_template)
    context = _context(fixture.database, SOURCE_ID, candidate_id, fixture.work)
    words = list(context.alignment.words)
    assert len(words) >= 3
    groups = [words[:1], words[1:-1], words[-1:]]
    segment_order = [segment.segment_id for segment in context.hero_plan.edit_plan.time_map.segments]
    options: list[DirectionOption] = []
    styles = ("editorial-clean-v1", "kinetic-caption-v1", "premium-minimal-v1")
    output_duration_us = context.hero_plan.edit_plan.time_map.to_time_map().total_output_duration()
    for option_index, (option_id, style_id) in enumerate(
        zip(("option-a", "option-b", "option-c"), styles, strict=True)
    ):
        evidence: list[DirectionEvidence] = []
        beats: list[DirectionBeat] = []
        for beat_index, (kind, purpose, group) in enumerate(
            zip(("hook", "body", "punch"), ("context", "contrast", "payoff"), groups, strict=True)
        ):
            evidence_id = f"{option_id}-evidence-{beat_index}"
            evidence.append(
                DirectionEvidence(
                    evidence_id=evidence_id,
                    source_word_ids=[word.word_id for word in group],
                    source_segment_ids=segment_order,
                    source_text="".join(word.text for word in group),
                    note="Copied from the forced alignment.",
                )
            )
            beats.append(
                DirectionBeat(
                    beat_id=f"{option_id}-{kind}",
                    kind=kind,  # type: ignore[arg-type]
                    purpose=purpose,  # type: ignore[arg-type]
                    source_segment_ids=segment_order,
                    evidence_ids=[evidence_id],
                    display_text="".join(word.text for word in group).strip(),
                )
            )
        placements = [
            DirectionAssetPlacement(
                placement_id=f"{option_id}-broll",
                asset_id=broll_id,
                kind="graphic",
                interval=OutputInterval(
                    output_start_us=groups[0][0].output_start_us,
                    output_end_us=groups[0][-1].output_end_us,
                ),
                source_evidence_ids=[evidence[0].evidence_id],
                purpose=MotionPurpose.CONCEPT,
                relevance_note="The concept opening insert illustrates the exact opening phrase.",
                asset_tags=["concept"],
            ),
            DirectionAssetPlacement(
                placement_id=f"{option_id}-sfx",
                asset_id=sfx_id,
                kind="audio",
                interval=OutputInterval(
                    output_start_us=groups[0][0].output_start_us,
                    output_end_us=groups[0][-1].output_end_us,
                ),
                source_in_us=0,
                source_evidence_ids=[evidence[0].evidence_id],
                purpose=MotionPurpose.KEY_PHRASE,
                relevance_note="A restrained accent marks the source-grounded opening emphasis.",
                gain_db=-12,
            ),
        ]
        if template_key in {"kinetic_typography", "text_stack_3d"}:
            # Keep the region free so the decoded proof can isolate the
            # typography component instead of inheriting a full-frame insert.
            placements = [placements[1]]
        graphics = []
        camera_motion = []
        recipe_ids = ["motion-hook-card-v1"]
        if option_id == "option-b":
            graphic_evidence = DirectionEvidence(
                evidence_id=f"{option_id}-credit-card-evidence",
                source_word_ids=[word.word_id for word in words],
                source_segment_ids=segment_order,
                source_text="".join(word.text for word in words),
                note="The exact spoken phrase names a credit card.",
            )
            evidence.append(graphic_evidence)
            if template_key is None:
                graphics.append(
                    DirectionMotionGraphic(
                        graphic_id=f"{option_id}-credit-card",
                        template="credit_card",
                        interval=OutputInterval(output_start_us=400_000, output_end_us=1_100_000),
                        source_evidence_ids=[graphic_evidence.evidence_id],
                        purpose=MotionPurpose.NUMBER,
                        display_text=graphic_evidence.source_text,
                        x=80,
                        y=900,
                        width=420,
                        height=260,
                    )
                )
            else:
                catalog = MotionCatalog.load()
                recipe_id = {
                    "kinetic_typography": "motion-kinetic-typography-v1",
                    "image_reveal": "motion-image-expansion-reveal-v1",
                    "mask_reveal": "motion-geometric-mask-reveal-v1",
                    "text_stack_3d": "motion-text-stack-3d-v1",
                    "sticky_grid": "motion-sticky-grid-v1",
                }[template_key]
                recipe = catalog.find(recipe_id)
                recipe_ids = [recipe_id]
                graphics.append(
                    DirectionMotionGraphic(
                        graphic_id=f"{option_id}-{creative_template}",
                        template=template_key,  # type: ignore[arg-type]
                        interval=OutputInterval(output_start_us=400_000, output_end_us=1_200_000),
                        source_evidence_ids=[graphic_evidence.evidence_id],
                        purpose=(
                            MotionPurpose.KEY_PHRASE
                            if template_key in {"kinetic_typography", "text_stack_3d"}
                            else MotionPurpose.VISUAL_REVEAL
                        ),
                        display_text=graphic_evidence.source_text,
                        x=48
                        if template_key == "text_stack_3d"
                        else 180
                        if template_key == "sticky_grid"
                        else 120,
                        y=(600 if max_stack else 600) if template_key == "text_stack_3d" else 900,
                        width=984 if template_key == "text_stack_3d" else 420,
                        height=(420 if max_stack else 420) if template_key == "text_stack_3d" else 260,
                        recipe_id=recipe_id,
                        recipe_version=recipe.recipe_version,
                        recipe_sha256=recipe.recipe_sha256,
                        component_id=recipe.component_id,  # type: ignore[arg-type]
                        asset_id=broll_id
                        if template_key in {"image_reveal", "mask_reveal", "sticky_grid"}
                        else None,
                        asset_source_in_us=300_000
                        if template_key in {"image_reveal", "mask_reveal", "sticky_grid"}
                        else 0,
                        asset_loop=creative_template == "image_reveal_video",
                        parameters=(
                            MotionGraphicParameters(
                                parameter_set="kinetic_typography",
                                variant="velocity"
                                if creative_template == "kinetic_typography_expressive"
                                else "reveal",
                                entry_direction="scale"
                                if creative_template == "kinetic_typography_expressive"
                                else "up",
                                accent_color="#FF9F68"
                                if creative_template == "kinetic_typography_expressive"
                                else None,
                                duration_frames=8,
                                stagger_frames=1,
                            )
                            if template_key == "kinetic_typography"
                            else MotionGraphicParameters(
                                parameter_set="text_stack_3d",
                                depth_px=20 if max_stack else 18,
                                layer_count=8 if max_stack else 4,
                                perspective_permille=1400 if max_stack else 900,
                                rotation_x_deg=-20 if max_stack else 0,
                                rotation_y_deg=20 if max_stack else 8,
                                duration_frames=12,
                            )
                            if template_key == "text_stack_3d"
                            else MotionGraphicParameters(
                                parameter_set="mask_reveal",
                                duration_frames=12,
                                mask_shape=(
                                    "ellipse"
                                    if creative_template == "mask_reveal_ellipse"
                                    else "rounded_rect"
                                    if creative_template == "mask_reveal_rounded"
                                    else "circle"
                                ),
                                mask_origin_x_permille=720
                                if creative_template == "mask_reveal_rounded"
                                else 500,
                                mask_origin_y_permille=360
                                if creative_template == "mask_reveal_rounded"
                                else 500,
                            )
                            if template_key == "mask_reveal"
                            else (
                                MotionGraphicParameters(
                                    parameter_set="sticky_grid",
                                    duration_frames=12,
                                    grid_count=2 if card_assets else 3,
                                    grid_gap_px=18,
                                    grid_axis="x",
                                )
                                if template_key == "sticky_grid"
                                else MotionGraphicParameters(
                                    parameter_set="image_reveal",
                                    duration_frames=12,
                                    asset_fit="contain"
                                    if creative_template == "image_reveal_product"
                                    else "cover",
                                    thumbnail_width=220 if creative_template == "image_reveal_product" else 300,
                                    thumbnail_height=180
                                    if creative_template == "image_reveal_product"
                                    else 220,
                                )
                            )
                        ),
                        asset_cards=(
                            [
                                MotionGraphicAssetCard(
                                    card_id=f"{option_id}-card-0",
                                    asset_id=card_assets[0],
                                    source_evidence_ids=[graphic_evidence.evidence_id],
                                    semantic_role="first card",
                                    fit="contain",
                                    source_in_us=1_800_000,
                                    duration_us=2_000_000,
                                    loop=True,
                                    local_start_frame=0,
                                    local_end_frame_exclusive=8,
                                    media_type="video",
                                ),
                                MotionGraphicAssetCard(
                                    card_id=f"{option_id}-card-1",
                                    asset_id=card_assets[1],
                                    source_evidence_ids=[graphic_evidence.evidence_id],
                                    semantic_role="second card",
                                    fit="contain",
                                    source_in_us=1_800_000,
                                    duration_us=2_000_000,
                                    loop=False,
                                    local_start_frame=4,
                                    local_end_frame_exclusive=12,
                                    media_type="video",
                                ),
                            ]
                            if card_assets
                            else []
                        ),
                    )
                )
                if second_stack and template_key == "text_stack_3d":
                    graphics.append(
                        DirectionMotionGraphic(
                            graphic_id=f"{option_id}-{creative_template}-second",
                            template=template_key,  # type: ignore[arg-type]
                            interval=OutputInterval(output_start_us=1_200_000, output_end_us=1_866_667),
                            source_evidence_ids=[graphic_evidence.evidence_id],
                            purpose=MotionPurpose.KEY_PHRASE,
                            display_text=graphic_evidence.source_text,
                            x=48,
                            y=440,
                            width=984,
                            height=300,
                            recipe_id=recipe_ids[0],
                            recipe_version=recipe.recipe_version,
                            recipe_sha256=recipe.recipe_sha256,
                            component_id=recipe.component_id,  # type: ignore[arg-type]
                            parameters=MotionGraphicParameters(
                                parameter_set="text_stack_3d",
                                depth_px=10,
                                layer_count=2,
                                rotation_y_deg=0,
                                duration_frames=12,
                            ),
                        )
                    )
            camera_motion.append(
                DirectionCameraMotion(
                    motion_id=f"{option_id}-camera",
                    intent="emphasize",
                    path="push_in",
                    interval=OutputInterval(
                        output_start_us=groups[0][0].output_start_us,
                        output_end_us=groups[0][-1].output_end_us,
                    ),
                    source_evidence_ids=[evidence[0].evidence_id],
                    scale_start_permille=1000,
                    scale_end_permille=1040,
                    travel_px=24,
                    intensity="quiet",
                )
            )
        options.append(
            DirectionOption(
                option_id=option_id,
                style_id=style_id,  # type: ignore[arg-type]
                title="Source-grounded test direction",
                beats=beats,
                evidence=evidence,
                asset_placements=placements,
                motion_graphics=graphics,
                motion_recipe_ids=recipe_ids,
                camera_motion=camera_motion,
                context_line=DirectionContextLine(
                    context_id=f"{option_id}-context",
                    text="What does this moment reveal?",
                    emoji="✨",
                    evidence_ids=[evidence[0].evidence_id],
                    interval=OutputInterval(output_start_us=0, output_end_us=output_duration_us),
                    copy_mode="human_reviewed_summary",
                    reviewed_by="chrome-test",
                    review_note="The upper sentence is a truthful summary of the selected source moment.",
                ),
                source_native_text_status="reviewed_absent",
                segment_order=segment_order,
                selection_score=(0.72, 0.91, 0.81)[option_index],
                selection_reason="Preserves the exact source sequence and uses one relevant opening accent.",
            )
        )
    document = DirectionDocument(
        direction_id="direction-chrome",
        project_id=context.project_id,
        source_asset_id=SOURCE_ID,
        candidate_id=candidate_id,
        source_sha256=context.source_sha256,
        hero_plan_sha256=context.hero_plan_sha256,
        time_map_sha256=context.hero_plan.edit_plan.time_map_sha256,
        alignment_sha256=context.alignment_sha256,
        visual_analysis_sha256=context.visual_sha256,
        options=options,
        selected_option_id="option-b",
        selection_mode="automatic",
        style_id="kinetic-caption-v1",
        style_fingerprint=style_for_id("kinetic-caption-v1").fingerprint(),
        provenance=ArtifactProvenance(
            created_at=datetime.now(UTC),
            created_by="chrome-test",
            tool="test",
            tool_version="1",
            source_asset_ids=[SOURCE_ID],
        ),
    )
    brief = fixture.work / "direction-brief.json"
    brief.write_text(document.model_dump_json(indent=2), encoding="utf-8")
    save_direction_brief(
        database=fixture.database,
        source_asset_id=SOURCE_ID,
        candidate_id=candidate_id,
        work_root=fixture.work,
        brief_path=brief,
    )


def _persist_generic_speech_review(fixture, candidate_id: str) -> None:
    context = _context(fixture.database, SOURCE_ID, candidate_id, fixture.work)
    words = context.alignment.words
    review = TarteelSpeechReview(
        review_id="chrome-codex-review-1",
        campaign="generic",
        source_asset_id=SOURCE_ID,
        candidate_id=candidate_id,
        source_sha256=context.source_sha256,
        raw_asr_sha256=context.alignment.asr_audio_sha256,
        transcript_sha256=context.alignment.transcript_sha256,
        locale=context.alignment.locale,
        intervals=[
            TarteelSpeechInterval(
                span_id="chrome-speech-1",
                source_start_us=words[0].source_start_us,
                source_end_us=words[-1].source_end_us,
                kind="dialogue",
                caption_decision="captioned",
                observed_text=" ".join(word.text.strip() for word in words),
                review_note="Codex reviewed the rendered test source for meaning and context.",
            )
        ],
        reviewer="codex",
        reviewer_role="codex_operator",
        reviewed_at=datetime.now(UTC),
        provenance=ArtifactProvenance(
            created_at=datetime.now(UTC),
            created_by="codex",
            tool="chrome-test",
            tool_version="1",
            source_asset_ids=[SOURCE_ID],
        ),
    )
    destination = fixture.work / "editorial/speech-reviews" / SOURCE_ID / candidate_id / "speech-review.json"
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(review.model_dump_json(), encoding="utf-8")


@pytest.mark.parametrize(
    "clean_direction,creative_template,language,phrase",
    [
        (False, None, "en", _PHRASE),
        (True, None, "en", _PHRASE),
        (True, "kinetic_typography", "en", _PHRASE),
        (True, "kinetic_typography_expressive", "en", _PHRASE),
        (True, "image_reveal", "en", _PHRASE),
        (True, "image_reveal_product", "en", _PHRASE),
        (True, "image_reveal_video", "en", _PHRASE),
        (True, "mask_reveal", "en", _PHRASE),
        (True, "mask_reveal_ellipse", "en", _PHRASE),
        (True, "mask_reveal_rounded", "en", _PHRASE),
        (True, "text_stack_3d", "en", _PHRASE),
        (True, "sticky_grid", "en", _PHRASE),
        (True, "kinetic_typography", "ar", _ARABIC_PHRASE),
    ],
    ids=[
        "legacy",
        "clean-direction",
        "kinetic-typography",
        "kinetic-expressive",
        "image-reveal",
        "image-product",
        "image-video",
        "mask-reveal",
        "mask-ellipse",
        "mask-rounded",
        "text-stack-3d",
        "sticky-grid",
        "arabic-kinetic",
    ],
)
def test_chrome_advanced_render_shows_reviewed_broll_and_caption(
    clean_direction: bool,
    creative_template: str | None,
    language: str,
    phrase: str,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("CLIPFORGE_DISK_RESERVE_GB", "0")
    if not (Path("apps/renderer/node_modules/@remotion/bundler")).exists():
        pytest.skip("Remotion packages are not installed")
    try:
        resolve_browser()
    except MediaError as exc:
        pytest.skip(str(exc))
    media = tmp_path / "media"
    media.mkdir()
    source = media / "source.mp4"
    broll = media / "broll.mp4"
    speech = media / "speech.flac"
    effect = media / "effect.wav"
    _lavfi(source, "color=c=0x00aa00:s=640x360:r=30:d=2", "anullsrc=r=48000:cl=stereo", "2")
    _marker_video(broll)
    # The production staging contract now rejects a speech track that ends
    # before the selected picture span. Keep this fixture synchronized with
    # the 1.2-second candidate used below.
    _audio(speech, "flac", duration=1.2)
    _audio(effect, "wav")
    spoken = segment(0, 0, 1_200_000, phrase)
    fixture = ready_stack(
        tmp_path / "stack",
        segments=[spoken],
        duration_us=3_000_000,
        proxy_bytes=source.read_bytes(),
        asr_bytes=speech.read_bytes(),
        language=language,
    )
    mine(fixture, profile=short_profile())
    render(fixture, FakeRoughRenderBackend())
    board = review_board(fixture.database, SOURCE_ID, fixture.work)
    cards = board["candidates"]
    assert isinstance(cards, list) and cards
    candidate_id = str(cards[0]["candidate_id"])
    record_decision(
        database=fixture.database,
        work_root=fixture.work,
        context=DecisionContext(
            source_asset_id=str(board["source_asset_id"]),
            project_id=str(board["project_id"]),
            artifact_id=str(board["artifact_id"]),
            preview_set_id=str(board["preview_set_id"]),
            manifest_sha256=str(board["manifest_sha256"]),
            candidate_id=candidate_id,
        ),
        decision="approved",
        reviewer_id="ada",
        notes="",
    )
    aligner = CountingAligner()
    # The fake aligner normally models the English production provider; set
    # the locale explicitly so this browser fixture also exercises RTL routing.
    aligner.language_code = language
    # The provider catalog stores Arabic as the canonical `ar` locale;
    # regional tags such as ar-SA are not admitted alignment identities.
    aligner.locale = language if language == "ar" else "en-US"
    _hero(fixture, FakeHeroRenderBackend(), aligner)
    hero = review_board(fixture.database, SOURCE_ID, fixture.work)["hero"]
    assert isinstance(hero, dict)
    record_hero_decision(
        database=fixture.database,
        work_root=fixture.work,
        context=decision_context_for(hero, candidate_id),
        decision="approved",
        reviewer_id="ada",
        notes="",
    )
    _register_asset(fixture, "broll-1", "graphic", broll.read_bytes())
    _register_asset(fixture, "sfx-1", "audio", effect.read_bytes())
    if clean_direction:
        _persist_clean_direction(fixture, candidate_id, "broll-1", "sfx-1", creative_template)
        _persist_generic_speech_review(fixture, candidate_id)
        profile = default_advanced_profile()
    else:
        profile = default_advanced_profile().model_copy(
            update={
                "caption_algorithm_version": "advanced-caption-v1",
                "typography_version": "advanced-typography-v1",
                "diagram_version": "advanced-diagram-v1",
                "renderer_recipe_version": "advanced-hero-renderer-v1",
                "motion_library_version": "advanced-motion-v1",
            }
        )
    plan = plan_advanced_candidate(
        database=fixture.database,
        source_asset_id=SOURCE_ID,
        candidate_id=candidate_id,
        work_root=fixture.work,
        broll_asset_ids=[]
        if _creative_template_key(creative_template) in {"kinetic_typography", "text_stack_3d"}
        else ["broll-1"],
        sfx_asset_ids=["sfx-1"],
        profile=profile,
    )
    from clipforge.hero.advanced_backend import RemotionAdvancedRenderBackend

    assert isinstance(select_advanced_backend(None), RemotionAdvancedRenderBackend)
    result = render_advanced_drafts(
        database=fixture.database,
        source_asset_id=SOURCE_ID,
        work_root=fixture.work,
        profile=profile,
    )
    assert result.status == "rendered"
    assert result.manifest_path is not None
    video = result.manifest_path.parent / "candidates" / candidate_id / "advanced.mp4"
    log = result.manifest_path.parent / "logs" / "render.log"
    render_log = log.read_text(encoding="utf-8")
    assert "bundleSeconds" in render_log
    assert '"event":"render-stage"' in render_log
    assert "workerRssBytes" in render_log
    assert '"stage":"render","state":"finished"' in render_log
    probe = _probe(video)
    assert probe["codec"] == "h264"
    assert probe["width"] == 1080 and probe["height"] == 1920
    assert probe["fps"] == "30/1"
    assert probe["audio"] == "aac"
    assert probe["pix_fmt"] in {"yuv420p", "yuvj420p"}
    rendered = json.loads((video.parent / "render-input.json").read_text(encoding="utf-8"))
    if creative_template:
        run_dir = video.parent.parent.parent
        diagnostic_dir = run_dir / "creative-determinism"
        staging_dir = run_dir / "staging"
        staging_dir.mkdir()
        from clipforge.preview.trim import stage_time_map

        staged = stage_time_map(
            fixture.workspace.proxy_file("analysis.mp4"),
            fixture.workspace.audio_file("asr.flac"),
            staging_dir,
            stem="span",
            time_map=plan.time_map,
            frame_count=int(rendered["duration_in_frames"]),
            root=fixture.work,
            log_path=run_dir / "creative-determinism-stage.log",
        )
        staged.video_path.rename(staging_dir / "analysis.mp4")
        staged.audio_path.rename(staging_dir / "asr.flac")
        for asset_id, asset_name in rendered["asset_names"].items():
            shutil.copy2(fixture.workspace.advanced_asset_file(asset_id), staging_dir / asset_name)
        duration_frames = int(rendered["duration_in_frames"])
        frame_order = [
            0,
            min(6, duration_frames - 1),
            min(12, duration_frames - 1),
            min(24, duration_frames - 1),
        ]
        frame_order = list(dict.fromkeys(frame_order))
        orders = [frame_order, list(reversed(frame_order)), [*frame_order[1:], frame_order[0]], frame_order]
        run_remotion_script(
            find_repo_root() / "apps/renderer/scripts/render-creative-determinism.mjs",
            run_dir / "batch.json",
            log_path=run_dir / "creative-determinism.log",
            extra_env={
                "CLIPFORGE_RENDER_AUTHORITY": "advanced_service",
                "CLIPFORGE_DETERMINISM_OUTPUT_DIR": str(diagnostic_dir),
                "CLIPFORGE_DETERMINISM_ORDERS": json.dumps(orders),
            },
        )
        diagnostic_report = json.loads((diagnostic_dir / "determinism-report.json").read_text(encoding="utf-8"))
        assert diagnostic_report["equivalent"] is True
        assert diagnostic_report["orders"] == orders
        # The pixel layer must be real evidence: frames requested individually in
        # each order, compared by decoded pixels, plus an independently launched
        # browser. An empty or identical-frame set is rejected by the script.
        assert diagnostic_report["pixel_comparisons"]
        assert all(comparison["equal"] for comparison in diagnostic_report["pixel_comparisons"])
        assert diagnostic_report["independent_process"] == "independent"
        assert diagnostic_report["presence"]
        assert all(ink > 0.005 for ink in diagnostic_report["presence"].values())
        assert diagnostic_report["distinct_event_pictures"] >= 2
        assert diagnostic_report["event_frames"]
        assert "state_probe" in diagnostic_report
    assert rendered["reframing_strategy"] == "contain"
    if creative_template:
        # Creative fixtures inspect the motion graphic itself; a full-frame
        # B-roll layer would make its pixels an invalid visibility proof.
        assert rendered["broll"] == []
    else:
        assert rendered["broll"][0]["broll_source_in_us"] == 0
    assert rendered["sfx"][0]["gain_db"] == (-18 if clean_direction else -6)
    assert rendered["sfx"][0]["role"] == "sfx"
    if clean_direction:
        assert rendered["direction_id"] == "direction-chrome"
        assert rendered["sfx"][0]["sfx_source_in_us"] == 0
        assert rendered["motion_graphics"][0]["template"] == (
            _creative_template_key(creative_template) or "credit_card"
        )
        if creative_template:
            assert rendered["motion_graphics"][0]["recipe_id"] in {
                "motion-kinetic-typography-v1",
                "motion-image-expansion-reveal-v1",
                "motion-geometric-mask-reveal-v1",
                "motion-text-stack-3d-v1",
                "motion-sticky-grid-v1",
            }
    visible_event = plan.motion_graphics[0] if creative_template else plan.broll[0]
    event_start = visible_event.interval.output_start_us / 1_000_000
    event_end = visible_event.interval.output_end_us / 1_000_000
    during = (event_start + event_end) / 2
    after = min(probe["duration"] - 0.05, event_end + 0.2)
    probe_x, probe_y = (330, 1030) if creative_template else (540, 960)
    if creative_template:
        assert _creative_graphic_ink(video, during) > 0, "creative motion did not reach encoded MP4"
        if _creative_template_key(creative_template) in {"image_reveal", "mask_reveal", "sticky_grid"}:
            # Sample before the configured exit envelope begins.  The marker
            # fixture changes source colour early enough to prove source-in
            # mapping without measuring a fading overlay.
            late = min(event_end - 0.25, event_start + 0.55)
            assert _pixel(video, late, probe_x, probe_y) == "blue"
        assert _creative_graphic_ink(video, after) == 0, "creative motion remained after its interval"
    else:
        pixel = _pixel(video, during, probe_x, probe_y)
        assert pixel == "red" or (pixel.count(",") == 2 and int(pixel.split(",")[0]) > 140)
        assert _pixel(video, after, probe_x, probe_y) == "green"
    assert _pixel(video, after, 540, 40) != "dark"
    assert _pixel(video, after, 200, 400) != "magenta"
    assert _pixel(video, after, 600, 400) != "cyan"
    if clean_direction and creative_template is None:
        assert _motion_graphic_ink(video, 0.7) > 100, "native motion graphic did not reach encoded MP4"
    assert _caption_ink(video, after), "caption glyphs were not visible in the safe area"
    ocr = _ocr(video, after)
    if ocr is not None:
        # Pixel color proves the plate. OCR is recorded when the local binary exists.
        assert isinstance(ocr, str)
    if clean_direction and creative_template == "kinetic_typography":
        # A second invocation with one changed effective parameter must be
        # rejected until the service issues a new plan and authorization. This
        # prevents a caller from bypassing the typed plan to test or ship an
        # unreviewed visual change.
        variant_input = deepcopy(rendered)
        variant_graphic = variant_input["motion_graphics"][0]
        variant_params = MotionGraphicParameters.model_validate(variant_graphic["parameters"]).model_copy(
            update={"entry_direction": "scale"}
        )
        variant_graphic["parameters"] = variant_params.model_dump(mode="json")
        variant_graphic["geometry_dependency_sha256"] = motion_graphic_geometry_digest(
            template=variant_graphic["template"],
            recipe_id=variant_graphic["recipe_id"],
            component_id=variant_graphic["component_id"],
            interval=OutputInterval.model_validate(variant_graphic["interval"]),
            x=variant_graphic["x"],
            y=variant_graphic["y"],
            width=variant_graphic["width"],
            height=variant_graphic["height"],
            parameters=variant_params,
            safe_region_id="platform-resilient-portrait-v1",
            language=variant_graphic.get("language"),
            asset_source_in_us=variant_graphic.get("asset_source_in_us", 0),
            asset_duration_us=variant_graphic.get("asset_duration_us"),
            asset_loop=variant_graphic.get("asset_loop", False),
        )
        MotionGraphicEvent.model_validate(variant_graphic)
        variant_path = video.parent / "kinetic-scale.mp4"
        variant_batch = video.parent.parent.parent / "kinetic-scale-batch.json"
        variant_batch.write_text(
            json.dumps(
                {
                    "items": [
                        {
                            "outputPath": str(variant_path),
                            "h264Crf": 18,
                            "renderMode": "video",
                            "frameRange": [0, int(variant_input["duration_in_frames"]) - 1],
                            "input_sha256": advanced_fingerprint(variant_input),
                            "input": variant_input,
                        }
                    ]
                }
            ),
            encoding="utf-8",
        )
        with pytest.raises(MediaError, match="render input changed after service authorization"):
            run_remotion_script(
                find_repo_root() / "apps/renderer/scripts/render-advanced-hero.mjs",
                variant_batch,
                log_path=video.parent.parent.parent / "kinetic-scale.log",
                extra_env={"CLIPFORGE_RENDER_AUTHORITY": "advanced_service"},
            )
        repeat = render_advanced_drafts(
            database=fixture.database,
            source_asset_id=SOURCE_ID,
            work_root=fixture.work,
            force=True,
            profile=profile,
        )
        assert repeat.status == "rendered" and repeat.manifest_path is not None
        repeat_video = repeat.manifest_path.parent / "candidates" / candidate_id / "advanced.mp4"
        # MP4 container metadata and encoder timestamps are allowed to differ
        # between independent worker processes. Compare decoded RGB frames at
        # the same global positions instead of treating the container hash as
        # a visual determinism proof.
        determinism_frames = (0, 6, 12, 24)
        assert _decoded_frames_are_visually_equal(video, repeat_video, determinism_frames)
        sequential = dict(
            zip(determinism_frames, _decoded_frame_digests(video, determinism_frames), strict=True)
        )
        for order in ((24, 12, 6, 0), (12, 0, 24, 6)):
            observed = dict(zip(order, _decoded_frame_digests(video, order), strict=True))
            assert observed == sequential


def test_chrome_advanced_review_page(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CLIPFORGE_DISK_RESERVE_GB", "0")
    try:
        browser = resolve_browser()
    except MediaError as exc:
        pytest.skip(str(exc))
    from clipforge.hero.advanced_backend import FakeAdvancedRenderBackend
    from tests.test_advanced_hero import _approved

    fixture, candidate_id = _approved(tmp_path)
    _register_asset(fixture, "broll-1", "graphic", b"broll-bytes")
    _register_asset(fixture, "sfx-1", "audio", b"sfx-bytes")
    plan_advanced_candidate(
        database=fixture.database,
        source_asset_id=SOURCE_ID,
        candidate_id=candidate_id,
        work_root=fixture.work,
        broll_asset_ids=["broll-1"],
        sfx_asset_ids=["sfx-1"],
    )
    render_advanced_drafts(
        database=fixture.database,
        source_asset_id=SOURCE_ID,
        work_root=fixture.work,
        backend=FakeAdvancedRenderBackend(),
    )
    server = open_review_server(
        database=fixture.database,
        source_asset_id=SOURCE_ID,
        work_root=fixture.work,
        port=0,
    )
    threading.Thread(target=server.serve_forever, daemon=True).start()
    port = int(server.server_address[1])
    debug = _free_port()
    profile = tmp_path / "chrome-profile"
    profile.mkdir()
    chrome = subprocess.Popen(
        [
            str(browser),
            "--headless=new",
            "--disable-gpu",
            "--no-first-run",
            "--disable-background-networking",
            f"--remote-debugging-port={debug}",
            f"--user-data-dir={profile}",
            "about:blank",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        page = DebugPage(debug, f"http://{LOOPBACK_HOST}:{port}/advanced-review")
        first = page.evaluate(
            """
            (async () => {
              const deadline = Date.now() + 8000;
              while (Date.now() < deadline && !document.body.innerText.includes("broll")) {
                await new Promise((resolve) => setTimeout(resolve, 100));
              }
              const video = document.querySelector("video");
              return {
                text: document.body.innerText,
                controls: Boolean(video && video.controls),
                autoplay: Boolean(video && video.autoplay),
                images: document.querySelectorAll("img").length
              };
            })()
            """,
        )
        assert first["controls"] is True
        assert first["autoplay"] is False
        assert "reframing contain" in first["text"]
        assert "broll-1" in first["text"]
        assert "sfx-1" in first["text"]
        assert "owned" in first["text"]
        assert "dB" in first["text"]
        assert "number_comparison" not in first["text"]
        assert "emphasis" in first["text"]
        assert first["images"] == 0
        notes = 'Café 説明 $12.50 <unsafe>&"quoted"'
        for decision in ("rejected", "changes_requested", "approved"):
            saved = _save_advanced(page, decision, notes)
            assert f"Saved advanced {decision}" in str(saved), saved
        page.reload()
        reloaded = page.wait_for("effective decision approved")
        assert "rejected by ada" in reloaded
        assert "changes_requested by ada" in reloaded
        assert "Café" in reloaded
        assert "説明" in reloaded
        assert "$12.50" in reloaded
        assert "<unsafe>" in reloaded
        sidecar = fixture.workspace.advanced_sidecar()
        payload = json.loads(sidecar.read_text(encoding="utf-8"))
        payload["advanced_set_id"] = "other-advanced-set"
        sidecar.write_text(json.dumps(payload), encoding="utf-8")
        stale = page.evaluate(
            """
            (async () => {
              const article = document.querySelector("article");
              article.querySelector("input").value = "ada";
              article.querySelector("textarea").value = "stale";
              const choice = article.querySelector("input[value=approved]");
              if (choice) choice.checked = true;
              article.querySelector("button").click();
              const deadline = Date.now() + 8000;
              const node = document.querySelector("#status");
              while (Date.now() < deadline && !(node && node.textContent.includes("reload"))) {
                await new Promise((resolve) => setTimeout(resolve, 100));
              }
              return node ? node.textContent : "";
            })()
            """,
        )
        assert "reload before saving" in str(stale)
    finally:
        chrome.terminate()
        chrome.wait(timeout=10)
        server.shutdown()
        server.server_close()


def _save_advanced(page: DebugPage, decision: str, notes: str) -> object:
    selector = json.dumps(f"input[value={decision}]")
    notes_literal = json.dumps(notes)
    return page.evaluate(
        f"""
        (async () => {{
          const article = document.querySelector("article");
          article.querySelector("input").value = "ada";
          article.querySelector("textarea").value = {notes_literal};
          const choice = article.querySelector({selector});
          if (!choice) return "no choice";
          choice.checked = true;
          const node = document.querySelector("#status");
          if (node) node.textContent = "";
          article.querySelector("button").click();
          const deadline = Date.now() + 8000;
          const expected = "Saved advanced " + {json.dumps(decision)};
          while (Date.now() < deadline && !(node && node.textContent.includes(expected))) {{
            await new Promise((resolve) => setTimeout(resolve, 100));
          }}
          return node ? node.textContent : "";
        }})()
        """
    )


def _lavfi(path: Path, video: str, audio: str, seconds: str) -> None:
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "lavfi",
            "-i",
            video,
            "-f",
            "lavfi",
            "-i",
            audio,
            "-t",
            seconds,
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-shortest",
            str(path),
        ],
        check=True,
        capture_output=True,
    )


def _marker_video(path: Path) -> None:
    """Create a two-second source with an early red marker and blue body."""
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "lavfi",
            "-i",
            "color=c=red:s=640x360:r=30:d=0.5",
            "-f",
            "lavfi",
            "-i",
            "color=c=blue:s=640x360:r=30:d=1.5",
            "-f",
            "lavfi",
            "-i",
            "anullsrc=r=48000:cl=stereo",
            "-filter_complex",
            "[0:v][1:v]concat=n=2:v=1:a=0[v]",
            "-map",
            "[v]",
            "-map",
            "2:a",
            "-t",
            "2",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-shortest",
            str(path),
        ],
        check=True,
        capture_output=True,
    )


def _audio(path: Path, codec: str, *, duration: float = 1.0) -> None:
    argv = [
        "ffmpeg",
        "-y",
        "-f",
        "lavfi",
        "-i",
        f"sine=frequency=880:sample_rate=48000:d={duration}",
    ]
    if codec == "wav":
        argv.extend(["-f", "wav"])
    else:
        argv.extend(["-c:a", codec])
    argv.append(str(path))
    subprocess.run(argv, check=True, capture_output=True)


def _decoded_frame_digests(path: Path, frames: tuple[int, ...]) -> list[str]:
    """Decode selected RGB frames through ffmpeg for frame-order proofs."""
    digests: list[str] = []
    for frame in frames:
        result = subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-i",
                str(path),
                "-vf",
                f"select=eq(n\\,{frame})",
                "-frames:v",
                "1",
                "-f",
                "rawvideo",
                "-pix_fmt",
                "rgb24",
                "-",
            ],
            check=True,
            capture_output=True,
        )
        digests.append(hashlib.sha256(result.stdout).hexdigest())
    return digests


def _decoded_frames_are_visually_equal(left: Path, right: Path, frames: tuple[int, ...]) -> bool:
    """Compare decoded RGB samples with a small browser anti-alias tolerance."""
    for frame in frames:
        decoded: list[bytes] = []
        for path in (left, right):
            result = subprocess.run(
                [
                    "ffmpeg",
                    "-v",
                    "error",
                    "-i",
                    str(path),
                    "-vf",
                    f"select=eq(n\\,{frame})",
                    "-frames:v",
                    "1",
                    "-f",
                    "rawvideo",
                    "-pix_fmt",
                    "rgb24",
                    "-",
                ],
                check=True,
                capture_output=True,
            )
            decoded.append(result.stdout)
        if not decoded[0] or len(decoded[0]) != len(decoded[1]):
            return False
        # Sampling every 16th byte keeps this proof inexpensive while still
        # covering the full decoded frame. Browser text rasterization may vary
        # by a few channel values between independent Chromium processes.
        differences = [
            abs(left_byte - right_byte)
            for left_byte, right_byte in zip(decoded[0][::16], decoded[1][::16], strict=True)
        ]
        if max(differences, default=0) > 32 or sum(differences) / len(differences) > 1.0:
            return False
    return True


def _probe(path: Path) -> dict[str, object]:
    raw = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "stream=codec_name,width,height,avg_frame_rate,pix_fmt",
            "-of",
            "json",
            str(path),
        ],
        text=True,
    )
    payload = json.loads(raw)
    video = next(item for item in payload["streams"] if item.get("width"))
    audio = next(item for item in payload["streams"] if item.get("codec_name") == "aac")
    duration = float(
        subprocess.check_output(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
            text=True,
        )
    )
    return {
        "codec": video["codec_name"],
        "width": video["width"],
        "height": video["height"],
        "fps": video["avg_frame_rate"],
        "audio": audio["codec_name"],
        "pix_fmt": video.get("pix_fmt"),
        "duration": duration,
    }


def _caption_ink(path: Path, seconds: float) -> bool:
    """True when the production caption plate leaves bright pixels in the safe area."""
    frame = path.parent / f"caption-{int(seconds * 1000)}.png"
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-ss", f"{seconds:.3f}", "-i", str(path), "-frames:v", "1", str(frame)],
        check=True,
    )
    raw = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", str(frame), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    )
    width = 1080
    # Modern directions use the shared platform-safe caption lane above the
    # bottom description/action rail.
    for y in range(1280, 1560):
        for x in range(96, 920, 4):
            offset = (y * width + x) * 3
            red, green, blue = raw[offset], raw[offset + 1], raw[offset + 2]
            if red > 200 and green > 200 and blue > 200:
                return True
    return False


def _motion_graphic_ink(path: Path, seconds: float) -> int:
    """Count card-blue pixels in its declared safe graphic box after encoding."""
    frame = path.parent / f"motion-graphic-{int(seconds * 1000)}.png"
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-ss", f"{seconds:.3f}", "-i", str(path), "-frames:v", "1", str(frame)],
        check=True,
    )
    raw = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", str(frame), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    )
    blue_ink = 0
    for y in range(920, 1140, 4):
        for x in range(100, 480, 4):
            offset = (y * 1080 + x) * 3
            red, green, blue = raw[offset], raw[offset + 1], raw[offset + 2]
            if blue > green + 25 and blue > red + 25:
                blue_ink += 1
    return blue_ink


def _creative_graphic_ink(path: Path, seconds: float) -> int:
    """Count bright/accent pixels in the admitted creative graphic region."""
    frame = path.parent / f"creative-graphic-{int(seconds * 1000)}.png"
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-ss", f"{seconds:.3f}", "-i", str(path), "-frames:v", "1", str(frame)],
        check=True,
    )
    raw = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", str(frame), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    )
    count = 0
    for y in range(900, 1160, 6):
        for x in range(120, 540, 6):
            offset = (y * 1080 + x) * 3
            red, green, blue = raw[offset], raw[offset + 1], raw[offset + 2]
            if red > 190 or blue > 180 or red > green + 45:
                count += 1
    return count


def _pixel(path: Path, seconds: float, x: int, y: int) -> str:
    frame = path.parent / f"pixel-{int(seconds * 1000)}.png"
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-ss", f"{seconds:.3f}", "-i", str(path), "-frames:v", "1", str(frame)],
        check=True,
    )
    raw = subprocess.check_output(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            str(frame),
            "-vf",
            f"crop=1:1:{x}:{y}",
            "-frames:v",
            "1",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-",
        ]
    )
    red, green, blue = raw[:3]
    if red > 180 and green < 80 and blue < 80:
        return "red"
    if red < 40 and green > 40 and blue < 40:
        return "green"
    if red < 40 and green < 40 and blue < 40:
        return "dark"
    if red > 180 and green < 80 and blue > 180:
        return "magenta"
    if red < 80 and green > 180 and blue > 180:
        return "cyan"
    if red > 180 and green > 180 and blue < 80:
        return "yellow"
    if red < 80 and green < 80 and blue > 140:
        return "blue"
    return f"{red},{green},{blue}"


def _ocr(path: Path, seconds: float) -> str | None:
    binary = "tesseract"
    local = Path.home() / ".local/clipforge-ocr/bin/tesseract"
    if local.is_file():
        binary = str(local)
    try:
        tesseract = subprocess.run([binary, "--version"], capture_output=True, text=True)
    except FileNotFoundError:
        return None
    if tesseract.returncode != 0:
        return None
    frame = path.parent / "ocr-frame.png"
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-ss", f"{seconds:.3f}", "-i", str(path), "-frames:v", "1", str(frame)],
        check=True,
    )
    result = subprocess.run(
        [binary, str(frame), "stdout", "--psm", "6", "-l", "eng"],
        capture_output=True,
        text=True,
    )
    return result.stdout


def _free_port() -> int:
    import socket

    with socket.socket() as probe:
        probe.bind((LOOPBACK_HOST, 0))
        return int(probe.getsockname()[1])
