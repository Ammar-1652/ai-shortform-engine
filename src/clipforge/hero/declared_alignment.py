"""Declared alignment for a synthetic fixture: timing known by construction, verified from the audio.

A forced alignment names the model that produced it. A synthetic fixture has no model and no ASR, so
recording it as a ``ForcedAlignmentDocument`` would fill ``model_name`` with something that never ran.
This document type carries the same word intervals and the same frame arithmetic, and it has no model
fields at all, so a declared alignment cannot be mistaken for a computed one. Every word it accepts is
``declared_known``, and the builder refuses to write it unless onset detection re-derives each interval
from the encoded audio.

Nothing here is speech. ``is_speech`` stays false and the document says so.
"""

from __future__ import annotations

import hashlib
import json
from typing import Literal, Self

from pydantic import Field, model_validator

from clipforge.schemas.common import EntityId, Microseconds, Versioned
from clipforge.schemas.provenance import ArtifactProvenance

_SHA = r"^[0-9a-f]{64}$"
FRAME_TOLERANCE = 1


def declared_fingerprint(payload: dict[str, object]) -> str:
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


class DeclaredWord(Versioned):
    """One word of a synthetic fixture. The interval is the burst schedule, re-derived from the wav."""

    word_id: EntityId
    beat_id: EntityId
    text: str = Field(min_length=1, max_length=200)
    source_start_us: Microseconds
    source_end_us: Microseconds
    output_start_us: Microseconds
    output_end_us: Microseconds
    output_start_frame: int = Field(ge=0)
    output_end_frame_exclusive: int = Field(ge=1)
    alignment_quality: Literal["declared_known"] = "declared_known"

    @model_validator(mode="after")
    def ranges_are_positive(self) -> Self:
        if self.source_end_us <= self.source_start_us:
            raise ValueError("declared word source duration must be positive")
        if self.output_end_us <= self.output_start_us:
            raise ValueError("declared word output duration must be positive")
        if self.output_end_frame_exclusive <= self.output_start_frame:
            raise ValueError("declared word frame interval must be positive and half-open")
        return self


class DeclaredBeat(Versioned):
    """A beat's words, in spoken order. The direction cites these beat ids."""

    beat_id: EntityId
    text: str = Field(min_length=1)
    word_ids: list[EntityId] = Field(min_length=1)


class DeclaredAlignmentDocument(Versioned):
    """Word timing for a synthetic fixture, declared by construction and verified from the audio."""

    document_kind: Literal["declared_alignment"] = "declared_alignment"
    alignment_id: EntityId
    project_id: EntityId
    source_asset_id: EntityId
    fixture_id: EntityId
    fixture_sha256: str = Field(pattern=_SHA)
    audio_sha256: str = Field(pattern=_SHA)
    audio_duration_us: Microseconds
    fps_numerator: Literal[30] = 30
    fps_denominator: Literal[1] = 1
    language: str = Field(min_length=2, max_length=16)
    is_speech: Literal[False] = False
    declared_basis: str = Field(min_length=1)
    declared_by: str = Field(min_length=1)
    verification_method: str = Field(min_length=1)
    verification_sha256: str = Field(pattern=_SHA)
    beats: list[DeclaredBeat] = Field(min_length=1)
    words: list[DeclaredWord] = Field(min_length=1)
    provenance: ArtifactProvenance

    @model_validator(mode="after")
    def words_are_the_declared_ones(self) -> Self:
        seen: set[str] = set()
        previous_output = -1
        for word in self.words:
            if word.word_id in seen:
                raise ValueError("declared word ids must be unique")
            seen.add(word.word_id)
            if word.output_start_us < previous_output:
                raise ValueError("declared words must be monotonic in output order")
            previous_output = word.output_end_us
            for name, value, frame in (
                ("output_start_us", word.output_start_us, word.output_start_frame),
                ("output_end_us", word.output_end_us, word.output_end_frame_exclusive),
            ):
                expected = round(value / 1_000_000 * self.fps_numerator / self.fps_denominator)
                if abs(expected - frame) > FRAME_TOLERANCE:
                    raise ValueError(f"{word.word_id} {name} disagrees with its frame by more than one frame")
            if word.output_end_us > self.audio_duration_us:
                raise ValueError(f"{word.word_id} ends after the fixture audio does")
        grouped: dict[str, list[str]] = {}
        for beat in self.beats:
            if beat.beat_id in grouped:
                raise ValueError("declared beat ids must be unique")
            grouped[beat.beat_id] = list(beat.word_ids)
        listed: list[str] = []
        for beat_id, word_ids in grouped.items():
            if len(set(word_ids)) != len(word_ids):
                raise ValueError(f"beat {beat_id} lists a word twice")
            listed.extend(word_ids)
            for word_id in word_ids:
                owner = next((word for word in self.words if word.word_id == word_id), None)
                if owner is None:
                    raise ValueError(f"beat {beat_id} cites a word the document does not hold")
                if owner.beat_id != beat_id:
                    raise ValueError(f"{word_id} is filed under {owner.beat_id} but {beat_id} cites it")
        if sorted(listed) != sorted(seen):
            raise ValueError("every declared word must be cited by exactly one beat")
        return self

    def fingerprint(self) -> str:
        payload = self.model_dump(mode="json")
        payload.pop("provenance", None)
        return declared_fingerprint(payload)
