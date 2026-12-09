"""Source-grounded editorial direction contracts.

Direction is an input to the deterministic Hero renderer, not executable
creative code.  Every visible decision names the source evidence it came
from, and the renderer only accepts the allowlisted style identifiers below.
"""

from __future__ import annotations

import hashlib
import json
from datetime import date
from itertools import pairwise
from typing import Any, Literal, Self

from pydantic import AwareDatetime, Field, model_validator

from clipforge.schemas.claims import claim_display_agrees
from clipforge.schemas.common import EntityId, Microseconds, Versioned
from clipforge.schemas.editorial import MotionPurpose, OutputInterval
from clipforge.schemas.motion_catalog import (
    VISUAL_LANGUAGE_COMPONENTS,
    MotionGraphicAssetCard,
    MotionGraphicParameters,
    motion_graphic_interval_frames,
    motion_graphic_word_count,
)
from clipforge.schemas.provenance import ArtifactProvenance
from clipforge.schemas.treatment import (
    BeatTreatmentDecision,
    TreatmentAssetObservation,
    TreatmentAssetRequest,
    TreatmentAssetVerification,
)

_SHA = r"^[0-9a-f]{64}$"

DirectionStyleId = Literal[
    "editorial-clean-v1",
    "quran-editorial-v1",
    "quran-readable-v2",
    "concat-editorial-v1",
    "kinetic-caption-v1",
    "documentary-broll-v1",
    "data-explainer-v1",
    "paper-explainer-v1",
    "premium-minimal-v1",
]

# New directed plans use the platform-resilient inner band by default. This
# keeps text, logos, and context away from changing TikTok/Instagram/Shorts
# viewer chrome. Legacy plans retain their persisted region and remain
# immutable; this default only governs newly created direction documents.
SafeRegionId = Literal["portrait-safe-v1", "platform-resilient-portrait-v1"]


class MotionStyleSpec(Versioned):
    """Serializable numeric style choices consumed by Python and Remotion."""

    style_id: str = Field(min_length=1, max_length=64)
    easing: Literal["linear", "ease_out_cubic", "ease_in_out_cubic"]
    enter_frames: int = Field(ge=0, le=30)
    exit_frames: int = Field(ge=0, le=30)
    max_travel_px: int = Field(ge=0, le=80)
    max_scale_permille: int = Field(ge=1000, le=1100)
    caption_mode: Literal["phrase_active_word", "phrase_whole_run"]
    contrast: Literal["legacy", "outline_shadow_backplate", "soft_backplate", "minimal_outline"]
    font_identity: str = Field(min_length=1, max_length=100)
    font_sha256: list[str] = Field(default_factory=list, max_length=8)
    accent: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    safe_left: int = Field(ge=0, le=300)
    safe_right: int = Field(ge=0, le=300)
    safe_top: int = Field(ge=0, le=400)
    safe_bottom: int = Field(ge=0, le=500)
    max_simultaneous_emphasis: int = Field(ge=0, le=2)
    # Platform-aware production defaults. Caption grouping happens before the
    # browser so a caption never wraps, clips, or hides words under viewer UI.
    caption_max_lines: Literal[1] = 1
    caption_max_words: int = Field(ge=1, le=8)
    caption_max_chars: int = Field(ge=16, le=64)
    caption_y: int = Field(ge=300, le=1700)

    @model_validator(mode="after")
    def safe_region_is_portrait_usable(self) -> Self:
        if self.safe_left + self.safe_right >= 1080:
            raise ValueError("motion style leaves no horizontal portrait safe area")
        if self.safe_top + self.safe_bottom >= 1920:
            raise ValueError("motion style leaves no vertical portrait safe area")
        import re

        if any(re.fullmatch(_SHA, digest) is None for digest in self.font_sha256):
            raise ValueError("font dependencies must be sha256 hex digests")
        return self


class DirectionEvidence(Versioned):
    """Verifiable transcript/visual evidence for one editorial choice."""

    evidence_id: EntityId
    source_word_ids: list[EntityId] = Field(min_length=1)
    source_segment_ids: list[EntityId] = Field(min_length=1)
    source_text: str = Field(min_length=1, max_length=1000)
    visual_scene_ids: list[EntityId] = Field(default_factory=list)
    note: str = Field(min_length=1, max_length=500)


class DirectionBeat(Versioned):
    """One hook/body/punch beat. Text is copied from the source evidence."""

    beat_id: EntityId
    kind: Literal["hook", "body", "punch"]
    purpose: Literal["context", "contrast", "consequence", "payoff"]
    source_segment_ids: list[EntityId] = Field(min_length=1)
    evidence_ids: list[EntityId] = Field(min_length=1)
    # None means narrative direction only; no duplicate title is painted.
    display_text: str | None = Field(default=None, min_length=1, max_length=80)
    output_start_us: Microseconds | None = None
    output_end_us: Microseconds | None = None

    @model_validator(mode="after")
    def interval_is_complete(self) -> Self:
        if (self.output_start_us is None) != (self.output_end_us is None):
            raise ValueError("direction beat output interval must contain both bounds")
        if (
            self.output_start_us is not None
            and self.output_end_us is not None
            and self.output_end_us <= self.output_start_us
        ):
            raise ValueError("direction beat output interval must be positive")
        return self


class DirectionContextLine(Versioned):
    """One reviewed, single-line context label in the upper blur lane.

    This is optional for non-campaign directions.  When supplied it is a
    declarative editorial summary, never executable copy: the direction
    validator binds it to transcript evidence and requires a review note when
    the wording is not an exact transcript phrase.
    """

    context_id: EntityId
    text: str = Field(min_length=1, max_length=64)
    emoji: Literal["📖", "💡", "🎯", "✨", "⚡", "🧠", "✅", "🔎", "🕌"]
    evidence_ids: list[EntityId] = Field(min_length=1)
    interval: OutputInterval
    copy_mode: Literal["exact_evidence", "human_reviewed_summary", "operator_reviewed_summary"] = (
        "exact_evidence"
    )
    reviewed_by: str | None = Field(default=None, min_length=1, max_length=200)
    review_note: str | None = Field(default=None, min_length=1, max_length=500)

    @model_validator(mode="after")
    def is_one_line_and_reviewed(self) -> Self:
        if "\n" in self.text or "\r" in self.text:
            raise ValueError("context line must be one line")
        if self.copy_mode in {"human_reviewed_summary", "operator_reviewed_summary"} and (
            not self.reviewed_by or not self.review_note
        ):
            raise ValueError("reviewed context summaries require reviewer and review note")
        if self.copy_mode == "exact_evidence" and (self.reviewed_by or self.review_note):
            raise ValueError("exact context lines cannot carry summary review metadata")
        return self


class DirectionPlacementRegion(Versioned):
    """Reviewed output-space rectangle for a visual asset placement."""

    x: int = Field(ge=0, le=1080)
    y: int = Field(ge=0, le=1920)
    width: int = Field(gt=0, le=1080)
    height: int = Field(gt=0, le=1920)

    @model_validator(mode="after")
    def inside_portrait(self) -> Self:
        if self.x + self.width > 1080 or self.y + self.height > 1920:
            raise ValueError("direction placement region must stay inside the portrait output")
        return self


class DirectionAssetPlacement(Versioned):
    """A reviewed, source-grounded placement for one local asset.

    Asset timing is never inferred from the number of assets. The selected
    option must name the exact output interval, the source evidence that makes
    the asset relevant, and a plain-language editorial reason. The renderer
    consumes this declarative record; it cannot execute operator code.
    """

    placement_id: EntityId
    asset_id: EntityId
    kind: Literal["graphic", "audio"]
    interval: OutputInterval
    source_in_us: Microseconds = Field(default=0, ge=0)
    source_evidence_ids: list[EntityId] = Field(min_length=1)
    purpose: MotionPurpose
    relevance_note: str = Field(min_length=1, max_length=500)
    output_region: DirectionPlacementRegion | None = None
    geometry_dependency_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")
    # Exact labels copied from the reviewed local asset catalog. A prose note
    # is editorial context, not semantic proof that a stock clip is relevant.
    asset_tags: list[str] = Field(default_factory=list, max_length=24)
    gain_db: float | None = Field(default=None, ge=-24, le=6)
    request_id: EntityId | None = None
    provider_response_sha256: str | None = Field(default=None, pattern=_SHA)
    selection_id: EntityId | None = None
    acquisition_id: EntityId | None = None
    license_evidence_sha256: str | None = Field(default=None, pattern=_SHA)
    registered_asset_sha256: str | None = Field(default=None, pattern=_SHA)
    observation_id: EntityId | None = None
    observation_sha256: str | None = Field(default=None, pattern=_SHA)
    asset_status: Literal["pending", "selected", "acquired", "blocked", "unavailable"] = "acquired"


class TreatmentAssetBindingDocument(Versioned):
    """Immutable persisted request-to-placement handoff for a treatment asset."""

    binding_id: EntityId
    request: TreatmentAssetRequest
    placement: DirectionAssetPlacement
    verification: TreatmentAssetVerification
    observation: TreatmentAssetObservation | None = None
    created_at: AwareDatetime
    provenance: ArtifactProvenance

    @model_validator(mode="after")
    def evidence_matches(self) -> Self:
        request, placement, checked = self.request, self.placement, self.verification
        if request.status != "acquired" or placement.asset_status != "acquired":
            raise ValueError("treatment binding requires an acquired request and placement")
        if placement.request_id != request.request_id or placement.asset_id != request.registered_asset_id:
            raise ValueError("treatment binding request and placement disagree")
        for name in (
            "provider_response_sha256",
            "selection_id",
            "acquisition_id",
            "license_evidence_sha256",
            "registered_asset_sha256",
        ):
            if getattr(request, name) != getattr(placement, name) or getattr(request, name) != getattr(
                checked, name
            ):
                raise ValueError(f"treatment binding {name} disagrees")
        if checked.registered_asset_id != placement.asset_id or checked.media_kind != placement.kind:
            raise ValueError("treatment binding verified asset or kind disagrees")
        if self.observation is not None and (
            placement.kind != "graphic"
            or self.observation.asset_id != placement.asset_id
            or placement.observation_id != self.observation.observation_id
        ):
            raise ValueError("treatment observation does not match the visual placement")
        if self.observation is not None and placement.observation_sha256 is None:
            raise ValueError("treatment visual placement is missing its observation hash")
        if self.observation is not None and (
            self.observation.media_sha256 != checked.registered_asset_sha256
            or self.observation.output_interval != placement.interval
            or self.observation.source_in_us != placement.source_in_us
            or not set(placement.source_evidence_ids).issubset(self.observation.source_evidence_ids)
            or self.provenance.source_asset_ids != [self.observation.source_asset_id]
        ):
            raise ValueError("treatment observation source span or evidence does not match the placement")
        if self.observation is not None and (
            self.observation.geometry_dependency_sha256 != placement.geometry_dependency_sha256
        ):
            raise ValueError("visual placement geometry dependency differs from its observation")
        observed_broll_regions = (
            [region for region in self.observation.regions if region.role == "broll"]
            if self.observation
            else []
        )
        if observed_broll_regions:
            if placement.output_region is None:
                raise ValueError("visual placement is missing the reviewed output region")
            region = observed_broll_regions[0]
            if (
                placement.output_region.x,
                placement.output_region.y,
                placement.output_region.width,
                placement.output_region.height,
            ) != (region.x, region.y, region.width, region.height):
                raise ValueError("visual placement output region differs from its observation")
        if placement.kind == "graphic" and self.observation is None:
            raise ValueError("graphic treatment bindings require decoded visual observation evidence")
        if placement.kind != request.kind or checked.provider not in request.provider_classes:
            raise ValueError("treatment binding kind or provider was not requested")
        if (
            placement.interval.output_start_us < request.interval.output_start_us
            or placement.interval.output_end_us > request.interval.output_end_us
            or not set(placement.source_evidence_ids).issubset(request.source_evidence_ids)
        ):
            raise ValueError("treatment binding placement escapes the requested beat")
        return self


class TreatmentBindingReference(Versioned):
    binding_id: EntityId
    relative_path: str = Field(pattern=r"^editorial/treatment-bindings/[A-Za-z0-9._:-]+\.json$")
    sha256: str = Field(pattern=_SHA)


class DirectionTreatmentRevision(Versioned):
    parent_direction_id: EntityId
    parent_direction_sha256: str = Field(pattern=_SHA)
    bindings: list[TreatmentBindingReference] = Field(min_length=1, max_length=12)

    @model_validator(mode="after")
    def unique_bindings(self) -> Self:
        if len({item.binding_id for item in self.bindings}) != len(self.bindings):
            raise ValueError("direction revision binding ids must be unique")
        return self


class DeclaredClaim(Versioned):
    """One fact the graphic promises to state, named so the check can tell a repeat from a defect."""

    claim_id: str = Field(min_length=1, max_length=80)
    fact: str = Field(min_length=1, max_length=400)
    evidence_id: EntityId
    # The numbers that identify the claim in the words on screen. Two rows stating the same fact say
    # the same numbers; this is how the coverage check recognises a repeat without matching strings.
    numbers: list[str] = Field(default_factory=list, max_length=12)


class DeclaredRepetition(Versioned):
    """A deliberate second statement of one claim, and what it does where it stands.

    The brief's rule, in the direction contract: a repetition is a callback, not a scene filling time.
    So it names both placements and it is refused when they are adjacent, because two neighbouring
    rows saying the same thing is the defect this record exists to tell apart from an intention.
    """

    claim_id: str = Field(min_length=1, max_length=80)
    purpose: Literal["opening_emphasis", "later_payoff", "other"]
    reason: str = Field(min_length=1, max_length=400)
    first_statement: str = Field(pattern=r"^statement-\d+$")
    second_statement: str = Field(pattern=r"^statement-\d+$")
    # What the second placement does that the first could not do where it stood. A record that cannot
    # name this is not declaring a repetition, it is excusing one.
    second_role: str = Field(min_length=1, max_length=200)


class GraphicClaimContract(Versioned):
    """What a visual-language graphic promises to state, in what order, and where it repeats itself."""

    claims: list[DeclaredClaim] = Field(default_factory=list, max_length=24)
    order: list[str] = Field(default_factory=list, max_length=24)
    repetitions: list[DeclaredRepetition] = Field(default_factory=list, max_length=8)

    @model_validator(mode="after")
    def consistent(self) -> Self:
        ids = [claim.claim_id for claim in self.claims]
        if len(set(ids)) != len(ids):
            raise ValueError("declared claim ids must be unique")
        unknown = [claim_id for claim_id in self.order if claim_id not in ids]
        if unknown:
            raise ValueError(f"declared order names claims that are not declared: {unknown}")
        if self.claims and set(self.order) != set(ids):
            raise ValueError("a graphic that declares claims must declare the order it states them in")
        for repetition in self.repetitions:
            if repetition.claim_id not in ids:
                raise ValueError(f"repetition names an undeclared claim: {repetition.claim_id}")
            first = int(repetition.first_statement.split("-")[1])
            second = int(repetition.second_statement.split("-")[1])
            if first == second:
                raise ValueError("a repetition names two placements, and these are the same one")
            if abs(first - second) < 2:
                raise ValueError(
                    "a declared repetition must be a callback, not an adjacent restatement: "
                    f"{repetition.first_statement} and {repetition.second_statement} are neighbours"
                )
        return self


class DirectionMotionGraphic(Versioned):
    """A native Remotion illustration tied to exact spoken evidence.

    This is deliberately not an asset placement: it has no downloaded bytes,
    remote URL, or executable payload. ``template`` selects one audited
    renderer component and ``display_text`` is copied from the evidence named
    below.  The lower caption lane is reserved, so an illustration cannot be
    used as a decorative replacement for readable captions.
    """

    graphic_id: EntityId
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
    source_evidence_ids: list[EntityId] = Field(min_length=1)
    purpose: MotionPurpose
    display_text: str = Field(min_length=1, max_length=100)
    # A visual language graphic declares whether it owns the frame or occupies its box. Optional at
    # parse time so every historical direction stays readable; the plan refuses a visual language
    # graphic that never declared one, because the renderer has no default to fall back to and the
    # box it used to ignore was never a presentation decision.
    presentation: Literal["full_frame", "inset"] | None = None
    x: int = Field(ge=0, le=812)
    y: int = Field(ge=0, le=1240)
    # An inset declares at least 320x240; see MIN_INSET_BOX in the renderer's presentation.ts.
    width: int = Field(ge=320, le=1080)
    height: int = Field(ge=240, le=1920)
    recipe_id: EntityId | None = None
    recipe_version: str | None = Field(default=None, min_length=1, max_length=40)
    recipe_sha256: str | None = Field(default=None, pattern=_SHA)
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
    asset_source_in_us: Microseconds = Field(default=0, ge=0)
    asset_duration_us: Microseconds | None = Field(default=None, ge=1)
    asset_loop: bool = False
    parameters: MotionGraphicParameters | None = None
    asset_cards: list[MotionGraphicAssetCard] = Field(default_factory=list, max_length=4)
    # Semantic content for a visual-language graphic. The direction owns the content, so it sits
    # inside the direction digest rather than beside it: a scene kept outside could drift from the
    # words the direction authorized. Absent only on historical directions that predate the field.
    scene_id: str | None = Field(default=None, min_length=1, max_length=120)
    scene_sha256: str | None = Field(default=None, pattern=_SHA)
    scene: dict[str, Any] | None = None
    # What the graphic promises to state. Optional so historical directions stay readable; a graphic
    # that carries a scene and no contract is reported by the lint, not silently accepted as complete.
    claims: GraphicClaimContract | None = None

    @model_validator(mode="after")
    def stays_out_of_caption_lane(self) -> Self:
        if self.x + self.width > 1032:
            raise ValueError("motion graphic extends past the portrait safe area width")
        if self.template != "text_stack_3d" and self.width > 840:
            raise ValueError(f"{self.template} width {self.width} exceeds the admitted 840 px")
        # Captions occupy the lower portrait lane. Native illustrations must
        # leave it free rather than relying on opacity or layer order.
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
        scene_fields = (self.scene_id, self.scene_sha256, self.scene)
        if any(value is not None for value in scene_fields) and not all(
            value is not None for value in scene_fields
        ):
            raise ValueError("a visual language scene requires its id, digest, and content together")
        if self.claims is not None and self.scene is None:
            raise ValueError("a claim contract describes a visual language scene, and this graphic has none")
        if self.scene is not None:
            if self.template != "visual_language":
                raise ValueError(f"{self.template} graphics cannot carry a visual language scene")
            digest = hashlib.sha256(
                json.dumps(self.scene, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
            ).hexdigest()
            if digest != self.scene_sha256:
                raise ValueError("visual language scene digest does not match its content")
            nodes = self.scene.get("nodes") or []
            statements = self.scene.get("statements") or []
            if not nodes or not statements:
                raise ValueError("a visual language scene needs nodes and statements, not artwork alone")
            if self.claims is not None:
                for repetition in self.claims.repetitions:
                    for placement in (repetition.first_statement, repetition.second_statement):
                        index = int(placement.split("-")[1])
                        if index >= len(statements):
                            raise ValueError(
                                f"declared repetition names {placement}, and the scene states "
                                f"{len(statements)} statement(s)"
                            )
        if self.template in {"image_reveal", "mask_reveal", "sticky_grid"} and self.asset_id is None:
            raise ValueError("asset motion graphics require a bound graphic asset")
        if self.template in {"kinetic_typography", "text_stack_3d", "visual_language"} and (
            self.asset_source_in_us or self.asset_duration_us is not None or self.asset_loop
        ):
            raise ValueError("kinetic typography cannot carry visual asset timing")
        if self.asset_duration_us is not None and self.asset_source_in_us >= self.asset_duration_us:
            raise ValueError("creative motion asset source-in must be before its declared duration")
        if self.template == "image_reveal" and self.parameters is not None:
            margin = 16
            min_x = min(self.parameters.thumbnail_x, self.x) - margin
            min_y = min(self.parameters.thumbnail_y, self.y) - margin
            max_x = (
                max(
                    self.parameters.thumbnail_x + self.parameters.thumbnail_width,
                    self.x + self.width,
                )
                + margin
            )
            max_y = (
                max(
                    self.parameters.thumbnail_y + self.parameters.thumbnail_height,
                    self.y + self.height,
                )
                + margin
            )
            if min_x < 48 or max_x > 1032 or min_y < 270 or max_y > 1480:
                raise ValueError("creative motion trajectory crosses the protected graphic region")
        if self.parameters is not None:
            self.parameters.validate_for_template(self.template)
            if self.recipe_id is not None and self.template in {
                "kinetic_typography",
                "image_reveal",
                "mask_reveal",
                "text_stack_3d",
                "sticky_grid",
                "visual_language",
            }:
                # Persist the exact defaults the renderer will use.  This
                # makes the effective parameter payload part of the direction
                # and later geometry/render identities.
                self.parameters = self.parameters.effective_for_template(self.template)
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
            elif self.template == "visual_language":
                # One beat per node and statement plus the composition's fixed 30-frame tail has to
                # fit the authorized interval. Counting a single beat let a multi-beat scene pass
                # its own frame check while the tail cut the last beats off.
                span_frames = motion_graphic_interval_frames(
                    self.interval.output_start_us, self.interval.output_end_us
                )
                beats = 1
                if self.scene is not None:
                    beats = max(1, len(self.scene.get("nodes") or []) + len(self.scene.get("statements") or []))
                needed = self.parameters.beat_frames * beats + 30
                if needed > span_frames:
                    raise ValueError(
                        "visual language needs one beat plus the 30-frame tail: "
                        f"needs {needed} frames but has {span_frames}"
                    )
            elif self.template in {"image_reveal", "mask_reveal", "sticky_grid"}:
                span_frames = motion_graphic_interval_frames(
                    self.interval.output_start_us, self.interval.output_end_us
                )
                needed = self.parameters.duration_frames + self.parameters.exit_frames
                if needed > span_frames:
                    raise ValueError(
                        f"{self.template} reveal does not fit its authorized interval; "
                        f"needs {needed} frames but has {span_frames}"
                    )
        return self


class DirectionCameraMotion(Versioned):
    """A bounded, source-grounded camera move for one output interval."""

    motion_id: EntityId
    intent: Literal["orient", "follow", "reveal", "emphasize", "transition", "settle"]
    path: Literal["hold", "push_in", "pull_out", "pan_x", "pan_y", "drift", "parallax", "match_cut"]
    interval: OutputInterval
    source_evidence_ids: list[EntityId] = Field(min_length=1)
    target_x_permille: int = Field(default=500, ge=0, le=1000)
    target_y_permille: int = Field(default=500, ge=0, le=1000)
    scale_start_permille: int = Field(default=1000, ge=1000, le=1140)
    scale_end_permille: int = Field(default=1000, ge=1000, le=1140)
    travel_px: int = Field(default=0, ge=0, le=194)
    intensity: Literal["quiet", "gentle", "active", "peak"] = "gentle"
    easing: Literal["linear", "ease_out_cubic", "ease_in_out_cubic"] = "ease_in_out_cubic"
    fallback: Literal["hold", "contain"] = "hold"

    @model_validator(mode="after")
    def motion_is_bounded(self) -> Self:
        if self.path == "hold" and (
            self.scale_start_permille != 1000 or self.scale_end_permille != 1000 or self.travel_px != 0
        ):
            raise ValueError("hold camera motion cannot change scale or travel")
        envelopes = {
            "quiet": (64, 1060),
            "gentle": (96, 1080),
            "active": (144, 1110),
            "peak": (194, 1140),
        }
        max_travel, max_scale = envelopes[self.intensity]
        if self.travel_px > max_travel or max(self.scale_start_permille, self.scale_end_permille) > max_scale:
            raise ValueError(f"{self.intensity} camera motion exceeds its envelope")
        if self.path == "push_in" and self.scale_end_permille < self.scale_start_permille:
            raise ValueError("push_in camera motion must not zoom out")
        if self.path == "pull_out" and self.scale_end_permille > self.scale_start_permille:
            raise ValueError("pull_out camera motion must not zoom in")
        if self.path in {"pan_x", "pan_y", "drift", "parallax", "match_cut"} and (
            self.scale_start_permille != self.scale_end_permille and self.path != "parallax"
        ):
            raise ValueError(f"{self.path} camera motion cannot change scale")
        if self.path != "hold" and self.travel_px == 0 and self.scale_start_permille == self.scale_end_permille:
            raise ValueError("a non-hold camera motion must have a bounded movement")
        return self


class DirectionTransitionSpec(Versioned):
    """A narrative transition selected for one reviewed cut."""

    transition_id: EntityId
    interval: OutputInterval
    purpose: Literal["cut", "time_shift", "location_change", "reveal", "emphasis", "settle"]
    style: Literal["clean_cut_v1", "concat_push_v1", "concat_blur_dissolve_v1"]
    source_evidence_ids: list[EntityId] = Field(min_length=1)
    sfx_placement_id: EntityId | None = None
    # Canonical output-time boundary.  It is separate from the visual bridge
    # interval so lint can reject a transition that was retimed into a spoken
    # word instead of an actual reviewed cut.
    cut_boundary_us: Microseconds | None = Field(default=None, ge=0)

    @model_validator(mode="after")
    def transition_has_positive_interval(self) -> Self:
        if self.interval.output_end_us <= self.interval.output_start_us:
            raise ValueError("direction transition interval must be positive")
        if self.style == "clean_cut_v1" and self.purpose not in {"cut", "settle"}:
            raise ValueError("clean cut transition must have cut or settle purpose")
        return self


class SourceNativeText(Versioned):
    """Reviewed text already present in source footage.

    This annotation never paints or removes source pixels. It only gives the
    deterministic renderer enough evidence to suppress a duplicate optional
    typography card when the source itself already displays the same phrase.
    """

    region_id: EntityId
    interval: OutputInterval
    text: str = Field(min_length=1, max_length=200)
    visual_scene_ids: list[EntityId] = Field(min_length=1)
    note: str = Field(min_length=1, max_length=500)
    # New directed plans may bind the measured post-transform rectangle. The
    # optional field keeps historical annotations readable while preventing a
    # renderer from pretending source-space coordinates are final-space facts.
    output_region: DirectionPlacementRegion | None = None
    geometry_dependency_sha256: str = Field(default="", pattern=r"^$|^[0-9a-f]{64}$")

    @model_validator(mode="after")
    def measured_region_has_dependency(self) -> Self:
        if self.output_region is not None and not self.geometry_dependency_sha256:
            raise ValueError("measured source-native text requires a geometry dependency hash")
        return self


class DirectionDiagramClaim(Versioned):
    """One diagram side's evidence chain, carried through the whole pipeline.

    A cited evidence id alone proves only that some record exists. This claim records what the
    number is: which record it came from, the metric, the value in its own unit, the
    denominator and scope it is relative to, the date it was true, how it was derived, the
    display the picture will print, and whether a person verified the reading. The display must
    state the same magnitude as the value, so a picture cannot print a number the plan never
    authorised.
    """

    side: Literal["left", "right"]
    evidence_id: EntityId
    metric: str = Field(min_length=1, max_length=60)
    value: int = Field(ge=0, le=1_000_000_000)
    unit: str = Field(min_length=1, max_length=20)
    denominator: str | None = Field(default=None, max_length=40)
    scope: str | None = Field(default=None, max_length=80)
    as_of: date | None = None
    display: str = Field(min_length=1, max_length=40)
    derivation: str | None = Field(default=None, max_length=120)
    verification: Literal["operator_verified", "unverified"] = "unverified"

    @model_validator(mode="after")
    def display_states_the_same_magnitude(self) -> Self:
        if not claim_display_agrees(self.display, self.value, self.unit):
            raise ValueError(
                f"diagram claim display {self.display!r} does not state its value {self.value} {self.unit}"
            )
        return self


class DirectionDiagramInstruction(Versioned):
    """A source-grounded instruction to draw one local diagram.

    Numbers are editorial facts, so every instruction must cite the direction
    evidence it was read from and carry the interval it belongs to. The builder
    turns these into DiagramEvents; nothing here is free text or an SVG.
    """

    instruction_id: EntityId
    kind: Literal["number_comparison"] = "number_comparison"
    left_label: str = Field(min_length=1, max_length=40)
    right_label: str = Field(min_length=1, max_length=40)
    left_value: int = Field(ge=0, le=1_000_000_000)
    right_value: int = Field(ge=0, le=1_000_000_000)
    left_display: str | None = Field(default=None, min_length=1, max_length=40)
    right_display: str | None = Field(default=None, min_length=1, max_length=40)
    interval: OutputInterval
    purpose: MotionPurpose = MotionPurpose.COMPARISON
    source_evidence_ids: list[EntityId] = Field(min_length=1, max_length=4)
    x: int = Field(default=120, ge=0, le=1080)
    y: int = Field(default=280, ge=0, le=1920)
    width: int = Field(default=840, ge=80, le=900)
    height: int = Field(default=360, ge=80, le=600)
    # The evidence chain for each printed number. A claim may not cite evidence the
    # instruction itself does not cite, and may not state a different magnitude.
    claims: list[DirectionDiagramClaim] = Field(default_factory=list, max_length=2)

    @model_validator(mode="after")
    def claims_agree_with_the_instruction(self) -> Self:
        sides = [claim.side for claim in self.claims]
        if len(sides) != len(set(sides)):
            raise ValueError("diagram instruction carries two claims for one side")
        values = {"left": self.left_value, "right": self.right_value}
        displays = {"left": self.left_display, "right": self.right_display}
        for claim in self.claims:
            if claim.evidence_id not in self.source_evidence_ids:
                raise ValueError(
                    f"diagram claim cites evidence the instruction does not cite: {claim.evidence_id}"
                )
            if claim.value != values[claim.side]:
                raise ValueError(
                    f"diagram claim value {claim.value} disagrees with the {claim.side} value "
                    f"{values[claim.side]}"
                )
            declared = displays[claim.side]
            if declared is not None and declared != claim.display:
                raise ValueError(
                    f"diagram claim display {claim.display!r} disagrees with the declared "
                    f"{claim.side} display {declared!r}"
                )
        return self


class DirectionOption(Versioned):
    """One source-grounded direction alternative presented to the selector."""

    option_id: EntityId
    style_id: DirectionStyleId
    title: str = Field(min_length=1, max_length=120)
    beats: list[DirectionBeat] = Field(min_length=3, max_length=12)
    evidence: list[DirectionEvidence] = Field(min_length=1)
    asset_placements: list[DirectionAssetPlacement] = Field(default_factory=list, max_length=12)
    motion_graphics: list[DirectionMotionGraphic] = Field(default_factory=list, max_length=4)
    diagram_instructions: list[DirectionDiagramInstruction] = Field(default_factory=list, max_length=2)
    camera_motion: list[DirectionCameraMotion] = Field(default_factory=list, max_length=12)
    transitions: list[DirectionTransitionSpec] = Field(default_factory=list, max_length=12)
    motion_recipe_ids: list[EntityId] = Field(default_factory=list, max_length=16)
    preset_id: str | None = Field(default=None, max_length=64)
    context_line: DirectionContextLine | None = None
    source_native_text: list[SourceNativeText] = Field(default_factory=list, max_length=8)
    source_native_text_status: Literal["reviewed_absent", "annotated", "unavailable"] = "unavailable"
    treatment_decisions: list[BeatTreatmentDecision] = Field(default_factory=list, max_length=12)
    segment_order: list[EntityId] = Field(min_length=1)
    selection_score: float = Field(ge=0, le=1)
    selection_reason: str = Field(min_length=1, max_length=500)

    @model_validator(mode="after")
    def has_hook_body_punch(self) -> Self:
        kinds = {beat.kind for beat in self.beats}
        if kinds != {"hook", "body", "punch"}:
            raise ValueError("direction option must contain hook, body, and punch beats")
        evidence_ids = {item.evidence_id for item in self.evidence}
        if len(evidence_ids) != len(self.evidence):
            raise ValueError("direction evidence ids must be unique")
        if len({beat.beat_id for beat in self.beats}) != len(self.beats):
            raise ValueError("direction beat ids must be unique")
        if any(evidence_id not in evidence_ids for beat in self.beats for evidence_id in beat.evidence_ids):
            raise ValueError("every beat evidence id must be declared by the option")
        placement_ids = [placement.placement_id for placement in self.asset_placements]
        if len(set(placement_ids)) != len(placement_ids):
            raise ValueError("direction asset placement ids must be unique")
        if any(
            evidence_id not in evidence_ids
            for placement in self.asset_placements
            for evidence_id in placement.source_evidence_ids
        ):
            raise ValueError("every asset placement evidence id must be declared by the option")
        for placement in self.asset_placements:
            if placement.kind == "graphic" and placement.gain_db is not None:
                raise ValueError("graphic placement cannot declare an audio gain")
        graphic_ids = [graphic.graphic_id for graphic in self.motion_graphics]
        if len(set(graphic_ids)) != len(graphic_ids):
            raise ValueError("direction motion graphic ids must be unique")
        if any(
            evidence_id not in evidence_ids
            for graphic in self.motion_graphics
            for evidence_id in graphic.source_evidence_ids
        ):
            raise ValueError("every motion graphic evidence id must be declared by the option")
        known_recipe_ids = set(self.motion_recipe_ids)
        placement_asset_ids = {placement.asset_id for placement in self.asset_placements}
        for graphic in self.motion_graphics:
            if graphic.recipe_id is not None and graphic.recipe_id not in known_recipe_ids:
                raise ValueError("motion graphic recipe must be selected by the direction option")
            if graphic.asset_id is not None and graphic.asset_id not in placement_asset_ids:
                raise ValueError("motion graphic asset must have a reviewed graphic placement")
        camera_ids = [item.motion_id for item in self.camera_motion]
        if len(set(camera_ids)) != len(camera_ids):
            raise ValueError("direction camera motion ids must be unique")
        if any(
            evidence_id not in evidence_ids
            for item in self.camera_motion
            for evidence_id in item.source_evidence_ids
        ):
            raise ValueError("every camera motion evidence id must be declared by the option")
        camera_sorted = sorted(self.camera_motion, key=lambda item: item.interval.output_start_us)
        if any(
            left.interval.output_end_us > right.interval.output_start_us
            for left, right in pairwise(camera_sorted)
        ):
            raise ValueError("overlapping camera motion intervals are rejected")
        transition_ids = [item.transition_id for item in self.transitions]
        if len(set(transition_ids)) != len(transition_ids):
            raise ValueError("direction transition ids must be unique")
        placement_by_id = {placement.placement_id: placement for placement in self.asset_placements}
        for transition in self.transitions:
            if transition.sfx_placement_id is not None:
                placement_ref = placement_by_id.get(transition.sfx_placement_id)
                if placement_ref is None:
                    raise ValueError("transition SFX must reference an asset placement in the same option")
                if placement_ref.kind != "audio":
                    raise ValueError("transition SFX placement must be an audio asset")
        if any(
            evidence_id not in evidence_ids
            for item in self.transitions
            for evidence_id in item.source_evidence_ids
        ):
            raise ValueError("every transition evidence id must be declared by the option")
        if any(
            left.interval.output_end_us > right.interval.output_start_us
            for left, right in pairwise(
                sorted(self.transitions, key=lambda item: item.interval.output_start_us)
            )
        ):
            raise ValueError("overlapping direction transitions are rejected")
        native_ids = [item.region_id for item in self.source_native_text]
        if len(set(native_ids)) != len(native_ids):
            raise ValueError("source-native text region ids must be unique")
        if self.source_native_text_status == "annotated" and not self.source_native_text:
            raise ValueError("annotated source-native text status requires annotations")
        if self.source_native_text_status == "reviewed_absent" and self.source_native_text:
            raise ValueError("reviewed_absent source-native text status cannot carry annotations")
        if self.style_id in {"quran-editorial-v1", "quran-readable-v2"} and self.context_line is None:
            raise ValueError("quran-editorial-v1 requires a reviewed upper context line")
        graphics = sorted(self.motion_graphics, key=lambda item: item.interval.output_start_us)
        if any(
            left.interval.output_end_us > right.interval.output_start_us for left, right in pairwise(graphics)
        ):
            raise ValueError("overlapping motion graphics are rejected")
        if len(set(self.segment_order)) != len(self.segment_order):
            raise ValueError("direction segment order cannot repeat a segment")
        if self.treatment_decisions:
            beat_ids = {beat.beat_id for beat in self.beats}
            decision_ids = [item.beat_id for item in self.treatment_decisions]
            if len(set(decision_ids)) != len(decision_ids) or set(decision_ids) != beat_ids:
                raise ValueError("treatment decisions must cover each direction beat exactly once")
            known_placement_ids = {item.placement_id for item in self.asset_placements}
            placement_asset_ids = {item.asset_id for item in self.asset_placements}
            known_camera_ids = {item.motion_id for item in self.camera_motion}
            known_transition_ids = {item.transition_id for item in self.transitions}
            known_graphic_ids = {item.graphic_id for item in self.motion_graphics}
            requests_by_id = {
                request.request_id: request
                for decision in self.treatment_decisions
                for request in decision.asset_requests
            }
            for placement in self.asset_placements:
                if placement.request_id is None:
                    continue
                request = requests_by_id.get(placement.request_id)
                if request is None:
                    raise ValueError("asset placement references an unknown treatment request")
                if request.status != "acquired" or request.registered_asset_id != placement.asset_id:
                    raise ValueError("asset placement request is not acquired for the selected asset")
                if placement.provider_response_sha256 != request.provider_response_sha256:
                    raise ValueError("asset placement provider response is stale")
                if (
                    placement.selection_id != request.selection_id
                    or placement.acquisition_id != request.acquisition_id
                ):
                    raise ValueError("asset placement acquisition identity is stale")
                if placement.license_evidence_sha256 != request.license_evidence_sha256:
                    raise ValueError("asset placement license evidence is stale")
                if placement.registered_asset_sha256 != request.registered_asset_sha256:
                    raise ValueError("asset placement byte hash is stale")
            for decision in self.treatment_decisions:
                for layer in (
                    decision.broll,
                    decision.sfx,
                ):
                    if any(item not in known_placement_ids for item in layer.event_ids):
                        raise ValueError(f"{layer.layer} treatment references an unknown placement")
                    if any(item not in placement_asset_ids for item in layer.asset_ids):
                        raise ValueError(f"{layer.layer} treatment references an unknown asset")
                if any(item not in known_camera_ids for item in decision.camera.event_ids):
                    raise ValueError("camera treatment references an unknown camera event")
                if any(item not in known_transition_ids for item in decision.transition.event_ids):
                    raise ValueError("transition treatment references an unknown transition event")
                if any(item not in known_graphic_ids for item in decision.motion_graphics.event_ids):
                    raise ValueError("motion-graphics treatment references an unknown graphic event")
        request_ids = [
            request.request_id for decision in self.treatment_decisions for request in decision.asset_requests
        ]
        if len(request_ids) != len(set(request_ids)):
            raise ValueError("treatment asset request ids must be unique")
        return self


class DirectionDocument(Versioned):
    """Immutable, validated direction selected for one promoted candidate."""

    direction_id: EntityId
    project_id: EntityId
    source_asset_id: EntityId
    candidate_id: EntityId
    source_sha256: str = Field(pattern=_SHA)
    hero_plan_sha256: str = Field(pattern=_SHA)
    time_map_sha256: str = Field(pattern=_SHA)
    alignment_sha256: str = Field(pattern=_SHA)
    visual_analysis_sha256: str = Field(pattern=_SHA)
    options: list[DirectionOption] = Field(min_length=3, max_length=3)
    selected_option_id: EntityId
    selection_mode: Literal["automatic", "operator_override"]
    style_id: DirectionStyleId
    style_fingerprint: str = Field(pattern=_SHA)
    safe_region_id: SafeRegionId = "platform-resilient-portrait-v1"
    direction_recipe_version: Literal["direction-v1", "direction-v2", "direction-v3", "direction-v4"] = (
        "direction-v2"
    )
    treatment_revision: DirectionTreatmentRevision | None = Field(
        default=None, exclude_if=lambda value: value is None
    )
    treatment_fingerprint: str | None = Field(default=None, pattern=_SHA)
    motion_catalog_sha256: str | None = Field(
        default=None, pattern=_SHA, exclude_if=lambda value: value is None
    )
    preset_id: str | None = Field(default=None, max_length=64, exclude_if=lambda value: value is None)
    knowledge_context_id: EntityId | None = Field(default=None, exclude_if=lambda value: value is None)
    knowledge_release_id: EntityId | None = Field(default=None, exclude_if=lambda value: value is None)
    knowledge_context_sha256: str | None = Field(default=None, pattern=_SHA)
    knowledge_decision_trace_id: EntityId | None = Field(default=None, exclude_if=lambda value: value is None)
    knowledge_decision_trace_sha256: str | None = Field(default=None, pattern=_SHA)
    operator_role: Literal["codex_operator", "human_reviewer"] | None = Field(
        default=None, exclude_if=lambda value: value is None
    )
    provenance: ArtifactProvenance

    @model_validator(mode="after")
    def selection_is_consistent(self) -> Self:
        ids = [option.option_id for option in self.options]
        if len(set(ids)) != len(ids):
            raise ValueError("direction option ids must be unique")
        selected = next(
            (option for option in self.options if option.option_id == self.selected_option_id),
            None,
        )
        if selected is None:
            raise ValueError("selected direction option is not present")
        if selected.style_id != self.style_id:
            raise ValueError("selected direction style does not match the selected option")
        if selected.preset_id != self.preset_id:
            raise ValueError("selected direction preset does not match the selected option")
        if self.direction_recipe_version == "direction-v2" and selected.context_line is None:
            raise ValueError("direction-v2 requires one reviewed upper context line")
        if self.direction_recipe_version in {"direction-v3", "direction-v4"} and len(
            selected.treatment_decisions
        ) != len(selected.beats):
            raise ValueError("treatment direction requires decisions for every selected beat")
        if (
            self.direction_recipe_version == "direction-v4"
            and selected.asset_placements
            and self.treatment_revision is None
        ):
            raise ValueError("direction-v4 asset placements require a verified treatment revision")
        if self.treatment_revision is not None and self.direction_recipe_version != "direction-v4":
            raise ValueError("treatment revisions require direction-v4")
        if self.safe_region_id == "platform-resilient-portrait-v1":
            for graphic in selected.motion_graphics:
                if graphic.y < 270 or graphic.y + graphic.height > 1320:
                    raise ValueError(
                        "platform-resilient motion graphics must stay above the caption/UI safe lane"
                    )
        if self.source_asset_id not in self.provenance.source_asset_ids:
            raise ValueError("direction provenance must include source_asset_id")
        context_fields = (
            self.knowledge_context_id,
            self.knowledge_release_id,
            self.knowledge_context_sha256,
            self.knowledge_decision_trace_id,
            self.knowledge_decision_trace_sha256,
        )
        if any(value is not None for value in context_fields[:3]) and not all(
            value is not None for value in context_fields[:3]
        ):
            raise ValueError("knowledge context binding requires id, release, and hash")
        if any(value is not None for value in context_fields[3:]) and not all(
            value is not None for value in context_fields[3:]
        ):
            raise ValueError("knowledge decision trace binding requires id and hash")
        if any(value is not None for value in context_fields[3:]) and any(
            value is None for value in context_fields[:3]
        ):
            raise ValueError("knowledge decision trace requires a bound knowledge context")
        return self


class DirectionLintFinding(Versioned):
    """One deterministic direction-lint finding."""

    severity: Literal["error", "warning", "info"]
    code: str = Field(pattern=r"^[a-z][a-z0-9_.:-]{1,80}$")
    message: str = Field(min_length=1, max_length=500)


class DirectionLintReport(Versioned):
    """Reviewable direction lint output bound to one immutable direction."""

    direction_id: EntityId
    direction_sha256: str = Field(pattern=_SHA)
    status: Literal["pass", "fail"]
    findings: list[DirectionLintFinding] = Field(default_factory=list, max_length=64)
