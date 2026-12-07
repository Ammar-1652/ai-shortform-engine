"""Pinned emoji assets: parity with the schema allowlist, hashes, and refusal behaviour."""

from __future__ import annotations

import hashlib
import json
import typing
from pathlib import Path

import pytest

from clipforge.emoji.registry import (
    load_manifest,
    require_supported_emoji,
    sequence_key,
)
from clipforge.errors import MediaError
from clipforge.schemas.advanced import TypographyEvent

ROOT = Path(__file__).resolve().parents[1]
MANIFEST_PATH = ROOT / "configs" / "emoji" / "noto-emoji.lock.json"
ASSET_DIR = ROOT / "assets" / "emoji" / "noto"


def _allowlisted_emoji() -> set[str]:
    annotation = typing.get_type_hints(TypographyEvent, include_extras=False)["emoji"]
    allowed: set[str] = set()
    for member in typing.get_args(annotation):
        if member is type(None):
            continue
        allowed.update(typing.get_args(member))
    return allowed


def test_every_allowlisted_emoji_has_pinned_artwork() -> None:
    manifest = load_manifest()
    missing = sorted(emoji for emoji in _allowlisted_emoji() if manifest.resolve(emoji) is None)
    assert missing == [], f"allowlisted emoji without pinned artwork: {missing}"
    assert len(manifest.assets) >= len(_allowlisted_emoji())


def test_manifest_hashes_match_the_committed_assets() -> None:
    payload = json.loads(MANIFEST_PATH.read_text())
    for asset in payload["assets"]:
        data = (ASSET_DIR / asset["file"]).read_bytes()
        assert hashlib.sha256(data).hexdigest() == asset["sha256"], asset["file"]
        assert data.lstrip().startswith(b"<?xml") or b"<svg" in data[:400], asset["file"]
    license_bytes = (ASSET_DIR / "LICENSE").read_bytes()
    assert hashlib.sha256(license_bytes).hexdigest() == payload["upstream"]["license_sha256"]
    assert payload["upstream"]["license"] == "Apache-2.0"


def test_sequence_key_ignores_variation_selectors() -> None:
    assert sequence_key("\u2764\ufe0f") == "2764"
    assert sequence_key("\u2764") == "2764"
    assert sequence_key("\u2764\u200d\U0001f525") == "2764_200d_1f525"


def test_unpinned_emoji_is_refused_with_its_sequence_named() -> None:
    assert require_supported_emoji(None, "typography context-line-v1") is None
    with pytest.raises(MediaError) as error:
        require_supported_emoji("\U0001f984", "typography context-line-v1")
    message = str(error.value)
    assert "1f984" in message
    assert "noto-emoji.lock.json" in message


def test_every_pinned_sequence_resolves_from_its_own_codepoints() -> None:
    manifest = load_manifest()
    for sequence in manifest.sequences():
        emoji = "".join(chr(int(part, 16)) for part in sequence.split("_"))
        asset = require_supported_emoji(emoji, "test")
        assert asset is not None
        assert asset.sequence == sequence
        assert asset.view_box == "0 0 128 128"
