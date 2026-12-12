"""The receipt recomputes the props fingerprint, and a stored copy is checked rather than trusted.

On 2026-12-12 the props model learned `quiets`, so `build_fixture_props.py` stopped writing a stored
`fingerprint` beside the props - the receipt derives it. The receipt builder then refused every props
file the builder produced ("the file says None"), because it compared the absent field to the
recomputation. These tests hold both halves of the rule: an absent stored fingerprint is not a problem,
and a stored one that disagrees is refused.
"""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from build_fixture_receipt import fingerprint_problem  # noqa: E402

RECOMPUTED = "d7af800179bd387e857b53012caec551f4c726e8b9faee6326be0a676b1d5db2"


def test_a_props_file_with_no_stored_fingerprint_is_not_a_problem() -> None:
    """What build_fixture_props.py writes now: derived, not stored. The receipt must still build."""
    assert fingerprint_problem(None, RECOMPUTED) is None


def test_a_stored_fingerprint_that_agrees_is_not_a_problem() -> None:
    assert fingerprint_problem(RECOMPUTED, RECOMPUTED) is None


def test_a_stored_fingerprint_that_disagrees_is_refused_naming_both() -> None:
    """The plant: the old 480d787f props file against props that now hash to d7af8001."""
    complaint = fingerprint_problem("480d787f6bdfab618e1bf27f1a596db4b5188c642e9671e9c0e3888535ff1bd3", RECOMPUTED)
    assert complaint is not None
    assert "480d787f" in complaint and "d7af8001" in complaint
