"""Advanced Hero contracts. These do not replace Hero draft v1.

Music is not part of this profile. A face box is geometry, not a speaker.
"""

from __future__ import annotations

import hashlib
import json
import re
from collections.abc import Mapping, Sequence
from typing import Any, Literal, Protocol, Self

from pydantic import AwareDatetime, BaseModel, Field, model_validator

from clipforge.hero.creative_layout import CreativeLayoutError, resolve_sticky_grid_layout
from clipforge.schemas.campaign import CampaignOverlaySpec
from clipforge.schemas.common import EntityId, Microseconds, Versioned
from clipforge.schemas.direction import DirectionDiagramClaim, MotionStyleSpec, SourceNativeText
from clipforge.schemas.editorial import BrollEvent, MotionPurpose, OutputInterval
from clipforge.schemas.motion_catalog import (
    VISUAL_LANGUAGE_COMPONENTS,
    MotionGraphicAssetCard,
    MotionGraphicParameters,
    motion_graphic_interval_frames,
    motion_graphic_word_count,
)
from clipforge.schemas.provenance import ArtifactProvenance
from clipforge.schemas.roles import WorkflowRolePolicy
from clipforge.schemas.time import TimeMapDocument, digest_time_map
from clipforge.schemas.treatment import TreatmentAudioMixResult

_SHA = r"^[0-9a-f]{64}$"
_SAFE_X = 48
_SAFE_Y = 48
_FRAME_W = 1080
_FRAME_H = 1920


def advanced_fingerprint(payload: Mapping[str, Any]) -> str:
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


class ReframingStrategy(Versioned):
    """Named crop strategy. It does not identify a speaker."""

    strategy_id: Literal[
        "contain",
        "center_crop",
        "manual_window",
        "visual_safe_window",
        "multi_face_safe_window",
        "saliency_window",
        "face_follow",
    ]


class ReframingWindow(Versioned):
    """One crop on the visual frame. Coordinates are pixels inside that frame."""

    window_id: EntityId
    strategy_id: ReframingStrategy
    output_start_us: Microseconds
    output_end_us: Microseconds
    source_x: int = Field(ge=0)
    source_y: int = Field(ge=0)
    source_width: int = Field(ge=1)
    source_height: int = Field(ge=1)
    frame_width: int = Field(ge=1)
    frame_height: int = Field(ge=1)

    @model_validator(mode="after")
    def window_is_inside(self) -> Self:
        if self.output_end_us <= self.output_start_us:
            raise ValueError("reframing window duration must be positive")
        if self.source_x + self.source_width > self.frame_width:
            raise ValueError("reframing window extends past the visual frame width")
        if self.source_y + self.source_height > self.frame_height:
            raise ValueError("reframing window extends past the visual frame height")
        return self


class CaptionWordTiming(Versioned):
    """One forced word inside a grouped Advanced Hero caption."""

    word_id: EntityId
    text: str = Field(min_length=1, max_length=200)
    output_start_us: Microseconds
    output_end_us: Microseconds
    output_start_frame: int = Field(ge=0)
    output_end_frame_exclusive: int = Field(ge=1)
    verification_status: Literal["unverified", "correct", "incorrect"] = "unverified"
    source_word_ids: list[EntityId] = Field(default_factory=list)

    @model_validator(mode="after")
    def interval_is_positive(self) -> Self:
        if self.output_end_us <= self.output_start_us:
            raise ValueError("caption word microsecond interval must be positive")
        if self.output_end_frame_exclusive <= self.output_start_frame:
            raise ValueError("caption word frame interval must be positive and half-open")
        return self


class TypographyEvent(Versioned):
    """On-screen text copied from alignment or a validated payload. It is not HTML."""

    event_id: EntityId
    interval: OutputInterval
    purpose: MotionPurpose
    component_id: str = Field(min_length=1, max_length=80)
    text: str = Field(min_length=1, max_length=80)
    x: int = Field(ge=_SAFE_X, le=_FRAME_W - _SAFE_X)
    y: int = Field(ge=_SAFE_Y, le=_FRAME_H - _SAFE_Y)
    font_size: int = Field(ge=24, le=160)
    color: Literal["#ffffff"] = "#ffffff"
    emoji: (
        Literal[
            "📖",
            "💡",
            "🎯",
            "✨",
            "⚡",
            "🧠",
            "✅",
            "🔎",
            "🕌",
            "😂",
            "😮",
            "😢",
            "🤩",
            "👏",
            "❤️",
            "🔥",
            "😄",
        ]
        | None
    ) = None
    words: list[CaptionWordTiming] = Field(default_factory=list)

    @model_validator(mode="after")
    def box_stays_in_safe_area(self) -> Self:
        if "<" in self.component_id or ">" in self.component_id:
            raise ValueError("typography component id must be plain text")
        if self.y + self.font_size > _FRAME_H - _SAFE_Y:
            raise ValueError("typography extends below the safe area")
        if self.component_id.startswith("caption-") and not self.words:
            raise ValueError("advanced captions require forced word timing")
        if self.component_id == "context-line-v1" and self.emoji is None:
            raise ValueError("context-line-v1 requires an allowlisted emoji")
        for word in self.words:
            if word.output_start_us < self.interval.output_start_us:
                raise ValueError("caption word starts before its cue")
            if word.output_end_us > self.interval.output_end_us:
                raise ValueError("caption word ends after its cue")
        return self


class DiagramPayload(Versioned):
    """Structured diagram facts. Unknown keys are rejected by the base model."""

    kind: Literal["number_comparison", "two_step", "callout"]
    left_label: str = Field(min_length=1, max_length=40)
    right_label: str = Field(min_length=1, max_length=40)
    left_value: int = Field(ge=0, le=1_000_000_000)
    right_value: int = Field(ge=0, le=1_000_000_000)
    # Optional exact display strings preserve currency, decimal, and unit text.
    # Numeric magnitudes remain for proportional geometry when a grounded
    # comparison is explicitly supplied.
    left_display: str | None = Field(default=None, min_length=1, max_length=40)
    right_display: str | None = Field(default=None, min_length=1, max_length=40)
    # The evidence chain travels with the payload, so authorization, render input and QA
    # can all see which record each printed number came from.
    claims: list[DirectionDiagramClaim] = Field(default_factory=list, max_length=2)

    @model_validator(mode="after")
    def claims_agree_with_the_payload(self) -> Self:
        sides = [claim.side for claim in self.claims]
        if len(sides) != len(set(sides)):
            raise ValueError("diagram payload carries two claims for one side")
        values = {"left": self.left_value, "right": self.right_value}
        displays = {"left": self.left_display, "right": self.right_display}
        for claim in self.claims:
            if claim.value != values[claim.side]:
                raise ValueError(f"diagram claim value {claim.value} disagrees with the {claim.side} value")
            declared = displays[claim.side]
            if declared is not None and declared != claim.display:
                raise ValueError("diagram claim display disagrees with the payload display")
        return self


class CollisionVerdict(BaseModel):
    """What a diagram's placement was certified against.

    A placement checked against caption boxes the renderer drew is verified. A placement checked
    against the plate model is not: the model may be right, but nothing in it was measured. The
    verdict travels with the event rather than in a plan-level list, because a list of warnings does
    not say which placement it belongs to, and any count is derived from the events.
    """

    state: Literal["verified", "collision_unverified", "no_captions"]
    modelled_ids: list[str] = Field(default_factory=list)


class DiagramEvent(Versioned):
    """A local diagram. Geometry is numbers, not an SVG or HTML string."""

    event_id: EntityId
    interval: OutputInterval
    purpose: MotionPurpose
    component_id: str = Field(min_length=1, max_length=80)
    payload: DiagramPayload
    x: int = Field(ge=_SAFE_X)
    y: int = Field(ge=_SAFE_Y)
    width: int = Field(ge=80, le=900)
    height: int = Field(ge=80, le=600)
    collision_verdict: CollisionVerdict | None = None

    @model_validator(mode="after")
    def box_stays_in_safe_area(self) -> Self:
        if self.payload.kind != "number_comparison":
            raise ValueError(f"unsupported production diagram kind: {self.payload.kind}")
        if self.x + self.width > _FRAME_W - _SAFE_X:
            raise ValueError("diagram extends past the safe area width")
        if self.y + self.height > _FRAME_H - _SAFE_Y:
            raise ValueError("diagram extends past the safe area height")
        return self


class MotionGraphicEvent(Versioned):
    """One source-grounded native Remotion illustration.

    The template is an allowlisted renderer component, never operator-supplied
    JSX, SVG, CSS, or a remote asset.  Text and evidence stay in the typed plan
    so a visual cannot become a free-floating unsupported claim.
    """

    event_id: EntityId
    template: Literal[
        "credit_card",
        "travel_postcard",
        "business_identity",
        "business_spotlight",
        "quran_challenge",
        "kinetic_typography",
        "image_reveal",
        "mask_reveal",
        "text_stack_3d",
        "sticky_grid",
        "visual_language",
    ]
    interval: OutputInterval
    purpose: MotionPurpose
    source_evidence_ids: list[EntityId] = Field(min_length=1)
    display_text: str = Field(min_length=1, max_length=100)
    # Whether a visual language graphic owns the frame or sits inside a box. Declared, never inferred
    # from whether geometry happens to be set: the renderer ignored a declared box for a whole round
    # while the plan-time geometry check approved the numbers it was never given. A full_frame graphic
    # carries the frame's own box and nothing else, so "declared a box and drew full-frame" cannot be
    # expressed; an inset must carry a real region. Other templates are unaffected and declare none.
    presentation: Literal["full_frame", "inset"] | None = None
    x: int = Field(ge=0, le=812)
    y: int = Field(ge=0, le=1240)
    # 320x240 is the smallest box an inset may declare, in step with MIN_INSET_BOX in
    # apps/renderer/src/languages/presentation.ts: the floor is the graphic's share of the frame, not
    # only its type size, because at 220x180 the type met the floor and the element still read as a
    # speck. The two numbers move together or the plan and the renderer disagree about the floor.
    width: int = Field(ge=320, le=_FRAME_W)
    height: int = Field(ge=240, le=_FRAME_H)
    recipe_id: EntityId | None = None
    recipe_version: str | None = Field(default=None, min_length=1, max_length=40)
    recipe_sha256: str | None = Field(default=None, pattern=_SHA)
    resolved_recipe_id: EntityId | None = None
    resolved_component_id: str | None = Field(default=None, max_length=100)
    resolution_reason: Literal["primary_available", "reviewed_fallback"] | None = None
    geometry_dependency_sha256: str | None = Field(default=None, pattern=_SHA)
    component_id: (
        Literal[
            "motion-kinetic-typography-v1",
            "motion-image-expansion-reveal-v1",
            "motion-geometric-mask-reveal-v1",
            "motion-text-stack-3d-v1",
            "motion-sticky-grid-v1",
            "motion-visual-language-swiss-v1",
            "motion-visual-language-whiteboard-v1",
            "motion-visual-language-iso-v1",
            "motion-visual-language-keynote-v1",
            "motion-visual-language-blueprint-v1",
            "motion-visual-language-pictogram-v1",
        ]
        | None
    ) = None
    asset_id: EntityId | None = None
    asset_media_type: Literal["image", "video"] | None = None
    asset_source_in_us: Microseconds = Field(default=0, ge=0)
    asset_duration_us: Microseconds | None = Field(default=None, ge=1)
    asset_loop: bool = False
    parameters: MotionGraphicParameters | None = None
    language: str | None = Field(default=None, max_length=20)
    asset_cards: list[MotionGraphicAssetCard] = Field(default_factory=list, max_length=4)
    # The direction's semantic content for a visual-language event. Carried through the plan so the
    # renderer draws the authorized scene instead of the demo scene it used to hardcode.
    scene_id: str | None = Field(default=None, min_length=1, max_length=120)
    scene_sha256: str | None = Field(default=None, pattern=_SHA)
    scene: dict[str, Any] | None = None

    @model_validator(mode="after")
    def stays_in_graphic_region(self) -> Self:
        # Bound creative recipes always carry an effective parameter set.  A
        # missing object must not skip timing, geometry, or renderer-default
        # validation; legacy unbound illustration events remain readable.
        if (
            self.recipe_id is not None
            and self.parameters is None
            and self.template
            in {
                "kinetic_typography",
                "image_reveal",
                "mask_reveal",
                "text_stack_3d",
                "sticky_grid",
                "visual_language",
            }
        ):
            self.parameters = MotionGraphicParameters(parameter_set=self.template)
        if self.template == "visual_language":
            if self.presentation is None:
                raise ValueError(
                    "a visual language graphic must declare its presentation: full_frame owns the "
                    "frame, inset occupies its declared box"
                )
            if self.presentation == "full_frame":
                if (self.x, self.y, self.width, self.height) != (0, 0, _FRAME_W, _FRAME_H):
                    raise ValueError(
                        "a full_frame graphic owns the frame, so its box must be the frame itself; a "
                        "region on a full_frame graphic is a contradiction, not a smaller drawing"
                    )
            elif self.x + self.width > _FRAME_W - _SAFE_X:
                raise ValueError("inset motion graphic extends past the safe area width")
            elif self.y + self.height > 1480:
                raise ValueError("inset motion graphic extends into the reserved caption lane")
        else:
            if self.presentation is not None:
                raise ValueError("only a visual language graphic declares a presentation")
            if self.x + self.width > _FRAME_W - _SAFE_X:
                raise ValueError("motion graphic extends past the safe area width")
            if self.y + self.height > 1480:
                raise ValueError("motion graphic extends into the reserved caption lane")
        if self.recipe_id is None:
            if any(
                value is not None
                for value in (self.recipe_version, self.recipe_sha256, self.component_id, self.parameters)
            ):
                raise ValueError("motion graphic recipe fields require recipe_id")
        elif self.component_id is None or self.recipe_version is None or self.recipe_sha256 is None:
            raise ValueError("bound motion graphic recipes require version, fingerprint, and component")
        elif (
            self.resolved_recipe_id is None
            or self.resolved_component_id is None
            or self.resolution_reason is None
            or self.geometry_dependency_sha256 is None
        ):
            raise ValueError(
                "bound motion graphic recipes require pre-authorization resolution and geometry evidence"
            )
        elif self.resolved_recipe_id != self.recipe_id or self.resolved_component_id != self.component_id:
            raise ValueError("motion graphic resolution does not match the requested recipe")
        if self.recipe_id is not None and not self.language:
            raise ValueError("bound motion graphic recipes require the authoritative language context")
        if self.template == "kinetic_typography" and self.component_id != "motion-kinetic-typography-v1":
            raise ValueError("kinetic typography must use its admitted component")
        if self.template == "image_reveal" and self.component_id != "motion-image-expansion-reveal-v1":
            raise ValueError("image reveal must use its admitted component")
        if self.template == "mask_reveal" and self.component_id != "motion-geometric-mask-reveal-v1":
            raise ValueError("mask reveal must use its admitted component")
        if self.template == "text_stack_3d" and self.component_id != "motion-text-stack-3d-v1":
            raise ValueError("text stack must use its admitted component")
        if self.template == "sticky_grid" and self.component_id != "motion-sticky-grid-v1":
            raise ValueError("sticky grid must use its admitted component")
        if self.template == "visual_language":
            if self.component_id is None or self.parameters is None:
                raise ValueError("visual language graphics require their admitted component and parameter set")
            admitted = VISUAL_LANGUAGE_COMPONENTS.get(self.parameters.visual_language)
            if admitted != self.component_id:
                raise ValueError(
                    f"visual language {self.parameters.visual_language} must use its admitted component"
                )
        if self.scene is not None:
            if self.template != "visual_language":
                raise ValueError(f"{self.template} graphics cannot carry a visual language scene")
            if self.scene_id is None or self.scene_sha256 is None:
                raise ValueError("a visual language scene requires its id and digest")
            digest = hashlib.sha256(
                json.dumps(self.scene, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
            ).hexdigest()
            if digest != self.scene_sha256:
                raise ValueError("visual language scene digest does not match its content")
        if self.template in {"image_reveal", "mask_reveal", "sticky_grid"} and self.asset_id is None:
            raise ValueError("asset motion graphics require a bound graphic asset")
        if self.template in {"image_reveal", "mask_reveal", "sticky_grid"} and self.asset_media_type is None:
            raise ValueError("asset motion graphics require verified media type")
        if self.template == "sticky_grid" and self.asset_cards:
            if len({card.card_id for card in self.asset_cards}) != len(self.asset_cards):
                raise ValueError("motion asset card ids must be unique")
            if len({card.asset_id for card in self.asset_cards}) != len(self.asset_cards):
                raise ValueError("motion asset cards must bind distinct assets")
            if any(card.content_sha256 is None or card.license_record_id is None for card in self.asset_cards):
                raise ValueError("resolved sticky-grid cards require content and license evidence")
            if self.asset_id is None:
                self.asset_id = self.asset_cards[0].asset_id
            # A card plays its own media inside its own window, so the window has to sit
            # inside the graphic: a card that starts after the graphic ends would play
            # nothing, and one that runs past the end would be cut mid-frame.
            if self.parameters is not None:
                frames = self.parameters.duration_frames
                for card in self.asset_cards:
                    if card.local_start_frame >= frames:
                        raise ValueError(
                            f"sticky grid card {card.card_id} starts at {card.local_start_frame}, "
                            f"past the {frames}-frame graphic"
                        )
                    end = card.local_end_frame_exclusive
                    if end is not None and not (card.local_start_frame < end <= frames):
                        raise ValueError(
                            f"sticky grid card {card.card_id} window "
                            f"{card.local_start_frame}-{end} is outside the {frames}-frame graphic"
                        )
                if len(self.asset_cards) > self.parameters.grid_count:
                    raise ValueError("sticky grid binds more card assets than the grid has cards")
        if self.asset_media_type == "video" and self.asset_duration_us is None:
            raise ValueError("video motion graphics require probed media duration")
        if self.template in {"kinetic_typography", "text_stack_3d", "visual_language"} and (
            self.asset_source_in_us or self.asset_duration_us is not None or self.asset_loop
        ):
            raise ValueError("kinetic typography cannot carry visual asset timing")
        if self.asset_duration_us is not None and self.asset_source_in_us >= self.asset_duration_us:
            raise ValueError("creative motion asset source-in must be before its declared duration")
        if (
            self.parameters is not None
            and self.recipe_id is not None
            and self.template
            in {
                "kinetic_typography",
                "image_reveal",
                "mask_reveal",
                "text_stack_3d",
                "sticky_grid",
                "visual_language",
            }
        ):
            self.parameters = self.parameters.effective_for_template(self.template)
        if self.template in {"image_reveal", "mask_reveal"} and self.parameters is not None:
            params = self.parameters
            if self.template == "image_reveal":
                # The reveal moves a rectangle, so validate the conservative
                # union of its start and end boxes, including a small shadow /
                # border margin. Checking only the final rectangle is unsafe.
                margin = 16
                min_x = min(params.thumbnail_x, self.x) - margin
                min_y = min(params.thumbnail_y, self.y) - margin
                max_x = max(params.thumbnail_x + params.thumbnail_width, self.x + self.width) + margin
                max_y = max(params.thumbnail_y + params.thumbnail_height, self.y + self.height) + margin
            else:
                min_x = self.x - 16
                min_y = self.y - 16
                max_x = self.x + self.width + 16
                max_y = self.y + self.height + 16
            if min_x < _SAFE_X or max_x > _FRAME_W - _SAFE_X or min_y < 270 or max_y > 1480:
                raise ValueError("creative motion starting rectangle is outside the protected graphic region")
        if self.template == "kinetic_typography" and self.parameters is not None:
            travel = self.parameters.translate_px
            if self.x - travel < _SAFE_X or self.x + self.width + travel > _FRAME_W - _SAFE_X:
                raise ValueError("kinetic typography trajectory crosses the horizontal safe region")
            if self.y - travel < 270 or self.y + self.height + travel > 1480:
                raise ValueError("kinetic typography trajectory crosses the protected caption region")
        if self.template == "sticky_grid" and self.parameters is not None:
            # The declared box must hold the requested cards at the renderer's
            # real minimum size. Clamping a card past the box is not allowed.
            try:
                resolve_sticky_grid_layout(
                    axis=self.parameters.grid_axis,
                    count=self.parameters.grid_count,
                    gap_px=self.parameters.grid_gap_px,
                    width=self.width,
                    height=self.height,
                )
            except CreativeLayoutError as exc:
                raise ValueError(str(exc)) from exc
        if self.template != "text_stack_3d" and self.width > 840:
            raise ValueError(f"{self.template} width {self.width} exceeds the admitted 840 px")
        if self.template in {"text_stack_3d", "sticky_grid"} and self.parameters is not None:
            left, top, right, bottom = motion_graphic_occupied_bounds(
                template=self.template,
                x=self.x,
                y=self.y,
                width=self.width,
                height=self.height,
                parameters=self.parameters,
                safe_region_id="platform-resilient-portrait-v1",
            )
            if self.template == "text_stack_3d":
                # The stack owns the full caption-safe width: its declared box may
                # span 48-1032, because a four-word Arabic line at body scale does
                # not fit 420 px. The depth and rotation envelope still may not
                # cross the protected bottom at 1320 or leave the frame vertically.
                if self.x < _SAFE_X or self.x + self.width > _FRAME_W - _SAFE_X:
                    raise ValueError(
                        "text_stack_3d declared box leaves the caption-safe width "
                        f"({self.x}-{self.x + self.width}, permitted {_SAFE_X}-{_FRAME_W - _SAFE_X})"
                    )
                if top < 270 or bottom > 1320:
                    raise ValueError(
                        f"text_stack_3d trajectory crosses the protected graphic region "
                        f"(occupied {top}-{bottom}, permitted 270-1320)"
                    )
                declared_size = min(112, max(38, round(self.height * 0.25)))
                if declared_size < 48:
                    raise ValueError(
                        "text_stack_3d declared type size is below the 48 px body scale: "
                        f"height {self.height} declares {declared_size} px"
                    )
                # The renderer refuses a stack whose depth and rotation leave no content box.
                # Check the same arithmetic here so an unplaceable combination is refused while
                # the direction is validated instead of at render, after authorization.
                if self.parameters is not None:
                    from clipforge.hero.creative_layout import text_stack_content_box

                    text_stack_content_box(
                        width=self.width,
                        height=self.height,
                        depth_px=self.parameters.depth_px,
                        layer_count=self.parameters.layer_count,
                        perspective_permille=self.parameters.perspective_permille,
                        rotation_x_deg=self.parameters.rotation_x_deg,
                        rotation_y_deg=self.parameters.rotation_y_deg,
                    )
            elif left < _SAFE_X or right > _FRAME_W - _SAFE_X or top < 270 or bottom > 1320:
                raise ValueError(f"{self.template} trajectory crosses the protected graphic region")
        if self.recipe_id is not None and self.geometry_dependency_sha256 is not None:
            expected_geometry = motion_graphic_geometry_digest(
                template=self.template,
                recipe_id=self.recipe_id,
                component_id=self.component_id or "",
                interval=self.interval,
                x=self.x,
                y=self.y,
                width=self.width,
                height=self.height,
                parameters=self.parameters,
                safe_region_id="platform-resilient-portrait-v1",
                language=self.language,
                asset_source_in_us=self.asset_source_in_us,
                asset_duration_us=self.asset_duration_us,
                asset_loop=self.asset_loop,
                asset_cards=self.asset_cards,
            )
            if self.geometry_dependency_sha256 != expected_geometry:
                raise ValueError("motion graphic geometry evidence is stale")
        if self.parameters is not None:
            self.parameters.validate_for_template(self.template)
            if self.recipe_id is not None and self.parameters.parameter_set != self.template:
                raise ValueError("motion parameters must declare the selected component parameter set")
            if self.template == "kinetic_typography":
                span_frames = motion_graphic_interval_frames(
                    self.interval.output_start_us, self.interval.output_end_us
                )
                needed = (
                    self.parameters.duration_frames
                    + self.parameters.stagger_frames * (motion_graphic_word_count(self.display_text) - 1)
                    + self.parameters.read_hold_frames
                    + self.parameters.exit_frames
                )
                if needed > span_frames:
                    raise ValueError(
                        "kinetic typography entrance does not fit its authorized interval; "
                        f"needs {needed} frames but has {span_frames}"
                    )
            elif self.template == "text_stack_3d":
                # The stack's layers enter together (no per-layer stagger; the
                # renderer reads a single progress value), so the envelope is
                # entrance + the promised read hold + exit. The old check counted
                # entrance + exit only and silently dropped the hold the direction
                # asks for, so a stack could settle with no settled frame at all.
                span_frames = motion_graphic_interval_frames(
                    self.interval.output_start_us, self.interval.output_end_us
                )
                needed = (
                    self.parameters.duration_frames
                    + self.parameters.read_hold_frames
                    + self.parameters.exit_frames
                )
                if needed > span_frames:
                    raise ValueError(
                        "text stack entrance does not fit its authorized interval: "
                        f"entrance {self.parameters.duration_frames} + read hold "
                        f"{self.parameters.read_hold_frames} + exit {self.parameters.exit_frames} needs "
                        f"{needed} frames, the interval has {span_frames}"
                    )
            elif self.template in {"image_reveal", "mask_reveal", "sticky_grid"}:
                span_frames = motion_graphic_interval_frames(
                    self.interval.output_start_us, self.interval.output_end_us
                )
                needed = self.parameters.duration_frames + self.parameters.exit_frames
                if needed > span_frames:
                    raise ValueError(
                        f"{self.template} treatment does not fit its authorized interval; "
                        f"needs {needed} frames but has {span_frames}"
                    )
        return self


def motion_graphic_geometry_digest(
    *,
    template: str,
    recipe_id: str,
    component_id: str,
    interval: OutputInterval,
    x: int,
    y: int,
    width: int,
    height: int,
    parameters: MotionGraphicParameters | None,
    safe_region_id: str,
    language: str | None,
    asset_source_in_us: Microseconds = 0,
    asset_duration_us: Microseconds | None = None,
    asset_loop: bool = False,
    asset_cards: list[MotionGraphicAssetCard] | None = None,
) -> str:
    """Hash normalized motion geometry and timing before render authorization."""
    return advanced_fingerprint(
        {
            "template": template,
            "recipe_id": recipe_id,
            "component_id": component_id,
            "interval": interval.model_dump(mode="json"),
            "box": {"x": x, "y": y, "width": width, "height": height},
            "parameters": parameters.model_dump(mode="json") if parameters else None,
            "safe_region_id": safe_region_id,
            "language": language,
            "asset_source_in_us": asset_source_in_us,
            "asset_duration_us": asset_duration_us,
            "asset_loop": asset_loop,
            "asset_cards": [card.model_dump(mode="json") for card in (asset_cards or [])],
        }
    )


def motion_graphic_occupied_bounds(
    *,
    template: str,
    x: int,
    y: int,
    width: int,
    height: int,
    parameters: MotionGraphicParameters | None,
    safe_region_id: str,
) -> tuple[int, int, int, int]:
    """Return a conservative output-space envelope for the admitted effect.

    The margin covers the largest local decoration in the initial tranche.
    Image reveals union their measured start and final rectangles. Typography
    includes translation, blur, shadow and the stretching envelope.
    """
    params = parameters
    if params is not None and template in {
        "kinetic_typography",
        "image_reveal",
        "mask_reveal",
        "text_stack_3d",
        "sticky_grid",
    }:
        params = params.effective_for_template(template)
    margin = 40
    if template == "image_reveal" and params is not None:
        left = min(params.thumbnail_x, x) - margin
        top = min(params.thumbnail_y, y) - margin
        right = max(params.thumbnail_x + params.thumbnail_width, x + width) + margin
        bottom = max(params.thumbnail_y + params.thumbnail_height, y + height) + margin
    elif template == "kinetic_typography" and params is not None:
        travel = params.translate_px + margin
        stretch_x = round(width * 0.06) if params.variant == "stretching" else 0
        left = x - travel - stretch_x
        top = y - travel - margin
        right = x + width + travel + stretch_x
        bottom = y + height + travel + margin
    elif template == "text_stack_3d" and params is not None:
        depth = params.depth_px * params.layer_count + margin
        # The perspective treatment is deliberately bounded; this envelope is
        # conservative for the admitted +/-20 degree rotations.
        rotation_margin = round(max(width, height) * 0.08)
        left = x - depth - rotation_margin
        top = y - depth - rotation_margin
        right = x + width + depth + rotation_margin
        bottom = y + height + depth + rotation_margin
    elif template == "sticky_grid" and params is not None:
        # One resolver owns this geometry for validation and rendering. Cards
        # never exceed the declared box, and the occupied extent includes the
        # border, shadow and the entry travel that starts outside the grid.
        layout = resolve_sticky_grid_layout(
            axis=params.grid_axis,
            count=params.grid_count,
            gap_px=params.grid_gap_px,
            width=width,
            height=height,
        )
        left = x + layout.occupied_left
        top = y + layout.occupied_top
        right = x + layout.occupied_right
        bottom = y + layout.occupied_bottom
    else:
        left = x - margin
        top = y - margin
        right = x + width + margin
        bottom = y + height + margin
    if safe_region_id == "platform-resilient-portrait-v1":
        bottom = max(bottom, y + height)
    return left, top, right, bottom


class CameraMotionEvent(Versioned):
    """A deterministic output-space camera move selected by direction."""

    event_id: EntityId
    interval: OutputInterval
    intent: Literal["orient", "follow", "reveal", "emphasize", "transition", "settle"]
    path: Literal["hold", "push_in", "pull_out", "pan_x", "pan_y", "drift", "parallax", "match_cut"]
    target_x_permille: int = Field(default=500, ge=0, le=1000)
    target_y_permille: int = Field(default=500, ge=0, le=1000)
    scale_start_permille: int = Field(default=1000, ge=1000, le=1140)
    scale_end_permille: int = Field(default=1000, ge=1000, le=1140)
    travel_px: int = Field(default=0, ge=0, le=194)
    intensity: Literal["quiet", "gentle", "active", "peak"] = "gentle"
    easing: Literal["linear", "ease_out_cubic", "ease_in_out_cubic"] = "ease_in_out_cubic"
    source_evidence_ids: list[EntityId] = Field(default_factory=list, max_length=16)

    @model_validator(mode="after")
    def camera_event_is_bounded(self) -> Self:
        if self.path == "hold" and (
            self.scale_start_permille != 1000 or self.scale_end_permille != 1000 or self.travel_px != 0
        ):
            raise ValueError("hold camera event cannot change scale or travel")
        envelopes = {"quiet": (64, 1060), "gentle": (96, 1080), "active": (144, 1110), "peak": (194, 1140)}
        max_travel, max_scale = envelopes[self.intensity]
        if self.travel_px > max_travel or max(self.scale_start_permille, self.scale_end_permille) > max_scale:
            raise ValueError(f"{self.intensity} camera event exceeds its envelope")
        if self.path == "push_in" and self.scale_end_permille < self.scale_start_permille:
            raise ValueError("push_in camera event must not zoom out")
        if self.path == "pull_out" and self.scale_end_permille > self.scale_start_permille:
            raise ValueError("pull_out camera event must not zoom in")
        if (
            self.path in {"pan_x", "pan_y", "drift", "match_cut"}
            and self.scale_start_permille != self.scale_end_permille
        ):
            raise ValueError(f"{self.path} camera event cannot change scale")
        if self.path != "hold" and self.travel_px == 0 and self.scale_start_permille == self.scale_end_permille:
            raise ValueError("a non-hold camera event must have a bounded movement")
        return self


class AssetBinding(Versioned):
    """Rights-cleared local asset used by one advanced plan. No filesystem path."""

    asset_id: EntityId
    project_id: EntityId
    kind: Literal["graphic", "audio"]
    media_type: Literal["image", "video", "audio"] = "video"
    media_duration_us: Microseconds | None = Field(default=None, ge=1)
    sha256: str = Field(pattern=_SHA)
    license_record_id: EntityId
    license_status: Literal["owned", "licensed", "campaign_provided"]
    provenance_sha256: str = Field(pattern=_SHA)
    display_name: str = Field(min_length=1, max_length=80)

    @model_validator(mode="after")
    def media_type_matches_kind(self) -> Self:
        if self.kind == "graphic" and self.media_type == "audio":
            raise ValueError("audio media cannot be bound as a visual graphic asset")
        if self.kind == "audio" and self.media_type != "audio":
            raise ValueError("audio asset bindings must declare audio media_type")
        return self


class AudioMixEvent(Versioned):
    """One SFX cue. Music is not a role in this schema."""

    event_id: EntityId
    interval: OutputInterval
    asset_id: EntityId
    role: Literal["sfx"] = "sfx"
    gain_db: float = Field(ge=-24, le=6)
    sfx_source_in_us: Microseconds = Field(default=0, ge=0)
    fade_in_us: Microseconds = Field(default=20_000, ge=0, le=100_000)
    fade_out_us: Microseconds = Field(default=60_000, ge=0, le=200_000)
    # A clean production plan must bind a sound effect to source-grounded
    # evidence. Empty values are retained only so older immutable plans remain
    # readable; the production render gate rejects them.
    source_evidence_ids: list[EntityId] = Field(default_factory=list)
    purpose: MotionPurpose | None = None
    relevance_note: str = Field(default="", max_length=500)


class EmphasisEvent(Versioned):
    """One forced word selected by a named rule. Text is copied."""

    event_id: EntityId
    word_id: EntityId
    text: str = Field(min_length=1, max_length=200)
    output_start_us: Microseconds
    output_end_us: Microseconds
    output_start_frame: int = Field(ge=0)
    output_end_frame_exclusive: int = Field(ge=1)
    purpose: MotionPurpose
    rule_id: Literal["number_or_currency", "terminal_punctuation", "diagram_label"]


class TransitionEvent(Versioned):
    """A short, deterministic bridge at a reviewed TimeMap cut."""

    event_id: EntityId
    interval: OutputInterval
    purpose: Literal[MotionPurpose.VISUAL_REVEAL] = MotionPurpose.VISUAL_REVEAL
    style: Literal["clean_cut_v1", "concat_push_v1", "concat_blur_dissolve_v1"] = "clean_cut_v1"
    source_evidence_ids: list[EntityId] = Field(default_factory=list, max_length=16)
    direction_purpose: Literal["cut", "time_shift", "location_change", "reveal", "emphasis", "settle"] = "cut"
    sfx_placement_id: EntityId | None = None


class AdvancedHeroProfile(Versioned):
    """Output-changing advanced Hero settings. This is not hero-draft-v1."""

    profile_id: Literal["advanced-hero-v1"] = "advanced-hero-v1"
    width: Literal[1080] = 1080
    height: Literal[1920] = 1920
    fps_numerator: Literal[30] = 30
    fps_denominator: Literal[1] = 1
    video_codec: Literal["h264"] = "h264"
    pixel_format: Literal["yuv420p"] = "yuv420p"
    audio_codec: Literal["aac"] = "aac"
    audio_sample_rate: Literal[48000] = 48000
    audio_loudness_lufs: float = -16
    audio_true_peak_dbfs: float = -1.5
    audio_lra_lu: float = 11
    narration_duck_db: float = -12
    # SFX are accents under speech, never competing foreground audio.
    sfx_default_gain_db: float = Field(default=-18, ge=-24, le=0)
    sfx_max_gain_db: Literal[-18] = -18
    sfx_fade_in_us: Microseconds = Field(default=20_000, ge=0, le=100_000)
    sfx_fade_out_us: Microseconds = Field(default=60_000, ge=0, le=200_000)
    audio_mix_version: Literal["advanced-audio-mix-v1"] = "advanced-audio-mix-v1"
    background: Literal["neutral-dark-v1"] = "neutral-dark-v1"
    caption_algorithm_version: Literal["advanced-caption-v1", "advanced-caption-clean-v1"] = (
        "advanced-caption-clean-v1"
    )
    typography_version: Literal["advanced-typography-v1", "advanced-typography-clean-v1"] = (
        "advanced-typography-clean-v1"
    )
    diagram_version: Literal["advanced-diagram-v1", "advanced-diagram-grounded-v1"] = (
        "advanced-diagram-grounded-v1"
    )
    motion_graphics_version: Literal["advanced-motion-graphics-v1"] = "advanced-motion-graphics-v1"
    renderer_recipe_version: Literal[
        "advanced-hero-renderer-v1",
        "advanced-hero-renderer-clean-v1",
        "advanced-hero-renderer-directed-v2",
        "advanced-hero-renderer-directed-v3",
        "advanced-hero-renderer-directed-v4",
    ] = "advanced-hero-renderer-directed-v3"
    staging_recipe_version: Literal["time-map-v1-audio-envelope", "time-map-v2-frame-quantized"] = (
        "time-map-v2-frame-quantized"
    )
    motion_library_version: Literal["advanced-motion-v1", "advanced-motion-clean-v1"] = (
        "advanced-motion-clean-v1"
    )
    reframing: ReframingStrategy
    broll_policy: Literal["rights_cleared_local"] = "rights_cleared_local"
    sfx_policy: Literal["rights_cleared_local"] = "rights_cleared_local"
    music_allowed: Literal[False] = False
    # New clean directions require Codex to review display text before a
    # viewer-facing render. Legacy artifacts remain readable through their
    # recorded style and recipe identities.
    codex_speech_review_required: bool = True
    max_broll_events: int = Field(default=4, ge=0, le=8)
    max_sfx_events: int = Field(default=4, ge=0, le=8)
    min_gain_db: Literal[-24] = -24
    max_gain_db: Literal[6] = 6
    duration_tolerance_us: Literal[100_000] = 100_000
    manual_window: ReframingWindow | None = None
    # An explicitly reviewed, ordered crop trajectory. The legacy singular
    # field remains readable so previously recorded profile fingerprints stay
    # verifiable; new plans should prefer this when the source subject moves.
    manual_windows: list[ReframingWindow] = Field(default_factory=list)

    @model_validator(mode="after")
    def manual_window_matches_strategy(self) -> Self:
        if self.reframing.strategy_id == "manual_window":
            if self.manual_window is None and not self.manual_windows:
                raise ValueError("manual_window strategy requires reviewed crop window(s)")
            if self.manual_window is not None and self.manual_windows:
                raise ValueError("choose the legacy singular crop or manual_windows, not both")
        elif self.manual_window is not None or self.manual_windows:
            raise ValueError("a manual window is only stored for the manual_window strategy")
        # The speech-review bypass is an explicit compatibility switch for
        # immutable v1 artifacts only.  New clean/directed recipes must carry
        # Codex's source-grounded display-text review before they can be used
        # for a viewer-facing render.
        if not self.codex_speech_review_required and self.renderer_recipe_version != (
            "advanced-hero-renderer-v1"
        ):
            raise ValueError(
                "codex_speech_review_required may be disabled only for the legacy v1 renderer recipe"
            )
        return self

    def fingerprint(self) -> str:
        payload = self.model_dump(mode="json")
        # Keep old profile digests stable when the additive trajectory field
        # is unused. A populated trajectory is an output-changing dependency.
        if not self.manual_windows:
            payload.pop("manual_windows", None)
        # Round-30 profiles predate the explicit audio policy fields.  Keep
        # their recorded fingerprint verifiable without reinterpreting them;
        # every clean-v1 profile includes the complete current payload.
        if self.renderer_recipe_version == "advanced-hero-renderer-v1":
            for key in (
                "audio_loudness_lufs",
                "audio_true_peak_dbfs",
                "audio_lra_lu",
                "narration_duck_db",
                "sfx_default_gain_db",
                "sfx_max_gain_db",
                "sfx_fade_in_us",
                "sfx_fade_out_us",
                "audio_mix_version",
                "staging_recipe_version",
                "motion_graphics_version",
                "codex_speech_review_required",
            ):
                payload.pop(key, None)
        # v2 predates native illustration events.  Its recorded fingerprints
        # must remain verifiable when a stored profile is read by this build.
        elif self.renderer_recipe_version == "advanced-hero-renderer-directed-v2":
            payload.pop("motion_graphics_version", None)
            payload.pop("codex_speech_review_required", None)
        return advanced_fingerprint(payload)


class FramePaletteSpec(Versioned):
    """Source-bound, allowlisted palette for an editorial frame treatment."""

    analyzer_version: Literal["source-frame-palette-v1"] = "source-frame-palette-v1"
    source_sha256: str = Field(pattern=_SHA)
    family: Literal["olive", "sage", "charcoal"]
    dominant_hex: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    primary_hex: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    accent_hex: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    backdrop_hex: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    backdrop_alt_hex: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    sample_times_us: list[Microseconds] = Field(min_length=1, max_length=8)


class AdvancedHeroRenderInput(Versioned):
    """Facts for one advanced composition. Paths are local staging names, not URLs."""

    composition_id: Literal["AdvancedHeroDraft"] = "AdvancedHeroDraft"
    renderer_recipe_version: Literal[
        "advanced-hero-renderer-v1",
        "advanced-hero-renderer-clean-v1",
        "advanced-hero-renderer-directed-v2",
        "advanced-hero-renderer-directed-v3",
        "advanced-hero-renderer-directed-v4",
    ] = "advanced-hero-renderer-v1"
    candidate_id: EntityId
    advanced_set_id: EntityId
    duration_in_frames: int = Field(ge=1)
    fps_numerator: Literal[30] = 30
    fps_denominator: Literal[1] = 1
    width: Literal[1080] = 1080
    height: Literal[1920] = 1920
    reframing_strategy: str = Field(min_length=1, max_length=40)
    reframing_config_sha256: str = Field(pattern=_SHA)
    profile_fingerprint: str = Field(pattern=_SHA)
    style_id: str = Field(default="legacy-v1", min_length=1, max_length=64)
    style_fingerprint: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    motion_style: MotionStyleSpec | None = None
    frame_style_id: str = Field(default="none-v1", min_length=1, max_length=64)
    frame_backdrop_id: Literal["blurred-source-v1", "palette-solid-v1"] = "blurred-source-v1"
    frame_layout_id: Literal["standard-card-v1", "platform-bleed-v1"] = "standard-card-v1"
    frame_palette: FramePaletteSpec | None = None
    direction_id: str = Field(default="", max_length=128)
    direction_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    treatment_fingerprint: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    treatment_evidence_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    treatment_evidence_relative_path: str = Field(default="", max_length=512)
    treatment_audio_mix: TreatmentAudioMixResult | None = None
    preset_id: str = Field(default="", max_length=64)
    pilot_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    motion_recipe_ids: list[EntityId] = Field(default_factory=list, max_length=16)
    motion_catalog_sha256: str = Field(default="", pattern=r"^$|" + _SHA)
    knowledge_context_id: str = Field(default="", max_length=128)
    knowledge_release_id: str = Field(default="", max_length=128)
    knowledge_context_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    knowledge_decision_trace_id: str = Field(default="", max_length=128)
    knowledge_decision_trace_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    editorial_arc_id: str = Field(default="", max_length=128)
    editorial_arc_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    editorial_arc_review_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    quran_review_id: str = Field(default="", max_length=128)
    quran_review_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    speech_review_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    arabic_corrections_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    caption_alignment_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    safe_region_id: str = Field(default="portrait-safe-v1", min_length=1, max_length=64)
    alignment_sha256: str = Field(pattern=_SHA)
    hero_plan_sha256: str = Field(pattern=_SHA)
    hero_review_status: Literal["approved", "pending"] = "approved"
    advanced_plan_sha256: str = Field(pattern=_SHA)
    base_video_name: Literal["analysis.mp4"] = "analysis.mp4"
    speech_name: Literal["asr.flac"] = "asr.flac"
    campaign_overlay: CampaignOverlaySpec | None = None
    overlay_exclusion_sha256: str = Field(default="", pattern=r"^$|" + _SHA)
    language: str = "en-US"
    captions: list[TypographyEvent] = Field(default_factory=list)
    typography: list[TypographyEvent] = Field(default_factory=list)
    diagrams: list[DiagramEvent] = Field(default_factory=list)
    motion_graphics: list[MotionGraphicEvent] = Field(default_factory=list)
    camera_motion: list[CameraMotionEvent] = Field(default_factory=list)
    source_native_text: list[SourceNativeText] = Field(default_factory=list)
    emphasis: list[EmphasisEvent] = Field(default_factory=list)
    transitions: list[TransitionEvent] = Field(default_factory=list)
    broll: list[BrollEvent] = Field(default_factory=list)
    sfx: list[AudioMixEvent] = Field(default_factory=list)
    windows: list[ReframingWindow] = Field(default_factory=list)
    asset_names: dict[str, str] = Field(default_factory=dict)
    trajectory_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    time_map_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    source_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    output_duration_us: int = Field(default=0, ge=0)
    source_gain_db: float = Field(default=0, ge=-24, le=6)
    narration_gain_db: float = Field(default=0, ge=-24, le=6)
    audio_loudness_lufs: float = -16
    audio_true_peak_dbfs: float = -1.5
    audio_lra_lu: float = 11
    audio_mix_version: Literal["advanced-audio-mix-v1"] = "advanced-audio-mix-v1"
    debug_overlays: Literal[False] = False
    workflow_roles: WorkflowRolePolicy | None = Field(default=None, exclude_if=lambda value: value is None)

    @model_validator(mode="after")
    def local_names_only(self) -> Self:
        if bool(self.knowledge_context_id) != bool(self.knowledge_context_sha256):
            raise ValueError("knowledge context id and hash must be recorded together")
        if bool(self.knowledge_context_id) != bool(self.knowledge_release_id):
            raise ValueError("knowledge context requires a release id")
        if bool(self.knowledge_decision_trace_id) != bool(self.knowledge_decision_trace_sha256):
            raise ValueError("knowledge decision trace id and hash must be recorded together")
        if self.knowledge_decision_trace_id and not self.knowledge_context_id:
            raise ValueError("knowledge decision trace requires a knowledge context")
        if self.motion_style is not None and self.motion_style.style_id != self.style_id:
            raise ValueError("render input motion style does not match style_id")
        if self.treatment_audio_mix is not None and self.treatment_audio_mix.treatment_fingerprint != (
            self.treatment_fingerprint or "0" * 64
        ):
            raise ValueError("render input audio mix is stale against treatment decisions")
        if self.treatment_fingerprint and not self.treatment_evidence_sha256:
            raise ValueError("render input treatment evidence is missing")
        if self.treatment_audio_mix is not None and self.treatment_audio_mix.cue_event_ids != [
            event.event_id for event in self.sfx
        ]:
            raise ValueError("render input audio mix cues do not match SFX events")
        if self.style_id != "legacy-v1" and not self.style_fingerprint:
            raise ValueError("production motion style requires a fingerprint")
        if self.frame_style_id == "auto-source-palette-v1" and self.frame_palette is None:
            raise ValueError("auto-source-palette-v1 requires a source-bound frame palette")
        if self.frame_style_id == "auto-source-palette-v1" and self.frame_layout_id != "platform-bleed-v1":
            raise ValueError("auto-source-palette-v1 requires the platform-bleed frame layout")
        if self.frame_palette is not None and self.frame_palette.source_sha256 != self.source_sha256:
            raise ValueError("frame palette must bind the render source hash")
        if self.frame_style_id != "none-v1" and self.frame_backdrop_id != "palette-solid-v1":
            raise ValueError("framed renders must use the palette backdrop instead of source blur")
        for name in self.asset_names.values():
            lowered = name.lower()
            if lowered.startswith(("http://", "https://")) or ".." in name or name.startswith("/"):
                raise ValueError("advanced asset name must be a staging file name")
        for graphic in self.motion_graphics:
            if graphic.asset_id is not None and graphic.asset_id not in self.asset_names:
                raise ValueError("motion graphic asset is missing from staged asset_names")
            if any(card.asset_id not in self.asset_names for card in graphic.asset_cards):
                raise ValueError("motion graphic card asset is missing from staged asset_names")
        if self.campaign_overlay is not None:
            if self.style_id != "legacy-v1" and not self.overlay_exclusion_sha256:
                raise ValueError("clean campaign overlays require overlay exclusion evidence")
            names = [self.campaign_overlay.watermark_asset_name]
            if self.campaign_overlay.cta_render_mode == "alpha_video_v1":
                names.append(self.campaign_overlay.cta_asset_name)
            elif self.campaign_overlay.cta_frame_prefix is not None:
                names.append(self.campaign_overlay.cta_frame_prefix)
            for name in names:
                if name not in self.asset_names.values():
                    raise ValueError("campaign overlay asset is not present in staged asset_names")
        return self


class AdvancedHeroDraftOutput(Versioned):
    """One rendered advanced draft."""

    candidate_id: EntityId
    rank: int = Field(ge=1)
    hero_review_id: EntityId
    hero_review_digest: str = Field(pattern=_SHA)
    hero_review_status: Literal["approved", "pending"] = "approved"
    alignment_id: EntityId
    alignment_sha256: str = Field(pattern=_SHA)
    hero_plan_id: EntityId
    hero_plan_sha256: str = Field(pattern=_SHA)
    advanced_plan_sha256: str = Field(pattern=_SHA)
    direction_id: str = Field(default="", max_length=128)
    direction_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    treatment_fingerprint: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    treatment_evidence_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    treatment_evidence_relative_path: str = Field(default="", max_length=512)
    treatment_audio_mix: TreatmentAudioMixResult | None = None
    preset_id: str = Field(default="", max_length=64)
    pilot_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    motion_recipe_ids: list[EntityId] = Field(default_factory=list, max_length=16)
    motion_catalog_sha256: str = Field(default="", pattern=r"^$|" + _SHA)
    knowledge_context_id: str = Field(default="", max_length=128)
    knowledge_release_id: str = Field(default="", max_length=128)
    knowledge_context_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    knowledge_decision_trace_id: str = Field(default="", max_length=128)
    knowledge_decision_trace_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    editorial_arc_id: str = Field(default="", max_length=128)
    editorial_arc_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    editorial_arc_review_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    quran_review_id: str = Field(default="", max_length=128)
    quran_review_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    speech_review_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    arabic_corrections_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    caption_alignment_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    style_id: str = Field(default="legacy-v1", min_length=1, max_length=64)
    render_input_sha256: str = Field(pattern=_SHA)
    preview_relative_path: str = Field(min_length=1, max_length=512)
    preview_sha256: str = Field(pattern=_SHA)
    preview_size_bytes: int = Field(ge=1)
    output_duration_us: Microseconds
    width: Literal[1080] = 1080
    height: Literal[1920] = 1920
    output_fps_numerator: Literal[30] = 30
    output_fps_denominator: Literal[1] = 1
    detected_video_codec: str = Field(min_length=1, max_length=40)
    detected_pixel_format: str = Field(min_length=1, max_length=40)
    detected_audio_codec: str = Field(min_length=1, max_length=40)
    detected_audio_sample_rate: int = Field(ge=1)
    detected_duration_us: Microseconds
    duration_error_us: int
    # New directed renders bind decoded cue-edge evidence. Empty values keep
    # historical immutable manifests readable; clean production QA rejects
    # them when the evidence report is absent.
    caption_coverage_relative_path: str = Field(default="", max_length=512)
    caption_coverage_sha256: str = Field(default="", pattern=r"^$|" + _SHA)
    viewer_evidence_relative_path: str = Field(default="", max_length=512)
    viewer_evidence_sha256: str = Field(default="", pattern=r"^$|" + _SHA)
    treatment_audio_measurement_relative_path: str = Field(default="", max_length=512)
    treatment_audio_measurement_sha256: str = Field(default="", pattern=r"^$|" + _SHA)
    overlay_exclusion_relative_path: str = Field(default="", max_length=512)
    overlay_exclusion_sha256: str = Field(default="", pattern=r"^$|" + _SHA)

    @model_validator(mode="after")
    def knowledge_binding_is_complete(self) -> Self:
        if self.treatment_fingerprint and not self.treatment_evidence_sha256:
            raise ValueError("advanced output treatment evidence is missing")
        if bool(self.knowledge_context_id) != bool(self.knowledge_context_sha256):
            raise ValueError("knowledge context id and hash must be recorded together")
        if bool(self.knowledge_context_id) != bool(self.knowledge_release_id):
            raise ValueError("knowledge context requires a release id")
        if bool(self.knowledge_decision_trace_id) != bool(self.knowledge_decision_trace_sha256):
            raise ValueError("knowledge decision trace id and hash must be recorded together")
        if self.knowledge_decision_trace_id and not self.knowledge_context_id:
            raise ValueError("knowledge decision trace requires a knowledge context")
        return self

    @model_validator(mode="after")
    def path_is_contained(self) -> Self:
        parts = self.preview_relative_path.split("/")
        if len(parts) != 3 or parts[0] != "candidates" or parts[2] != "advanced.mp4":
            raise ValueError("advanced preview path must be candidates/<id>/advanced.mp4")
        if parts[1] != self.candidate_id or parts[1] in {"", ".", ".."}:
            raise ValueError("advanced preview path candidate id does not match")
        if bool(self.caption_coverage_relative_path) != bool(self.caption_coverage_sha256):
            raise ValueError("caption evidence path and hash must be recorded together")
        if self.caption_coverage_relative_path and self.caption_coverage_relative_path != (
            f"candidates/{self.candidate_id}/caption-coverage.json"
        ):
            raise ValueError("caption evidence must belong to this candidate")
        if bool(self.viewer_evidence_relative_path) != bool(self.viewer_evidence_sha256):
            raise ValueError("viewer evidence path and hash must be recorded together")
        if self.viewer_evidence_relative_path and self.viewer_evidence_relative_path != (
            f"candidates/{self.candidate_id}/viewer-evidence/bundle.json"
        ):
            raise ValueError("viewer evidence must belong to this candidate")
        if bool(self.treatment_audio_measurement_relative_path) != bool(
            self.treatment_audio_measurement_sha256
        ):
            raise ValueError("treatment audio measurement path and hash must be recorded together")
        if self.treatment_audio_measurement_relative_path and (
            self.treatment_audio_measurement_relative_path
            != f"candidates/{self.candidate_id}/viewer-evidence/treatment-audio-measurement.json"
        ):
            raise ValueError("treatment audio measurement must belong to this candidate")
        if bool(self.overlay_exclusion_relative_path) != bool(self.overlay_exclusion_sha256):
            raise ValueError("overlay exclusion evidence path and hash must be recorded together")
        if self.overlay_exclusion_relative_path and self.overlay_exclusion_relative_path != (
            f"candidates/{self.candidate_id}/overlay-exclusion.json"
        ):
            raise ValueError("overlay exclusion evidence must belong to this candidate")
        return self


class AdvancedHeroPlanDocument(Versioned):
    """Deterministic advanced edit for one approved Hero candidate."""

    plan_id: EntityId
    project_id: EntityId
    source_asset_id: EntityId
    candidate_id: EntityId
    source_sha256: str = Field(pattern=_SHA)
    candidate_set_artifact_id: EntityId
    candidate_set_sha256: str = Field(pattern=_SHA)
    rough_preview_artifact_id: EntityId
    rough_manifest_sha256: str = Field(pattern=_SHA)
    hero_artifact_id: EntityId
    hero_set_id: EntityId
    hero_manifest_sha256: str = Field(pattern=_SHA)
    hero_review_id: EntityId
    hero_review_digest: str = Field(pattern=_SHA)
    hero_review_status: Literal["approved", "pending"] = "approved"
    alignment_id: EntityId
    alignment_sha256: str = Field(pattern=_SHA)
    hero_plan_id: EntityId
    hero_plan_sha256: str = Field(pattern=_SHA)
    visual_analysis_id: EntityId
    visual_analysis_sha256: str = Field(pattern=_SHA)
    # New plans persist the exact map used for Advanced staging. ``None``
    # keeps older immutable plans readable.
    time_map: TimeMapDocument | None = None
    time_map_sha256: str = Field(pattern=_SHA)
    editorial_arc_id: str = Field(default="", max_length=128)
    editorial_arc_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    editorial_arc_review_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    quran_review_id: str = Field(default="", max_length=128)
    quran_review_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    speech_review_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    arabic_corrections_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    caption_alignment_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    profile_fingerprint: str = Field(pattern=_SHA)
    direction_id: str = Field(default="", max_length=128)
    direction_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    treatment_fingerprint: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    treatment_evidence_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    treatment_evidence_relative_path: str = Field(default="", max_length=512)
    treatment_audio_mix: TreatmentAudioMixResult | None = None
    preset_id: str = Field(default="", max_length=64)
    pilot_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    motion_recipe_ids: list[EntityId] = Field(default_factory=list, max_length=16)
    motion_catalog_sha256: str = Field(default="", pattern=r"^$|" + _SHA)
    knowledge_context_id: str = Field(default="", max_length=128)
    knowledge_release_id: str = Field(default="", max_length=128)
    knowledge_context_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    knowledge_decision_trace_id: str = Field(default="", max_length=128)
    knowledge_decision_trace_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    style_id: str = Field(default="legacy-v1", min_length=1, max_length=64)
    style_fingerprint: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    safe_region_id: str = Field(default="portrait-safe-v1", min_length=1, max_length=64)
    motion_style: MotionStyleSpec | None = None
    frame_style_id: str = Field(default="none-v1", min_length=1, max_length=64)
    frame_backdrop_id: Literal["blurred-source-v1", "palette-solid-v1"] = "blurred-source-v1"
    frame_layout_id: Literal["standard-card-v1", "platform-bleed-v1"] = "standard-card-v1"
    frame_palette: FramePaletteSpec | None = None
    reframing_strategy: str = Field(min_length=1, max_length=40)
    reframing_config_sha256: str = Field(pattern=_SHA)
    windows: list[ReframingWindow] = Field(default_factory=list)
    captions: list[TypographyEvent] = Field(default_factory=list)
    typography: list[TypographyEvent] = Field(default_factory=list)
    diagrams: list[DiagramEvent] = Field(default_factory=list)
    motion_graphics: list[MotionGraphicEvent] = Field(default_factory=list)
    camera_motion: list[CameraMotionEvent] = Field(default_factory=list)
    source_native_text: list[SourceNativeText] = Field(default_factory=list)
    emphasis: list[EmphasisEvent] = Field(default_factory=list)
    transitions: list[TransitionEvent] = Field(default_factory=list)
    broll: list[BrollEvent] = Field(default_factory=list)
    sfx: list[AudioMixEvent] = Field(default_factory=list)
    assets: list[AssetBinding] = Field(default_factory=list)
    campaign_overlay: CampaignOverlaySpec | None = None
    qa_requirements: list[str] = Field(min_length=1)
    workflow_roles: WorkflowRolePolicy | None = Field(default=None, exclude_if=lambda value: value is None)
    provenance: ArtifactProvenance

    @model_validator(mode="after")
    def events_do_not_overlap_illegally(self) -> Self:
        if self.source_asset_id not in self.provenance.source_asset_ids:
            raise ValueError("advanced plan provenance must include source_asset_id")
        if bool(self.knowledge_context_id) != bool(self.knowledge_context_sha256):
            raise ValueError("knowledge context id and hash must be recorded together")
        if bool(self.knowledge_context_id) != bool(self.knowledge_release_id):
            raise ValueError("knowledge context requires a release id")
        if bool(self.knowledge_decision_trace_id) != bool(self.knowledge_decision_trace_sha256):
            raise ValueError("knowledge decision trace id and hash must be recorded together")
        if self.knowledge_decision_trace_id and not self.knowledge_context_id:
            raise ValueError("knowledge decision trace requires a knowledge context")
        if self.time_map is not None and digest_time_map(self.time_map) != self.time_map_sha256:
            raise ValueError("advanced plan time_map_sha256 does not match time_map")
        _reject_overlaps(self.broll, "b-roll")
        _reject_overlaps_typed(self.captions, "captions")
        _reject_overlaps_typed(self.typography, "typography")
        _reject_overlaps_typed(self.motion_graphics, "motion graphics")
        _reject_overlaps_typed(self.camera_motion, "camera motion")
        asset_ids = {asset.asset_id for asset in self.assets}
        assets_by_id = {asset.asset_id: asset for asset in self.assets}
        for graphic in self.motion_graphics:
            if graphic.recipe_id and graphic.recipe_id not in self.motion_recipe_ids:
                raise ValueError("motion graphic recipe is not selected by the advanced plan")
            if graphic.asset_id is not None and graphic.asset_id not in asset_ids:
                raise ValueError("motion graphic asset is not bound in the advanced plan")
            if graphic.asset_id is not None and assets_by_id[graphic.asset_id].kind != "graphic":
                raise ValueError("motion graphic asset must be a visual asset binding")
        for event in self.sfx:
            if event.role != "sfx":
                raise ValueError("advanced Hero audio rejects music")
        if self.motion_style is not None:
            if self.motion_style.style_id != self.style_id:
                raise ValueError("advanced plan motion style does not match style_id")
            if self.style_fingerprint == "":
                raise ValueError("advanced plan motion style requires a fingerprint")
        if self.treatment_audio_mix is not None and self.treatment_audio_mix.treatment_fingerprint != (
            self.treatment_fingerprint or "0" * 64
        ):
            raise ValueError("advanced plan audio mix is stale against treatment decisions")
        if self.treatment_fingerprint and not self.treatment_evidence_sha256:
            raise ValueError("advanced plan treatment evidence is missing")
        if self.treatment_audio_mix is not None:
            if self.treatment_audio_mix.cue_event_ids != [event.event_id for event in self.sfx]:
                raise ValueError("advanced plan audio mix cues do not match SFX events")
            if self.treatment_audio_mix.applied_gain_db != [event.gain_db for event in self.sfx]:
                raise ValueError("advanced plan audio mix gain facts do not match SFX events")
        if self.frame_style_id == "auto-source-palette-v1" and self.frame_palette is None:
            raise ValueError("auto-source-palette-v1 requires a source-bound frame palette")
        if self.frame_style_id == "auto-source-palette-v1" and self.frame_layout_id != "platform-bleed-v1":
            raise ValueError("auto-source-palette-v1 requires the platform-bleed frame layout")
        if self.frame_palette is not None and self.frame_palette.source_sha256 != self.source_sha256:
            raise ValueError("frame palette must bind the plan source hash")
        if self.frame_style_id != "none-v1" and self.frame_backdrop_id != "palette-solid-v1":
            raise ValueError("framed plans must use the palette backdrop instead of source blur")
        return self


class AdvancedHeroDraftSetDocument(Versioned):
    """One immutable advanced Hero run. It does not replace the Hero v1 set."""

    advanced_set_id: EntityId
    project_id: EntityId
    source_asset_id: EntityId
    source_sha256: str = Field(pattern=_SHA)
    candidate_set_artifact_id: EntityId
    candidate_set_sha256: str = Field(pattern=_SHA)
    rough_preview_artifact_id: EntityId
    rough_manifest_sha256: str = Field(pattern=_SHA)
    hero_artifact_id: EntityId
    hero_set_id: EntityId
    hero_manifest_sha256: str = Field(pattern=_SHA)
    hero_review_status: Literal["approved", "pending"] = "approved"
    visual_analysis_id: EntityId
    visual_analysis_sha256: str = Field(pattern=_SHA)
    profile: AdvancedHeroProfile
    profile_fingerprint: str = Field(pattern=_SHA)
    reframing_strategy: str = Field(min_length=1, max_length=40)
    reframing_config_sha256: str = Field(pattern=_SHA)
    advanced_input_sha256: str = Field(pattern=_SHA)
    # Empty keeps pre-checkpoint manifests readable; new browser renders bind
    # the exact local Remotion worker recipe so a changed renderer cannot hit
    # an old cache entry.
    renderer_dependency_sha256: str = Field(default="", pattern=r"^$|" + _SHA)
    direction_sha256s: list[str] = Field(default_factory=list)
    knowledge_context_sha256s: list[str] = Field(default_factory=list)
    knowledge_decision_trace_sha256s: list[str] = Field(default_factory=list)
    style_ids: list[str] = Field(default_factory=list)
    workflow_roles: WorkflowRolePolicy | None = Field(default=None, exclude_if=lambda value: value is None)
    drafts: list[AdvancedHeroDraftOutput] = Field(min_length=1)
    provenance: ArtifactProvenance

    @model_validator(mode="after")
    def set_is_consistent(self) -> Self:
        if self.profile.fingerprint() != self.profile_fingerprint:
            raise ValueError("advanced profile fingerprint does not match the stored profile")
        if self.profile.music_allowed is not False:
            raise ValueError("advanced Hero profile cannot allow music")
        ranks = [item.rank for item in self.drafts]
        if ranks != list(range(1, len(self.drafts) + 1)):
            raise ValueError("advanced ranks must be 1..n in list order")
        if self.provenance.inputs_sha256 != self.advanced_input_sha256:
            raise ValueError("provenance input digest must be the advanced input digest")
        if any(item.hero_review_status != self.hero_review_status for item in self.drafts):
            raise ValueError("advanced draft review status must match the set status")
        output_contexts = sorted(
            {item.knowledge_context_sha256 for item in self.drafts if item.knowledge_context_sha256}
        )
        output_traces = sorted(
            {
                item.knowledge_decision_trace_sha256
                for item in self.drafts
                if item.knowledge_decision_trace_sha256
            }
        )
        if self.knowledge_context_sha256s != output_contexts:
            raise ValueError("advanced knowledge context fingerprints do not match drafts")
        if self.knowledge_decision_trace_sha256s != output_traces:
            raise ValueError("advanced knowledge decision fingerprints do not match drafts")
        return self


class AdvancedHeroCacheRecord(Versioned):
    """Sidecar for the current advanced set."""

    project_id: EntityId
    source_asset_id: EntityId
    advanced_set_id: EntityId
    job_id: EntityId
    source_sha256: str = Field(pattern=_SHA)
    candidate_set_artifact_id: EntityId
    candidate_set_sha256: str = Field(pattern=_SHA)
    rough_preview_artifact_id: EntityId
    rough_manifest_sha256: str = Field(pattern=_SHA)
    hero_artifact_id: EntityId
    hero_set_id: EntityId
    hero_manifest_sha256: str = Field(pattern=_SHA)
    hero_review_status: Literal["approved", "pending"] = "approved"
    visual_analysis_id: EntityId
    visual_analysis_sha256: str = Field(pattern=_SHA)
    profile_fingerprint: str = Field(pattern=_SHA)
    reframing_strategy: str = Field(min_length=1, max_length=40)
    reframing_config_sha256: str = Field(pattern=_SHA)
    advanced_input_sha256: str = Field(pattern=_SHA)
    renderer_dependency_sha256: str = Field(default="", pattern=r"^$|" + _SHA)
    direction_sha256s: list[str] = Field(default_factory=list)
    knowledge_context_sha256s: list[str] = Field(default_factory=list)
    knowledge_decision_trace_sha256s: list[str] = Field(default_factory=list)
    workflow_roles: WorkflowRolePolicy | None = Field(default=None, exclude_if=lambda value: value is None)
    manifest_sha256: str = Field(pattern=_SHA)
    manifest_size_bytes: int = Field(ge=1)
    rendered_count: int = Field(ge=1)
    validation_status: Literal["passed"]
    created_at: AwareDatetime


class AdvancedRenderProgress(Versioned):
    """Checkpoint for a resumable Advanced Remotion run."""

    advanced_set_id: EntityId
    # Preallocated before the first worker starts so a resumed run keeps the
    # same artifact binding for viewer evidence and the eventual DB row.
    artifact_id: EntityId | None = None
    source_asset_id: EntityId
    source_sha256: str = Field(pattern=_SHA)
    hero_review_status: Literal["approved", "pending"]
    candidate_ids: list[EntityId] = Field(min_length=1)
    completed_candidate_ids: list[EntityId] = Field(default_factory=list)
    completed_media_sha256: dict[EntityId, str] = Field(default_factory=dict)
    batch_sha256: str = Field(pattern=_SHA)
    renderer_dependency_sha256: str = Field(pattern=_SHA)
    state: Literal["running", "failed", "complete"] = "running"
    updated_at: AwareDatetime

    @model_validator(mode="after")
    def completed_candidates_are_known(self) -> Self:
        if len(set(self.candidate_ids)) != len(self.candidate_ids):
            raise ValueError("render progress candidate ids must be unique")
        if any(item not in self.candidate_ids for item in self.completed_candidate_ids):
            raise ValueError("render progress contains an unknown completed candidate")
        if set(self.completed_candidate_ids) != set(self.completed_media_sha256):
            raise ValueError("completed candidates require media hash receipts")
        if any(re.fullmatch(_SHA, value) is None for value in self.completed_media_sha256.values()):
            raise ValueError("completed media hashes must be sha256")
        if self.state == "complete" and set(self.completed_candidate_ids) != set(self.candidate_ids):
            raise ValueError("a complete render progress record must include every candidate")
        return self


def _reject_overlaps(events: list[BrollEvent], label: str) -> None:
    ordered = sorted(events, key=lambda item: (item.interval.output_start_us, item.event_id))
    previous_end = -1
    for event in ordered:
        if event.interval.output_start_us < previous_end:
            raise ValueError(f"overlapping {label} events are rejected")
        previous_end = event.interval.output_end_us


class _TimedPlanEvent(Protocol):
    event_id: str
    interval: OutputInterval


def _reject_overlaps_typed(events: Sequence[_TimedPlanEvent], label: str) -> None:
    # The upper context sentence intentionally spans the complete output and
    # occupies its own lane. It may coexist in time with hook/body/punch cards;
    # all non-context typography must remain mutually exclusive.
    if label == "typography":
        events = tuple(event for event in events if getattr(event, "component_id", "") != "context-line-v1")
    ordered = sorted(events, key=lambda item: (item.interval.output_start_us, item.event_id))
    previous_end = -1
    for event in ordered:
        if event.interval.output_start_us < previous_end:
            raise ValueError(f"overlapping {label} events are rejected")
        previous_end = event.interval.output_end_us
