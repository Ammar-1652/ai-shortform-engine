"""The constructed-provenance variant of the transcript contract.

A fixture transcript is authored from a TimeMap by a program, not transcribed by a model. The
contract lets such a transcript exist, but only with its engine identity structurally absent and its
own evidence in its place, and only where nothing downstream mistakes it for a transcribed one.
"""

from __future__ import annotations

import json

import pytest
from tests.candidate_support import (
    PROJECT_ID,
    SOURCE_ID,
    provenance,
    segment,
    transcript_document,
    transcript_sidecar,
)
from pydantic import ValidationError

from clipforge.schemas.media import ConstructionEvidence, ConstructionSpan, Transcript
from clipforge.schemas.transcription import TranscriptionCacheRecord
from clipforge.transcription.constructed import ConstructedTranscriptRefused, refuse_constructed
from clipforge.transcription.integrity import document_sidecar_problems

TIMEMAP_SHA = "9f2c" * 16
RULE = "one segment per clipped utterance, boundaries from the TimeMap entry, no model involved"


def _segments():
    return [
        segment(0, 1_200_000, 3_252_000, "recall of the first list"),
        segment(1, 3_602_000, 8_451_000, "was measured after a short delay of minutes"),
    ]


def constructed_document(*, asr_sha256: str = TIMEMAP_SHA) -> Transcript:
    segments = _segments()
    return Transcript(
        transcript_id="transcript-fixture",
        project_id=PROJECT_ID,
        source_asset_id=SOURCE_ID,

        alignment="approximate",
        segments=segments,
        provenance=provenance(SOURCE_ID, "job-fixture-transcript", asr_sha256),
        canonical_duration_us=23_966_667,
        engine="constructed",
        construction=ConstructionEvidence(
            timemap_sha256=TIMEMAP_SHA,
            rule=RULE,
            sample_rate=48_000,
            segment_spans=[
                ConstructionSpan(ordinal=item.ordinal, start_us=item.start_us, end_us=item.end_us)
                for item in segments
            ],
            word_count=sum(len(item.words) for item in segments),
        ),
    )


def test_a_constructed_transcript_validates_and_carries_no_engine_identity() -> None:
    document = constructed_document()
    stored = document.model_dump(mode="json", exclude_none=True)

    for name in Transcript.ENGINE_IDENTITY_FIELDS:
        assert name not in stored, f"{name} is structurally present on a constructed transcript"
    assert stored["engine"] == "constructed"

    evidence = stored["construction"]
    assert evidence["timemap_sha256"] == TIMEMAP_SHA
    assert evidence["rule"] == RULE
    assert evidence["sample_rate"] == 48_000
    assert evidence["word_count"] == sum(len(item.words) for item in document.segments)
    assert [span["start_us"] for span in evidence["segment_spans"]] == [
        item.start_us for item in document.segments
    ]
    assert [span["end_us"] for span in evidence["segment_spans"]] == [
        item.end_us for item in document.segments
    ]


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("detected_language", "en"),
        ("asr_audio_sha256", "b" * 64),
        ("model_revision", "rev-whatever"),
        ("speech_detected", True),
        ("segment_count", 2),
    ],
)
def test_a_constructed_transcript_with_one_engine_identity_field_fails(field: str, value: object) -> None:
    document = constructed_document().model_dump(mode="json", exclude_none=True)
    document[field] = value
    with pytest.raises(ValidationError) as refused:
        Transcript.model_validate(document)
    assert field in str(refused.value)


def test_a_constructed_transcript_without_evidence_fails() -> None:
    document = constructed_document().model_dump(mode="json", exclude_none=True)
    document.pop("construction")
    with pytest.raises(ValidationError) as refused:
        Transcript.model_validate(document)
    assert "construction evidence" in str(refused.value)


def test_evidence_that_disagrees_with_the_segments_fails() -> None:
    document = constructed_document().model_dump(mode="json", exclude_none=True)
    document["construction"]["segment_spans"][0]["end_us"] += 1000
    with pytest.raises(ValidationError) as refused:
        Transcript.model_validate(document)
    assert "does not match segment" in str(refused.value)


def test_a_real_transcribed_transcript_still_validates_untouched() -> None:
    document = transcript_document(_segments(), 23_966_667, asr_sha256="c" * 64)

    assert document.engine == "faster-whisper"
    assert document.construction is None
    stored = document.model_dump(mode="json", exclude_none=True)
    assert stored["detected_language"] == "en"
    assert stored["asr_audio_sha256"] == "c" * 64
    assert "construction" not in stored


def test_a_transcribed_transcript_may_not_carry_construction_evidence() -> None:
    document = transcript_document(_segments(), 23_966_667, asr_sha256="c" * 64).model_dump(
        mode="json", exclude_none=True
    )
    document["construction"] = constructed_document().construction.model_dump(mode="json")
    with pytest.raises(ValidationError) as refused:
        Transcript.model_validate(document)
    assert "only legal when engine is 'constructed'" in str(refused.value)


def constructed_sidecar(document: Transcript) -> dict:
    stored = document.model_dump(mode="json", exclude_none=True)
    return {
        "project_id": document.project_id,
        "source_asset_id": document.source_asset_id,
        "transcript_id": document.transcript_id,
        "job_id": document.provenance.job_id or "job-fixture-transcript",
        "source_sha256": "d" * 64,
        "input_audio_sha256": "e" * 64,
        "asr_recipe_name": "asr-audio",
        "asr_recipe_version": "1",
        "recipe_name": "transcription",
        "recipe_version": "1",
        "artifact_sha256": "f" * 64,
        "size_bytes": len(json.dumps(stored)),
        "validation_status": "passed",
        "created_at": "2026-12-09T06:46:14Z",
        "engine": "constructed",
        "construction": stored["construction"],
    }


def test_a_constructed_sidecar_carries_no_engine_identity() -> None:
    record = TranscriptionCacheRecord.model_validate(constructed_sidecar(constructed_document()))
    stored = record.model_dump(mode="json", exclude_none=True)
    for name in TranscriptionCacheRecord._IDENTITY_FIELDS:
        assert name not in stored, f"{name} is structurally present on a constructed sidecar"
    assert stored["engine"] == "constructed"
    assert stored["asr_recipe_name"] == "asr-audio"


@pytest.mark.parametrize("field", ["model_revision", "detected_language", "device", "decoding_fingerprint"])
def test_a_constructed_sidecar_with_one_identity_field_fails(field: str) -> None:
    payload = constructed_sidecar(constructed_document())
    payload[field] = "rev-x" if field != "detected_language" else "en"
    with pytest.raises(ValidationError) as refused:
        TranscriptionCacheRecord.model_validate(payload)
    assert field in str(refused.value)


def test_a_legacy_sidecar_without_an_engine_key_still_validates() -> None:
    document = transcript_document(_segments(), 23_966_667, asr_sha256="c" * 64)
    payload = transcript_sidecar(
        document, source_sha256="d" * 64, digest="f" * 64, size=2048
    ).model_dump(mode="json", exclude_none=True)
    payload.pop("engine", None)

    record = TranscriptionCacheRecord.model_validate(payload)
    assert record.engine == "faster-whisper"
    assert record.model_revision == "rev-test"


def test_a_constructed_document_and_a_transcribed_sidecar_disagree() -> None:
    document = constructed_document()
    transcribed = transcript_document(_segments(), 23_966_667, asr_sha256="c" * 64)
    record = transcript_sidecar(transcribed, source_sha256="d" * 64, digest="f" * 64, size=2048)

    problems = document_sidecar_problems(document, record)
    assert any("the two disagree" in problem for problem in problems)


def test_refusing_a_constructed_transcript_says_why() -> None:
    with pytest.raises(ConstructedTranscriptRefused) as refused:
        refuse_constructed(constructed_document(), purpose="hero forced alignment")
    message = str(refused.value)
    assert "hero forced alignment" in message
    assert TIMEMAP_SHA[:12] in message
    assert "authored" in message


def test_refusing_a_transcribed_transcript_does_nothing() -> None:
    document = transcript_document(_segments(), 23_966_667, asr_sha256="c" * 64)
    refuse_constructed(document, purpose="hero forced alignment")
