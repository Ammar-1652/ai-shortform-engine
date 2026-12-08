"""Inputs for a full-frame visual-language film and its authorization."""

from __future__ import annotations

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
    content_set_id: str = Field(min_length=1, max_length=120)
    content_set_sha256: str = Field(pattern=_SHA)
    source_asset_id: str = Field(min_length=1, max_length=120)
    source_sha256: str = Field(pattern=_SHA)
    beat_frames: int = Field(ge=6, le=60)
    frame_count: int = Field(ge=1, le=30 * 60 * 10)
    width: Literal[1080] = 1080
    height: Literal[1920] = 1920
    fps: Literal[30] = 30
    output_relative_path: str = Field(min_length=1, max_length=512)
    renderer_dependency_sha256: str = Field(pattern=_SHA)
