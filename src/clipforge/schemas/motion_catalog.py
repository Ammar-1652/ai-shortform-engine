"""Typed, provenance-bound motion recipe catalog."""

from __future__ import annotations

import re
from typing import Literal, Self

from pydantic import Field, field_validator, model_validator

from clipforge.preview.timing import frame_at_or_after
from clipforge.schemas.common import EntityId, Microseconds, Versioned
from clipforge.schemas.editorial import MotionPurpose

_SHA = r"^[0-9a-f]{64}$"


class MotionReference(Versioned):
    """A reviewed source for a normalized motion recipe."""

    reference_id: EntityId
    source_id: EntityId
    title: str = Field(min_length=1, max_length=180)
    reference_kind: Literal["repository_recipe", "skill_guidance", "local_component", "reference_video"]
    permission: Literal["reference_only", "reuse_allowed", "blocked"]
    license_id: str | None = Field(default=None, max_length=100)
    attribution: str | None = Field(default=None, max_length=1000)
    content_sha256: str = Field(pattern=_SHA)
    captured_at: str = Field(min_length=1, max_length=80)
    notes: str | None = Field(default=None, max_length=1000)


class MotionParameter(Versioned):
    """A bounded declarative parameter; arbitrary code is not a parameter type."""

    name: str = Field(pattern=r"^[a-z][a-z0-9_]{0,63}$")
    value_type: Literal["string", "integer", "number", "boolean", "color"]
    required: bool = False
    default_value: str | None = Field(default=None, max_length=120)
    minimum: float | None = None
    maximum: float | None = None

    @model_validator(mode="after")
    def range_is_valid(self) -> Self:
        if self.minimum is not None and self.maximum is not None and self.maximum < self.minimum:
            raise ValueError("motion parameter maximum must be >= minimum")
        if self.required and self.default_value is not None:
            raise ValueError("required motion parameter cannot have a default")
        return self


VISUAL_LANGUAGE_COMPONENTS: dict[str, str] = {
    "swiss-motion": "motion-visual-language-swiss-v1",
    "whiteboard": "motion-visual-language-whiteboard-v1",
    "iso-infographic": "motion-visual-language-iso-v1",
    "dark-keynote": "motion-visual-language-keynote-v1",
    "blueprint": "motion-visual-language-blueprint-v1",
    "pictogram-motion": "motion-visual-language-pictogram-v1",
}


class MotionGraphicParameters(Versioned):
    """Closed, bounded values for admitted frame-driven motion components."""

    parameter_set: (
        Literal[
            "kinetic_typography",
            "image_reveal",
            "mask_reveal",
            "text_stack_3d",
            "sticky_grid",
            "visual_language",
        ]
        | None
    ) = None
    accent_color: str | None = Field(default=None, pattern=r"^#[0-9A-Fa-f]{6}$")
    variant: Literal["velocity", "reveal", "stretching"] = "velocity"
    entry_direction: Literal["up", "down", "left", "right", "scale"] = "up"
    duration_frames: int = Field(default=18, ge=1, le=90)
    stagger_frames: int = Field(default=3, ge=0, le=12)
    read_hold_frames: int = Field(default=2, ge=0, le=30)
    exit_frames: int = Field(default=6, ge=1, le=30)
    translate_px: int = Field(default=72, ge=0, le=240)
    mask_shape: Literal["circle", "ellipse", "rounded_rect"] = "circle"
    mask_origin_x_permille: int = Field(default=500, ge=0, le=1000)
    mask_origin_y_permille: int = Field(default=500, ge=0, le=1000)
    thumbnail_x: int = Field(default=72, ge=0, le=1080)
    thumbnail_y: int = Field(default=760, ge=0, le=1920)
    thumbnail_width: int = Field(default=300, ge=80, le=1080)
    thumbnail_height: int = Field(default=220, ge=80, le=1920)
    asset_fit: Literal["cover", "contain"] = "cover"
    # The maxima below are the largest values that survive both the planner envelope and the
    # renderer's own measurement at the reviewed 984x420 box, derived by sweeping one parameter at
    # a time from the reviewed default: depth 31, layer count 7 and rotation 14 were each refused
    # by the renderer, and depth 46 was already refused by the planner's lane check. The previous
    # published maxima (depth 80, 8 layers, rotation +-20) admitted values nothing could place, so a
    # direction could pass validation and then fail at render with no way to know beforehand.
    # The four interact through the same padding, so each is held at the conservative single-axis
    # value: a combination of maxima can still be refused, and that refusal is the renderer's, with
    # numbers, rather than a silent shrink.
    depth_px: int = Field(default=14, ge=0, le=30)
    layer_count: int = Field(default=4, ge=1, le=6)
    perspective_permille: int = Field(default=900, ge=500, le=1400)
    rotation_x_deg: int = Field(default=0, ge=-13, le=13)
    rotation_y_deg: int = Field(default=0, ge=-13, le=13)
    grid_count: int = Field(default=3, ge=1, le=4)
    grid_gap_px: int = Field(default=24, ge=0, le=80)
    grid_axis: Literal["x", "y"] = "x"
    visual_language: Literal[
        "swiss-motion",
        "whiteboard",
        "iso-infographic",
        "dark-keynote",
        "blueprint",
        "pictogram-motion",
    ] = "swiss-motion"
    beat_frames: int = Field(default=24, ge=6, le=60)

    def validate_for_template(self, template: str) -> None:
        """Reject explicitly supplied fields that the selected component ignores."""
        allowed = {
            "kinetic_typography": {
                "variant",
                "entry_direction",
                "duration_frames",
                "stagger_frames",
                "read_hold_frames",
                "exit_frames",
                "translate_px",
                "accent_color",
            },
            "image_reveal": {
                "duration_frames",
                "thumbnail_x",
                "thumbnail_y",
                "thumbnail_width",
                "thumbnail_height",
                "asset_fit",
            },
            "mask_reveal": {
                "duration_frames",
                "mask_shape",
                "mask_origin_x_permille",
                "mask_origin_y_permille",
                "asset_fit",
            },
            "text_stack_3d": {
                "duration_frames",
                "exit_frames",
                "accent_color",
                "depth_px",
                "layer_count",
                "perspective_permille",
                "rotation_x_deg",
                "rotation_y_deg",
            },
            "sticky_grid": {
                "duration_frames",
                "exit_frames",
                "accent_color",
                "grid_count",
                "grid_gap_px",
                "grid_axis",
                "asset_fit",
            },
            "visual_language": {
                "visual_language",
                "beat_frames",
            },
        }.get(template)
        if allowed is None:
            return
        if self.parameter_set is not None and self.parameter_set != template:
            raise ValueError(f"motion parameter set {self.parameter_set} does not match {template}")
        defaults = MotionGraphicParameters.model_construct().model_dump(mode="json")
        unsupported = sorted(
            field
            for field in allowed.symmetric_difference(set(self.model_dump(mode="json")))
            if field not in allowed
            and field not in {"schema_version", "parameter_set"}
            and self.model_dump(mode="json").get(field) != defaults.get(field)
        )
        if unsupported:
            raise ValueError(f"motion parameters are unsupported for {template}: {unsupported}")

    def effective_for_template(self, template: str) -> MotionGraphicParameters:
        """Return the normalized closed parameter set used by the renderer."""
        self.validate_for_template(template)
        # Pydantic has already materialized the declared defaults.  Only the
        # discriminant is normalized here; replacing caller values with a
        # second defaults table would create two sources of truth.
        return self.model_copy(update={"parameter_set": template})


class MotionGraphicAssetCard(Versioned):
    """One bounded, source-grounded visual card used by spatial treatments.

    Direction documents may carry the intent and evidence before Advanced Hero
    resolves rights and media facts. The render event must carry the enriched
    hash, license and probe facts before authorization.
    """

    card_id: EntityId
    asset_id: EntityId
    source_evidence_ids: list[EntityId] = Field(min_length=1, max_length=8)
    semantic_role: str = Field(min_length=1, max_length=80)
    fit: Literal["cover", "contain"] = "cover"
    source_in_us: Microseconds = Field(default=0, ge=0)
    duration_us: Microseconds | None = Field(default=None, ge=1)
    loop: bool = False
    local_start_frame: int = Field(default=0, ge=0, le=1800)
    local_end_frame_exclusive: int | None = Field(default=None, ge=1, le=1800)
    content_sha256: str | None = Field(default=None, pattern=_SHA)
    license_record_id: EntityId | None = None
    license_status: Literal["owned", "licensed", "campaign_provided"] | None = None
    media_type: Literal["image", "video"] | None = None

    @model_validator(mode="after")
    def card_interval_and_probe_facts(self) -> Self:
        if (
            self.local_end_frame_exclusive is not None
            and self.local_end_frame_exclusive <= self.local_start_frame
        ):
            raise ValueError("motion asset card local interval must be positive")
        if self.media_type == "video" and self.duration_us is None:
            raise ValueError("video motion asset cards require probed duration")
        if self.media_type is not None and self.content_sha256 is not None and self.license_record_id is None:
            raise ValueError("resolved motion asset cards require a license record")
        if self.media_type == "image" and self.loop:
            raise ValueError("image motion asset cards cannot loop")
        return self


def motion_graphic_word_count(text: str) -> int:
    """Count visible words without letting whitespace consume animation slots."""
    return max(1, len([item for item in re.split(r"\s+", text.strip()) if item]))


def motion_graphic_interval_frames(start_us: int, end_us: int) -> int:
    """Frame count for the canonical half-open 30/1 production grid.

    This is the difference between the canonical frame boundaries, not the floor of the duration
    times 30: those two disagree whenever a boundary is not frame-aligned, and the renderer reads
    the boundaries (`frameAtOrAfter(end) - frameAtOrAfter(start)`). Both sides now use the same
    repository timing helper, so an event cannot be authorized for a span the renderer will not
    paint.
    """
    if end_us <= start_us:
        return 1
    cap = 10**9
    span = frame_at_or_after(end_us, cap) - frame_at_or_after(start_us, cap)
    return max(1, span)


class MotionRecipe(Versioned):
    """An allowlisted recipe routed to a local Remotion component."""

    recipe_id: EntityId
    reference_id: EntityId
    recipe_version: str = Field(min_length=1, max_length=40)
    state: Literal["reference_only", "experimental", "approved", "blocked"]
    scene_intents: list[str] = Field(min_length=1, max_length=12)
    purposes: list[MotionPurpose] = Field(min_length=1, max_length=4)
    component_id: str = Field(pattern=r"^[A-Za-z0-9._:-]{1,100}$")
    fallback_component_id: str = Field(pattern=r"^[A-Za-z0-9._:-]{1,100}$")
    duration_min_us: Microseconds
    duration_max_us: Microseconds
    attention_cost: Literal["low", "medium", "high"]
    readability_risk: Literal["low", "medium", "high"]
    supports_rtl: bool
    supports_captions: bool
    compatible_languages: list[str] = Field(default_factory=list, max_length=32)
    compatible_profiles: list[str] = Field(default_factory=list, max_length=32)
    required_inputs: list[str] = Field(default_factory=list, max_length=16)
    optional_inputs: list[str] = Field(default_factory=list, max_length=16)
    parameters: list[MotionParameter] = Field(default_factory=list, max_length=32)
    overuse_warning: str = Field(min_length=1, max_length=500)
    local_modifications: list[str] = Field(default_factory=list, max_length=16)
    recipe_sha256: str = Field(pattern=_SHA)

    @field_validator(
        "scene_intents",
        "compatible_languages",
        "compatible_profiles",
        "required_inputs",
        "optional_inputs",
    )
    @classmethod
    def recipe_values_are_plain(cls, values: list[str]) -> list[str]:
        return [value.strip() for value in values if value.strip()]

    @model_validator(mode="after")
    def recipe_is_bounded(self) -> Self:
        if self.duration_max_us < self.duration_min_us:
            raise ValueError("motion recipe duration_max_us must be >= duration_min_us")
        names = [parameter.name for parameter in self.parameters]
        if len(names) != len(set(names)):
            raise ValueError("motion recipe parameter names must be unique")
        if self.state == "approved" and self.reference_id.startswith("unverified"):
            raise ValueError("approved motion recipe cannot use an unverified reference")
        if self.component_id == self.fallback_component_id:
            raise ValueError("motion recipe fallback must be distinct from primary component")
        return self


class MotionCatalogDocument(Versioned):
    """Strict local catalog consumed by direction planning."""

    references: list[MotionReference] = Field(default_factory=list, max_length=128)
    recipes: list[MotionRecipe] = Field(default_factory=list, max_length=256)

    @model_validator(mode="after")
    def references_and_recipes_are_unique(self) -> Self:
        reference_ids = [item.reference_id for item in self.references]
        recipe_ids = [item.recipe_id for item in self.recipes]
        if len(reference_ids) != len(set(reference_ids)):
            raise ValueError("motion reference ids must be unique")
        if len(recipe_ids) != len(set(recipe_ids)):
            raise ValueError("motion recipe ids must be unique")
        reference_set = set(reference_ids)
        if any(item.reference_id not in reference_set for item in self.recipes):
            raise ValueError("motion recipe references an unknown reference")
        return self
