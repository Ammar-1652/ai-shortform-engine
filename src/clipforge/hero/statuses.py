"""The seven statuses a film can hold, each separate, in one home.

A film can be rendered and not checked, checked and not direction-derived, direction-derived and not
source-led, and reviewed by nobody. One boolean called "ready" would hide all of that, so the names
live here and every receipt imports them rather than keeping a copy.
"""

from __future__ import annotations

STATUS_NAMES = (
    "rendered",
    "technically_checked",
    "artifact_integrity_verified",
    "direction_derived",
    "source_led",
    "creatively_reviewed",
    "human_approved",
)
