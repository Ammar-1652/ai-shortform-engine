"""Consumers decide what a constructed transcript is good for.

A constructed transcript was authored from a TimeMap: no ASR engine ran and no model measured a
word boundary. Some consumers only need the words and the declared spans, and they accept it.
Others read a field that only an engine can fill, and they must say so loudly rather than fall
through to a default.
"""

from __future__ import annotations

from clipforge.errors import ClipforgeError
from clipforge.schemas.media import Transcript

CONSTRUCTED_ENGINE = "constructed"


class ConstructedTranscriptRefused(ClipforgeError):
    """Raised by a consumer that needs a transcript an engine actually measured."""


def refuse_constructed(document: Transcript, *, purpose: str) -> None:
    """Refuse an authored transcript where only a measured one will do."""
    if document.engine != CONSTRUCTED_ENGINE:
        return
    evidence = document.construction
    timemap = evidence.timemap_sha256[:12] if evidence is not None else "no evidence"
    raise ConstructedTranscriptRefused(
        f"{purpose} needs a transcript an ASR engine measured. This transcript is constructed from "
        f"TimeMap {timemap}: its word boundaries are authored, and no engine identity exists to read. "
        "Refusing rather than falling through to a default."
    )


def is_constructed(document: Transcript) -> bool:
    return document.engine == CONSTRUCTED_ENGINE
