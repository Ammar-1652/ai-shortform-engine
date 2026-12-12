"""One function computes a beat's window, so the check can disagree with the arithmetic that built it.

The blueprint's statement films charged a caption as `reading_frames(text) + reveal` and then asked
`charge_after_legibility` whether `frames - reveal` was at least the charge. That is one statement
written twice: it cannot fail, and it did not, on any film. The board charged its lines the same rule
again, correctly, with a real comparison. These tests hold the single expression and the plant that
proves the check can now refuse a window built short.
"""
from __future__ import annotations

from clipforge.hero import reading_rate

TEXT = "الفيزياء محسومة والمتبقي هو الانتشار"


def test_the_window_is_the_landing_plus_the_settle() -> None:
    assert reading_rate.window_for(TEXT, 22) == 22 + reading_rate.settle_frames(TEXT)


def test_the_board_charges_each_line_with_the_same_function() -> None:
    """A board's line and a statement film's caption are the same rule, not two copies of it."""
    assert reading_rate.line_floor([(TEXT, 40)]) == reading_rate.window_for(TEXT, 40)


def test_a_window_built_short_is_refused() -> None:
    """The plant: the old arithmetic, twenty frames short, which the old check agreed with."""
    reveal = 22
    short = reading_rate.reading_frames(TEXT) + reveal - 20
    complaint = reading_rate.charge_after_legibility(TEXT, short, reveal)
    assert complaint is not None
    assert "the rule needs" in complaint


def test_a_window_built_by_the_function_is_accepted() -> None:
    reveal = 22
    assert reading_rate.charge_after_legibility(TEXT, reading_rate.window_for(TEXT, reveal), reveal) is None


def test_a_line_that_lands_late_in_its_window_is_refused() -> None:
    """The board's shape of the same defect: a line landing 20 frames before the window ends."""
    window = reading_rate.window_for(TEXT, 0)
    assert reading_rate.line_charge_violations([(TEXT, window - 20)], window) != []
