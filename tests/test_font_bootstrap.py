"""The pinned font bootstrap must refuse anything but the recorded exact artifacts."""

from __future__ import annotations

import copy
import hashlib
import json
import re
import urllib.parse
from pathlib import Path

import pytest
from scripts.bootstrap_fonts import (
    FontBootstrapError,
    fonts_for_pack,
    load_lock,
    stage,
    validate_lock,
    verify_staged,
)

ROOT = Path(__file__).resolve().parents[1]


def _write_font(path: Path, payload: bytes) -> str:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(payload)
    return hashlib.sha256(payload).hexdigest()


@pytest.fixture()
def lock() -> dict:
    return load_lock(ROOT / "configs/fonts/fonts.lock.json")


@pytest.fixture()
def small_lock(tmp_path: Path) -> dict:
    digest = hashlib.sha256(b"staged-bytes").hexdigest()
    return {
        "schema_version": "1.0.0",
        "packs": {"core": {"production_profiles": ["profile-a"], "fonts": ["font-a.ttf"]}},
        "fonts": [
            {
                "staged_name": "font-a.ttf",
                "sha256": digest,
                "bytes": len(b"staged-bytes"),
                "packs": ["core"],
                "language_coverage": ["Latin"],
                "license": {"spdx": "OFL-1.1", "notice": "SIL Open Font License 1.1"},
                "artifact": {
                    "kind": "release-zip",
                    "version": "v1.2.3",
                    "url": "https://example.invalid/font-v1.2.3.zip",
                    "sha256": "0" * 64,
                    "member": "font-a.ttf",
                },
            }
        ],
    }


def test_committed_lock_is_valid(lock: dict) -> None:
    validate_lock(lock)
    assert {font["staged_name"] for font in lock["fonts"]} >= {
        "clipforge-dejavu-bold.ttf",
        "clipforge-noto-cjk-bold.ttc",
        "clipforge-noto-arabic-bold.ttf",
    }


def test_lock_hashes_match_the_renderer_and_staging_pins(lock: dict) -> None:
    locked = {font["sha256"] for font in lock["fonts"]}
    fonts_ts = (ROOT / "apps/renderer/src/captions/fonts.ts").read_text(encoding="utf-8")
    staging = (ROOT / "apps/renderer/scripts/caption-fonts.mjs").read_text(encoding="utf-8")
    for source in (fonts_ts, staging):
        for match in re.finditer(r'"([0-9a-f]{64})"', source):
            assert match.group(1) in locked, f"{match.group(1)} is pinned in code but missing from the lock"


def test_every_font_records_source_version_license_hash_and_coverage(lock: dict) -> None:
    for font in lock["fonts"]:
        assert font["language_coverage"], font["staged_name"]
        assert font["license"]["spdx"] and font["license"]["notice"], font["staged_name"]
        assert font["packs"], font["staged_name"]
        artifact = font["artifact"]
        if artifact["kind"] == "unrecorded":
            assert artifact["note"], font["staged_name"]
            continue
        version, url = artifact["version"], urllib.parse.unquote(artifact["url"])
        assert version in url, font["staged_name"]


def test_packs_name_their_production_profiles(lock: dict) -> None:
    for pack, entry in lock["packs"].items():
        assert entry["production_profiles"], pack
        assert entry["fonts"], pack


def test_mutable_endpoint_is_refused(small_lock: dict) -> None:
    small_lock["fonts"][0]["artifact"]["url"] = "https://example.invalid/latest/font.zip"
    with pytest.raises(FontBootstrapError, match="mutable endpoint"):
        validate_lock(small_lock)


def test_url_without_its_version_is_refused(small_lock: dict) -> None:
    small_lock["fonts"][0]["artifact"]["url"] = "https://example.invalid/font.zip"
    with pytest.raises(FontBootstrapError, match="exact version"):
        validate_lock(small_lock)


def test_missing_license_is_refused(small_lock: dict) -> None:
    small_lock["fonts"][0]["license"] = {"spdx": "OFL-1.1"}
    with pytest.raises(FontBootstrapError, match="license and notice"):
        validate_lock(small_lock)


def test_unrecorded_artifact_needs_a_note(small_lock: dict) -> None:
    small_lock["fonts"][0]["artifact"] = {"kind": "unrecorded"}
    with pytest.raises(FontBootstrapError, match="unrecorded artifact needs a note"):
        validate_lock(small_lock)


def test_stage_copies_and_verifies(small_lock: dict, tmp_path: Path) -> None:
    extracted = tmp_path / "extracted"
    _write_font(extracted / "font-a.ttf", b"staged-bytes")
    dest = tmp_path / "staged"
    staged = stage(small_lock, "core", extracted, dest)
    assert [path.name for path in staged] == ["font-a.ttf"]
    assert verify_staged(small_lock, "core", dest) == []


def test_stage_refuses_a_changed_hash_before_copying(small_lock: dict, tmp_path: Path) -> None:
    extracted = tmp_path / "extracted"
    _write_font(extracted / "font-a.ttf", b"different-bytes")
    dest = tmp_path / "staged"
    with pytest.raises(FontBootstrapError, match=r"size changed|hash changed"):
        stage(small_lock, "core", extracted, dest)
    assert not (dest / "font-a.ttf").exists()


def test_stage_refuses_a_symlink(small_lock: dict, tmp_path: Path) -> None:
    real = tmp_path / "real.ttf"
    _write_font(real, b"staged-bytes")
    extracted = tmp_path / "extracted"
    extracted.mkdir()
    (extracted / "font-a.ttf").symlink_to(real)
    with pytest.raises(FontBootstrapError, match="not a regular file"):
        stage(small_lock, "core", extracted, tmp_path / "staged")


def test_verify_staged_reports_a_changed_file(small_lock: dict, tmp_path: Path) -> None:
    dest = tmp_path / "staged"
    _write_font(dest / "font-a.ttf", b"tampered-bytes")
    problems = verify_staged(small_lock, "core", dest)
    assert problems and "font-a.ttf" in problems[0]


def test_missing_staged_file_is_reported(small_lock: dict, tmp_path: Path) -> None:
    problems = verify_staged(small_lock, "core", tmp_path / "empty")
    assert problems and "not a regular file" in problems[0]


def test_fonts_for_pack_is_ordered_by_the_pack(lock: dict) -> None:
    names = [font["staged_name"] for font in fonts_for_pack(lock, "core")]
    assert names == lock["packs"]["core"]["fonts"]
    with pytest.raises(FontBootstrapError, match="unknown pack"):
        fonts_for_pack(lock, "nope")


def test_lock_file_is_json_and_stable(lock: dict) -> None:
    path = ROOT / "configs/fonts/fonts.lock.json"
    assert json.loads(path.read_text(encoding="utf-8")) == lock
    clone = copy.deepcopy(lock)
    assert clone["fonts"] == lock["fonts"]
