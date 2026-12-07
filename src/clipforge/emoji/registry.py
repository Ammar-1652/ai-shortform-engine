"""Pinned emoji resolution for the plan stage (round-39 section 3.1).

The renderer refuses an emoji it cannot draw, which stops tofu but only at render time.
This module moves the same judgement to planning, where the amendment wants it: a plan
that cannot be drawn should not be authorized in the first place.

The pinned set is the manifest written by ``scripts/fetch_emoji_assets.py``. Resolution
is by codepoint sequence, ignoring variation selectors, so the text form and the emoji
form of the same character agree.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from clipforge.errors import MediaError

VARIATION_SELECTORS = "\ufe0e\ufe0f"


@dataclass(frozen=True, slots=True)
class EmojiAsset:
    """One pinned emoji artwork file."""

    sequence: str
    codepoints: tuple[str, ...]
    file: str
    sha256: str
    view_box: str


@dataclass(frozen=True, slots=True)
class EmojiManifest:
    """The pinned emoji set, as recorded upstream and per file."""

    repository: str
    commit: str
    license: str
    assets: dict[str, EmojiAsset]

    def resolve(self, emoji: str | None) -> EmojiAsset | None:
        if not emoji:
            return None
        return self.assets.get(sequence_key(emoji))

    def sequences(self) -> list[str]:
        return sorted(self.assets)


def sequence_key(emoji: str) -> str:
    """Lowercase hex codepoints joined with underscores, variation selectors dropped."""
    cleaned = "".join(character for character in emoji.strip() if character not in VARIATION_SELECTORS)
    return "_".join(f"{ord(character):x}" for character in cleaned)


def _manifest_path() -> Path:
    return Path(__file__).resolve().parents[3] / "configs" / "emoji" / "noto-emoji.lock.json"


@lru_cache(maxsize=1)
def load_manifest(path: Path | None = None) -> EmojiManifest:
    manifest_path = path or _manifest_path()
    payload = json.loads(manifest_path.read_text(encoding="utf-8"))
    assets = {
        asset["sequence"]: EmojiAsset(
            sequence=asset["sequence"],
            codepoints=tuple(asset["codepoints"]),
            file=asset["file"],
            sha256=asset["sha256"],
            view_box=asset["view_box"],
        )
        for asset in payload["assets"]
    }
    upstream = payload["upstream"]
    return EmojiManifest(
        repository=upstream["repository"],
        commit=upstream["commit"],
        license=upstream["license"],
        assets=assets,
    )


def require_supported_emoji(emoji: str | None, where: str) -> EmojiAsset | None:
    """Return the pinned asset, or raise with an actionable message.

    A missing emoji is not an error here: whether an emoji is required at all is the
    caller's contract, and the schema already enforces it for context lines.
    """
    if not emoji:
        return None
    manifest = load_manifest()
    asset = manifest.resolve(emoji)
    if asset is not None:
        return asset
    key = sequence_key(emoji)
    raise MediaError(
        f"{where}: emoji {emoji!r} (U+{key.replace('_', ' U+').upper()}) has no pinned artwork; "
        f"add sequence {key} to configs/emoji/noto-emoji.lock.json with "
        "scripts/fetch_emoji_assets.py, or use one of the "
        f"{len(manifest.assets)} pinned sequences"
    )
