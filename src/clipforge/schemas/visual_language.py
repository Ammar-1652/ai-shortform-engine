"""Inputs for a full-frame visual-language film and its authorization."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import Field

from clipforge.schemas.common import Versioned

_SHA = r"^[0-9a-f]{64}$"


class VisualLanguageFilmInput(Versioned):
    """One visual language rendered as a whole film rather than a boxed graphic.

    A language owns the frame, so this input carries no x/y/width/height box and
    the receipt it produces declares full-frame coverage. Everything else is the
    same set of bindings the boxed advanced render carries: the direction, the
    plan digest, the catalog fingerprint, the knowledge release, the source
    bytes and the renderer dependencies.
    """

    film_id: str = Field(min_length=1, max_length=120)
    language: str = Field(min_length=1, max_length=40)
    recipe_id: str = Field(min_length=1, max_length=120)
    recipe_version: str = Field(min_length=1, max_length=40)
    recipe_sha256: str = Field(pattern=_SHA)
    component_id: str = Field(min_length=1, max_length=120)
    direction_id: str = Field(min_length=1, max_length=120)
    direction_sha256: str = Field(pattern=_SHA)
    catalog_fingerprint: str = Field(pattern=_SHA)
    knowledge_release_id: str = Field(min_length=1, max_length=120)
    knowledge_release_manifest_sha256: str = Field(pattern=_SHA)
    scene_id: str = Field(min_length=1, max_length=120)
    scene_sha256: str = Field(pattern=_SHA)
    source_asset_id: str = Field(min_length=1, max_length=120)
    source_sha256: str = Field(pattern=_SHA)
    beat_frames: int = Field(ge=6, le=60)
    frame_count: int = Field(ge=1, le=30 * 60 * 10)
    width: Literal[1080] = 1080
    height: Literal[1920] = 1920
    fps: Literal[30] = 30
    output_relative_path: str = Field(min_length=1, max_length=512)
    renderer_dependency_sha256: str = Field(pattern=_SHA)


class VisualLanguageRenderPlan(Versioned):
    """The immutable inputs one production film will be rendered from.

    Planning validates every binding a film names and hashes the props the renderer will be
    handed, so the authorization that follows is issued for exact bytes rather than for a
    description of them. Nothing here may change between authorization and render.
    """

    plan_id: str = Field(min_length=1, max_length=120)
    film_input: VisualLanguageFilmInput
    props_sha256: str = Field(pattern=_SHA)
    scene_path: str = Field(min_length=1, max_length=512)
    direction_path: str = Field(min_length=1, max_length=512)
    output_relative_path: str = Field(min_length=1, max_length=512)
    expected_frames: int = Field(ge=1)
    expected_width: int = Field(ge=1)
    expected_height: int = Field(ge=1)
    expected_fps: int = Field(ge=1)
    caption_evidence_required: bool = True
    fonts_sha256: str = Field(pattern=_SHA)
    plan_digest: str = Field(pattern=_SHA)


class VisualLanguageRenderAuthorization(Versioned):
    """Authorization issued before a frame is rendered, for one plan and one render token.

    ``render_token`` is what makes the causal chain checkable: the renderer must quote it in its
    execution record, and the output receipt refuses a record that predates this authorization.
    """

    authorization_id: str = Field(min_length=1, max_length=120)
    plan_id: str = Field(min_length=1, max_length=120)
    plan_digest: str = Field(pattern=_SHA)
    render_token: str = Field(min_length=1, max_length=120)
    props_sha256: str = Field(pattern=_SHA)
    scene_sha256: str = Field(pattern=_SHA)
    direction_sha256: str = Field(pattern=_SHA)
    renderer_dependency_sha256: str = Field(pattern=_SHA)
    fonts_sha256: str = Field(pattern=_SHA)
    expected_frames: int = Field(ge=1)
    output_relative_path: str = Field(min_length=1, max_length=512)
    authorized_by: str = Field(min_length=1, max_length=120)
    created_at: datetime


class VisualLanguageRenderExecution(Versioned):
    """What the renderer wrote when it ran: the only record of the bytes it produced."""

    authorization_id: str = Field(min_length=1, max_length=120)
    render_token: str = Field(min_length=1, max_length=120)
    props_sha256: str = Field(pattern=_SHA)
    output_path: str = Field(min_length=1, max_length=512)
    output_sha256: str = Field(pattern=_SHA)
    frames: int = Field(ge=1)
    width: int = Field(ge=1)
    height: int = Field(ge=1)
    fps: int = Field(ge=1)
    started_at: datetime
    finished_at: datetime


class VisualLanguageOutputReceipt(Versioned):
    """The output receipt: an encoded artifact bound to the authorization that caused it.

    ``frames``, ``width``, ``height`` and ``fps`` are measured by decoding the encoded file, so they
    describe the artifact rather than the renderer's record of it. ``renderer_reported_frames``
    keeps that record's claim beside the measurement, where a disagreement is visible instead of
    being resolved by trusting one of them.
    """

    receipt_id: str = Field(min_length=1, max_length=120)
    authorization_id: str = Field(min_length=1, max_length=120)
    plan_digest: str = Field(pattern=_SHA)
    render_token: str = Field(min_length=1, max_length=120)
    output_path: str = Field(min_length=1, max_length=512)
    output_sha256: str = Field(pattern=_SHA)
    frames: int = Field(ge=1)
    width: int = Field(ge=1)
    height: int = Field(ge=1)
    fps: int = Field(ge=1)
    encoded_codec: str = Field(min_length=1, max_length=40)
    renderer_reported_frames: int = Field(ge=1)
    caption_report_sha256: str = Field(pattern=_SHA)
    caption_report_scene_sha256: str = Field(pattern=_SHA)
    caption_report_props_sha256: str = Field(pattern=_SHA)
    authorized_at: datetime
    rendered_at: datetime
    verified_at: datetime
