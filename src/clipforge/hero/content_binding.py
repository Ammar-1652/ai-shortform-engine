"""A direction's content-set digest, checked against the file instead of trusted.

Every direction carries `content_set_sha256`. Until this module existed nothing compared it with the
content set: the value travelled into the props and was believed. Three of the five directions in the
tree then declared a digest the content set no longer had, which makes a direction source-adjacent
rather than source-bound.

The rule here is a refusal, not a warning: a direction whose declared digest is not the file's digest
cannot be built, and the refusal names both numbers so the rebind is a one-line decision rather than a
search.
"""

from __future__ import annotations

import hashlib
import json
from datetime import date
from pathlib import Path

from pydantic import Field

from clipforge.schemas.common import ContractModel


_SHA256 = r"^[0-9a-f]{64}$"


class ContentSetRebind(ContractModel):
    """One recorded move of a direction's content-set digest.

    The history is a record, not a proof: `from_sha256` points at a content set that no longer exists, so
    nothing can verify that the move happened the way the entry says. What can be checked is the tail -
    the last entry's `to_sha256` must be the digest the document declares now - and that is what
    require_rebind_tail() refuses on.
    """

    from_sha256: str = Field(pattern=_SHA256)
    to_sha256: str = Field(pattern=_SHA256)
    at: date
    why: str = Field(min_length=1, max_length=600)


class ContentBindingError(RuntimeError):
    """The direction's declared content-set digest is not the content set's digest."""


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with Path(path).open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def declared_content_digest(direction: dict) -> str | None:
    value = direction.get("content_set_sha256")
    return value if isinstance(value, str) else None


def require_current_binding(direction: dict, content_path: Path) -> str:
    """Return the content set's digest, or refuse when the direction declares another one."""
    actual = sha256_file(content_path)
    declared = declared_content_digest(direction)
    if declared is None:
        raise ContentBindingError(
            f"{direction.get('direction_id', '<no direction_id>')} declares no content_set_sha256; "
            f"the content set at {content_path} hashes {actual}"
        )
    if declared != actual:
        raise ContentBindingError(
            f"{direction.get('direction_id', '<no direction_id>')} declares content_set_sha256 {declared} "
            f"but {content_path} hashes {actual}; rebind the direction to the content it is built from "
            "rather than building against a digest the content no longer has"
        )
    return actual


def rebind(direction_path: Path, content_path: Path, *, why: str, at: str) -> dict:
    """Point a direction at the content set as it now stands, and record the move in the document."""
    path = Path(direction_path)
    direction = json.loads(path.read_text(encoding="utf-8"))
    actual = sha256_file(content_path)
    previous = declared_content_digest(direction)
    if previous == actual:
        return direction
    direction["content_set_sha256"] = actual
    history = direction.setdefault("content_set_rebinds", [])
    history.append(
        {
            "from_sha256": previous,
            "to_sha256": actual,
            "at": at,
            "why": why,
        }
    )
    path.write_text(json.dumps(direction, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return direction


def require_rebind_tail(direction_id: str, declared: str, rebinds: list[ContentSetRebind]) -> None:
    """Refuse a history whose last entry is not the digest the document declares now.

    Only the tail is verified. An earlier entry names a content set that no longer exists, so its
    to_sha256 can be neither confirmed nor contradicted; the history is recorded, and this function
    checks the one link that still points at something.
    """
    if not rebinds:
        return
    tail = rebinds[-1].to_sha256
    if tail != declared:
        raise ValueError(
            f"{direction_id} declares content_set_sha256 {declared} but its last recorded rebind ends at "
            f"{tail}; the history and the declared digest disagree about which content set this direction "
            "is bound to"
        )
