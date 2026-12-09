"""The receipt a fixture film travels with: what made it, and which checks actually ran.

Every field is required and none of them is defaulted, because a receipt that can be produced with a
missing sha is a receipt that says nothing. The statuses stay separate on purpose: a film can be
rendered without being technically checked, direction-derived without being source-led, and reviewed
by nobody at all, and one boolean called "ready" would hide all four.
"""

from __future__ import annotations

from typing import Literal

from pydantic import Field, model_validator

from clipforge.schemas.common import EntityId, Versioned

_SHA = r"^[0-9a-f]{64}$"

STATUS_NAMES = (
    "rendered",
    "technically_checked",
    "artifact_integrity_verified",
    "direction_derived",
    "source_led",
    "creatively_reviewed",
    "human_approved",
)


class StatusRow(Versioned):
    """One status, with the evidence that supports it. A status without evidence is refused."""

    value: bool
    evidence: str = Field(min_length=1, max_length=400)


class FixtureReceipt(Versioned):
    document_kind: Literal["fixture_receipt"] = "fixture_receipt"
    receipt_id: EntityId
    alignment_kind: Literal["declared_known"]
    fixture_id: EntityId
    audio_sha256: str = Field(pattern=_SHA)
    verification_sha256: str = Field(pattern=_SHA)
    direction_id: EntityId
    props_fingerprint: str = Field(pattern=_SHA)
    compiler_version: str = Field(min_length=1, max_length=120)
    film_sha256: str = Field(pattern=_SHA)
    film_frames: int = Field(gt=0)
    film_duration_us: int = Field(gt=0)
    film_width: int = Field(gt=0)
    film_height: int = Field(gt=0)
    slate_label: str = Field(min_length=1, max_length=120)
    statuses: dict[str, StatusRow]

    @model_validator(mode="after")
    def every_status_is_named_and_evidenced(self) -> "FixtureReceipt":
        missing = [name for name in STATUS_NAMES if name not in self.statuses]
        if missing:
            raise ValueError(f"{self.receipt_id}: the receipt is missing the statuses {missing}")
        unknown = [name for name in self.statuses if name not in STATUS_NAMES]
        if unknown:
            raise ValueError(f"{self.receipt_id}: unknown statuses {unknown}")
        if not self.statuses["rendered"].value:
            raise ValueError(f"{self.receipt_id}: a receipt for a film that is not rendered is not a receipt")
        if self.statuses["creatively_reviewed"].value and "codex" not in self.statuses["creatively_reviewed"].evidence.lower():
            raise ValueError(f"{self.receipt_id}: creative review is claimed without saying who reviewed it")
        return self
