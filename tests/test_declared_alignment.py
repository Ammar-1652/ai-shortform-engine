"""A declared alignment must say where its timing came from, and must refuse to say anything else."""

import importlib.util
import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from clipforge.hero.declared_alignment import DeclaredAlignmentDocument

ROOT = Path(__file__).resolve().parents[1]
BUILD_FIXTURE = ROOT / "scripts" / "build_alignment_fixture.py"
BUILD_DECLARED = ROOT / "scripts" / "build_declared_alignment.py"
SPEC = ROOT / "configs" / "fixtures" / "round41-heatpump-synthetic-v1.json"


def _module(path: Path, name: str):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


@pytest.fixture()
def built(tmp_path):
    fixture_module = _module(BUILD_FIXTURE, "build_alignment_fixture")
    declared_module = _module(BUILD_DECLARED, "build_declared_alignment")
    spec = json.loads(SPEC.read_text(encoding="utf-8"))
    spec["beats"] = spec["beats"][:2]
    fixture = fixture_module.build(spec, tmp_path)
    fixture["verification"] = {"verified": True, "problems": []}
    fixture_path = tmp_path / f"{spec['fixture_id']}.fixture.json"
    fixture_path.write_text(json.dumps(fixture, ensure_ascii=False), encoding="utf-8")
    document, report = declared_module.build(fixture_path, tmp_path, "round41-heatpump", "2026-12-09T12:00:00Z")
    return declared_module, fixture_path, tmp_path, document, report


def test_the_built_document_validates_and_names_no_model(built):
    _, _, _, document, report = built
    assert isinstance(document, DeclaredAlignmentDocument)
    assert document.is_speech is False
    assert document.document_kind == "declared_alignment"
    assert {word.alignment_quality for word in document.words} == {"declared_known"}
    assert report["max_abs_delta_us"] is not None
    payload = document.model_dump(mode="json")
    for forbidden in ("model_name", "whisperx_version", "checkpoint_sha256", "config_sha256"):
        assert forbidden not in payload


def test_the_document_fingerprint_moves_when_a_word_moves(built):
    _, _, _, document, _ = built
    payload = document.model_dump(mode="json")
    payload["words"][2]["output_start_us"] += 1
    payload["words"][2]["output_start_frame"] = round(payload["words"][2]["output_start_us"] / 1_000_000 * 30)
    moved = DeclaredAlignmentDocument.model_validate(payload)
    assert moved.fingerprint() != document.fingerprint()


def test_a_word_that_claims_forced_quality_is_refused(built):
    _, _, _, document, _ = built
    payload = document.model_dump(mode="json")
    payload["words"][0]["alignment_quality"] = "forced"
    with pytest.raises(ValidationError):
        DeclaredAlignmentDocument.model_validate(payload)


def test_a_frame_that_disagrees_with_its_microseconds_is_refused(built):
    _, _, _, document, _ = built
    payload = document.model_dump(mode="json")
    payload["words"][4]["output_start_frame"] += 6
    with pytest.raises(ValidationError, match="disagrees with its frame"):
        DeclaredAlignmentDocument.model_validate(payload)


def test_a_word_no_beat_cites_is_refused(built):
    _, _, _, document, _ = built
    payload = document.model_dump(mode="json")
    payload["beats"][0]["word_ids"].pop()
    with pytest.raises(ValidationError, match="cited by exactly one beat"):
        DeclaredAlignmentDocument.model_validate(payload)


def test_a_word_filed_under_another_beat_is_refused(built):
    _, _, _, document, _ = built
    payload = document.model_dump(mode="json")
    payload["beats"][0]["word_ids"].append(payload["beats"][1]["word_ids"][0])
    with pytest.raises(ValidationError, match="filed under"):
        DeclaredAlignmentDocument.model_validate(payload)


def test_words_out_of_order_are_refused(built):
    _, _, _, document, _ = built
    payload = document.model_dump(mode="json")
    payload["words"][3]["output_start_us"] = 0
    payload["words"][3]["output_end_us"] = 1
    payload["words"][3]["output_start_frame"] = 0
    payload["words"][3]["output_end_frame_exclusive"] = 1
    with pytest.raises(ValidationError, match="monotonic"):
        DeclaredAlignmentDocument.model_validate(payload)


def test_tampered_audio_is_refused_with_the_hashes_named(built):
    declared_module, fixture_path, out_dir, _, _ = built
    fixture = json.loads(fixture_path.read_text(encoding="utf-8"))
    wav = out_dir / fixture["audio"]["filename"]
    data = bytearray(wav.read_bytes())
    data[len(data) // 2] ^= 0xFF
    wav.write_bytes(bytes(data))
    document, problems = declared_module.build(fixture_path, out_dir, "round41-heatpump", "2026-12-09T12:00:00Z")
    assert document is None
    assert any("audio sha256" in problem for problem in problems)


def test_a_speech_fixture_is_refused(built):
    declared_module, fixture_path, out_dir, _, _ = built
    fixture = json.loads(fixture_path.read_text(encoding="utf-8"))
    fixture["is_speech"] = True
    fixture_path.write_text(json.dumps(fixture, ensure_ascii=False), encoding="utf-8")
    document, problems = declared_module.build(fixture_path, out_dir, "round41-heatpump", "2026-12-09T12:00:00Z")
    assert document is None
    assert any("labelled synthetic" in problem for problem in problems)
