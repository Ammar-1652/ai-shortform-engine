"""The production path must prove that the authorization caused the bytes.

Round 39 issued its receipt after the render and compared a frame count and a resolution, so a
different valid-looking film of the same shape would have passed. These tests hold the new path to
the property that matters: an authorization issued before the render, an execution record quoting
its token, and a refusal when the file on disk is not the file the renderer wrote.
"""

from __future__ import annotations

import hashlib
import json
from datetime import UTC, datetime, timedelta

import pytest

from clipforge.errors import MediaError
from clipforge.hero.visual_language_production import authorize_render, verify_output
from clipforge.schemas.visual_language import (
    VisualLanguageFilmInput,
    VisualLanguageRenderExecution,
    VisualLanguageRenderPlan,
)

SHA = "0" * 64


def _film_input() -> VisualLanguageFilmInput:
    return VisualLanguageFilmInput(
        film_id="film-swiss-1",
        language="swiss-motion",
        recipe_id="motion-visual-language-swiss-v1",
        recipe_version="1.0.0",
        recipe_sha256=SHA,
        component_id="motion-visual-language-swiss-v1",
        direction_id="direction-film-swiss-test",
        direction_sha256=SHA,
        catalog_fingerprint=SHA,
        knowledge_release_id="release-test",
        knowledge_release_manifest_sha256=SHA,
        scene_id="scene-test",
        scene_sha256=SHA,
        source_asset_id="source-1",
        source_sha256=SHA,
        beat_frames=19,
        frame_count=182,
        output_relative_path="swiss-motion.mp4",
        renderer_dependency_sha256=SHA,
    )


def _write_plan(run_dir, *, props_sha=SHA, digest="a" * 64) -> VisualLanguageRenderPlan:
    plan = VisualLanguageRenderPlan(
        plan_id="plan-film-swiss-1",
        film_input=_film_input(),
        props_sha256=props_sha,
        scene_path="/tmp/scene.json",
        direction_path="/tmp/direction.json",
        output_relative_path="swiss-motion.mp4",
        expected_frames=182,
        expected_width=1080,
        expected_height=1920,
        expected_fps=30,
        caption_evidence_required=True,
        plan_digest=digest,
    )
    (run_dir / "render-plan.json").write_text(plan.model_dump_json(indent=1), encoding="utf-8")
    return plan


def _execution(authorization, output, *, started_offset=timedelta(seconds=1)) -> VisualLanguageRenderExecution:
    started = authorization.created_at + started_offset
    return VisualLanguageRenderExecution(
        authorization_id=authorization.authorization_id,
        render_token=authorization.render_token,
        props_sha256=authorization.props_sha256,
        output_path=str(output),
        output_sha256=hashlib.sha256(output.read_bytes()).hexdigest(),
        frames=182,
        width=1080,
        height=1920,
        fps=30,
        started_at=started,
        finished_at=started + timedelta(seconds=30),
    )


def _caption(language="swiss-motion") -> dict:
    return {
        "language": language,
        "frame_stride": 1,
        "frames_total": 182,
        "frames_measured": 182,
        "captions_measured": 546,
        "complete": True,
        "violations": [],
        "clean": True,
    }


def test_authorization_follows_plan_and_precedes_render(tmp_path):
    plan = _write_plan(tmp_path)
    authorization = authorize_render(root=tmp_path, run_dir=tmp_path, plan=plan, actor="test")
    assert authorization.plan_digest == plan.plan_digest
    assert authorization.props_sha256 == plan.props_sha256
    assert authorization.expected_frames == 182
    assert (tmp_path / "render-authorization.json").is_file()


def test_authorization_refuses_a_plan_that_changed_after_planning(tmp_path):
    plan = _write_plan(tmp_path)
    _write_plan(tmp_path, digest="b" * 64)
    with pytest.raises(MediaError, match="changed after it was planned"):
        authorize_render(root=tmp_path, run_dir=tmp_path, plan=plan, actor="test")


def test_verify_accepts_a_consistent_chain(tmp_path):
    plan = _write_plan(tmp_path)
    authorization = authorize_render(root=tmp_path, run_dir=tmp_path, plan=plan, actor="test")
    output = tmp_path / "swiss-motion.mp4"
    output.write_bytes(b"first film bytes")
    execution = _execution(authorization, output)
    report = tmp_path / "caption.json"
    report.write_text(json.dumps(_caption()), encoding="utf-8")
    receipt = verify_output(
        root=tmp_path, run_dir=tmp_path, authorization=authorization, execution=execution,
        output=output, caption_report=_caption(), caption_report_path=report,
    )
    assert receipt.output_sha256 == execution.output_sha256
    assert receipt.authorization_id == authorization.authorization_id
    assert (tmp_path / "output-receipt.json").is_file()


def test_verify_rejects_a_different_valid_looking_film(tmp_path):
    """The film that was authorized is replaced by another of the same size, frames and resolution."""
    plan = _write_plan(tmp_path)
    authorization = authorize_render(root=tmp_path, run_dir=tmp_path, plan=plan, actor="test")
    authorized_film = tmp_path / "swiss-motion.mp4"
    authorized_film.write_bytes(b"the authorized film bytes")
    execution = _execution(authorization, authorized_film)

    substitute = tmp_path / "whiteboard.mp4"
    substitute.write_bytes(b"a different film, same shape")
    report = tmp_path / "caption.json"
    report.write_text(json.dumps(_caption()), encoding="utf-8")
    with pytest.raises(MediaError, match="not the file the renderer wrote"):
        verify_output(
            root=tmp_path, run_dir=tmp_path, authorization=authorization, execution=execution,
            output=substitute, caption_report=_caption(), caption_report_path=report,
        )


def test_verify_rejects_an_authorization_issued_after_the_render(tmp_path):
    """The Round 39 order, reconstructed: authorize the bytes that already exist."""
    plan = _write_plan(tmp_path)
    authorization = authorize_render(root=tmp_path, run_dir=tmp_path, plan=plan, actor="test")
    output = tmp_path / "swiss-motion.mp4"
    output.write_bytes(b"film bytes")
    execution = _execution(authorization, output, started_offset=timedelta(seconds=-5))
    report = tmp_path / "caption.json"
    report.write_text(json.dumps(_caption()), encoding="utf-8")
    with pytest.raises(MediaError, match="retrospective"):
        verify_output(
            root=tmp_path, run_dir=tmp_path, authorization=authorization, execution=execution,
            output=output, caption_report=_caption(), caption_report_path=report,
        )


def test_verify_rejects_execution_under_another_token(tmp_path):
    plan = _write_plan(tmp_path)
    authorization = authorize_render(root=tmp_path, run_dir=tmp_path, plan=plan, actor="test")
    output = tmp_path / "swiss-motion.mp4"
    output.write_bytes(b"film bytes")
    execution = _execution(authorization, output).model_copy(update={"render_token": "other"})
    report = tmp_path / "caption.json"
    report.write_text(json.dumps(_caption()), encoding="utf-8")
    with pytest.raises(MediaError, match="render token"):
        verify_output(
            root=tmp_path, run_dir=tmp_path, authorization=authorization, execution=execution,
            output=output, caption_report=_caption(), caption_report_path=report,
        )


def test_verify_rejects_caption_evidence_for_another_language(tmp_path):
    plan = _write_plan(tmp_path)
    authorization = authorize_render(root=tmp_path, run_dir=tmp_path, plan=plan, actor="test")
    output = tmp_path / "swiss-motion.mp4"
    output.write_bytes(b"film bytes")
    execution = _execution(authorization, output)
    report = tmp_path / "caption.json"
    wrong = _caption(language="dark-keynote")
    report.write_text(json.dumps(wrong), encoding="utf-8")
    with pytest.raises(MediaError, match="different language"):
        verify_output(
            root=tmp_path, run_dir=tmp_path, authorization=authorization, execution=execution,
            output=output, caption_report=wrong, caption_report_path=report,
        )


def test_verify_rejects_missing_caption_evidence(tmp_path):
    plan = _write_plan(tmp_path)
    authorization = authorize_render(root=tmp_path, run_dir=tmp_path, plan=plan, actor="test")
    output = tmp_path / "swiss-motion.mp4"
    output.write_bytes(b"film bytes")
    execution = _execution(authorization, output)
    with pytest.raises(MediaError, match="no caption evidence"):
        verify_output(
            root=tmp_path, run_dir=tmp_path, authorization=authorization, execution=execution,
            output=output, caption_report=None, caption_report_path=None,
        )
