"""Numeric claim parsing shared by the direction and plan schemas.

A diagram prints a display string next to a numeric magnitude. If the two disagree, the
picture states a number the plan never authorised, so the display has to be read back and
compared rather than trusted. This module reads the number out of a display string and
applies the one unit scaling an editorial display is allowed to use.
"""

from __future__ import annotations

import re
from decimal import Decimal, InvalidOperation

_NUMBER = re.compile(r"\d[\d,]*(?:\.\d+)?")
_SCALES = {
    "k": Decimal(1_000),
    "thousand": Decimal(1_000),
    "m": Decimal(1_000_000),
    "mn": Decimal(1_000_000),
    "million": Decimal(1_000_000),
    "b": Decimal(1_000_000_000),
    "bn": Decimal(1_000_000_000),
    "billion": Decimal(1_000_000_000),
}


class ClaimError(ValueError):
    """A claim whose display, value or evidence do not agree."""


def display_magnitude(display: str, unit: str) -> Decimal:
    """Read the magnitude a display string states, in the claim's own unit.

    Accepts an optional currency symbol or prefix, thousands separators, a decimal part and
    an explicit scale suffix (`K`, `M`, `B`, or the words). Refuses a display with no number,
    with more than one number, or with a suffix that contradicts the declared unit.
    """

    if not display or not display.strip():
        raise ClaimError("display string is empty")
    numbers = _NUMBER.findall(display)
    if not numbers:
        raise ClaimError(f"display string states no number: {display!r}")
    if len(numbers) > 1:
        raise ClaimError(f"display string states more than one number: {display!r}")
    try:
        magnitude = Decimal(numbers[0].replace(",", ""))
    except InvalidOperation as error:  # pragma: no cover - the regex admits only digits
        raise ClaimError(f"display number is unreadable: {display!r}") from error

    lowered = display.lower()
    suffix = lowered.rsplit(numbers[0].lower(), 1)[-1]
    letters = "".join(character for character in suffix if character.isalpha())
    # The unit may follow the scale (`900K USD`) or wrap it, so drop the declared unit first
    # and then read whatever remains as the one allowed scale suffix.
    letters = letters.replace(unit.lower(), "").strip()
    scale = _SCALES.get(letters)
    if scale is not None:
        magnitude *= scale
        letters = ""
    if letters:
        raise ClaimError(f"display string carries an unexpected unit {letters!r}: {display!r}")
    return magnitude


def claim_display_agrees(display: str | None, value: int, unit: str) -> bool:
    """True when the display states exactly the authorised magnitude."""

    if display is None:
        return True
    try:
        return display_magnitude(display, unit) == Decimal(value)
    except ClaimError:
        return False
