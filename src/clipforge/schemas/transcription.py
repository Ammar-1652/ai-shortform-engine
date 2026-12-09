"""Transcription cache and the fixed first-pass profile.

The cache record is not a media derivative sidecar. Device, model revision,
and engine versions are part of identity. ``created_at`` is not.
"""

from __future__ import annotations

from typing import ClassVar, Literal, Self

from pydantic import AwareDatetime, Field, model_validator

from clipforge.schemas.common import EntityId, Versioned
from clipforge.schemas.media import ConstructionEvidence


class TranscriptionProfile(Versioned):
    """Decoding choices that change transcript bytes.

    VAD stays off. The task is transcribe. Translation is not a valid profile.
    """

    profile_id: Literal["transcription-v1"] = "transcription-v1"
    model: str = Field(min_length=1, max_length=512)
    language: str = Field(min_length=2, max_length=16)
    task: Literal["transcribe"] = "transcribe"
    beam_size: int = Field(default=5, ge=1, le=16)
    word_timestamps: Literal[True] = True
    vad_filter: Literal[False] = False
    condition_on_previous_text: bool = True
    temperature: float = 0.0


class TranscriptionCacheRecord(Versioned):
    """Sidecar for one published transcript. A hit requires every identity field.

    A constructed transcript has no engine identity, so the identity fields are optional and the
    validator demands them for a transcribed transcript and forbids them for a constructed one.
    Existing sidecars carry no ``engine`` key, default to ``faster-whisper``, and still validate.
    """

    project_id: EntityId
    source_asset_id: EntityId
    transcript_id: EntityId
    job_id: EntityId
    source_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    input_audio_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    recipe_name: str = Field(min_length=1, max_length=80)
    recipe_version: str = Field(min_length=1, max_length=40)
    artifact_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    size_bytes: int = Field(ge=0)
    validation_status: Literal["passed"]
    created_at: AwareDatetime

    engine: Literal["faster-whisper", "constructed"] = "faster-whisper"
    construction: ConstructionEvidence | None = None

    # These two name the ASR audio the words were laid onto, not the engine that made them, so a
    # constructed transcript keeps them: the audio really was prepared by that recipe.
    asr_recipe_name: str = Field(min_length=1, max_length=80)
    asr_recipe_version: str = Field(min_length=1, max_length=40)
    faster_whisper_version: str | None = Field(default=None, min_length=1, max_length=40)
    ctranslate2_version: str | None = Field(default=None, min_length=1, max_length=40)
    model_requested: str | None = Field(default=None, min_length=1, max_length=512)
    model_revision: str | None = Field(default=None, min_length=1, max_length=128)
    model_source: Literal["hub_snapshot", "local_directory"] | None = None
    device: Literal["cpu", "cuda"] | None = None
    compute_type: str | None = Field(default=None, min_length=1, max_length=40)
    language: str | None = Field(default=None, min_length=2, max_length=16)
    decoding_fingerprint: str | None = Field(default=None, min_length=1, max_length=200)

    _IDENTITY_FIELDS: ClassVar[tuple[str, ...]] = (
        "faster_whisper_version",
        "ctranslate2_version",
        "model_requested",
        "model_revision",
        "model_source",
        "device",
        "compute_type",
        "language",
        "decoding_fingerprint",
    )

    @model_validator(mode="after")
    def identity_matches_the_engine(self) -> Self:
        if self.engine == "constructed":
            carried = [name for name in self._IDENTITY_FIELDS if getattr(self, name) is not None]
            if carried:
                raise ValueError(
                    "a constructed transcript sidecar carries no engine identity, but these are set: "
                    + ", ".join(carried)
                )
            if self.construction is None:
                raise ValueError("a constructed transcript sidecar must carry construction evidence")
            return self
        if self.construction is not None:
            raise ValueError("construction evidence is only legal when engine is 'constructed'")
        missing = [name for name in self._IDENTITY_FIELDS if getattr(self, name) is None]
        if missing:
            raise ValueError("a transcribed sidecar is missing engine identity: " + ", ".join(missing))
        return self
