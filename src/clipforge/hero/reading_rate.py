"""The reading rule: how long a film must hold the words a beat brings, in one place and at one rate.

WHY ONE PLACE. Two paths were charging reading time and they did not agree. The board's beats were
budgeted from this rule at 300 words a minute, and every one of the eight beats in the two accepted
board films came out at exactly its own requirement with zero frames of slack: the budget was the
rule, so the rule could never fail them. The statement films were budgeted per character
(cjk/4.5 + other/15 + 1.5 s, the caption schedule's allowance), which charges about 1.9x what 300 wpm
gives, so the same engine held two standards 1.9x apart and called both of them readable. A rate that
is also the budget cannot judge the budget. This module is the one home for the rate, so a film's
timing and a film's check can only ever read the same number, and so changing the number is one edit
rather than a hunt.

THE RATE IS 180. The board builder used 300, and at 300 the board films sit at exactly zero because
they were built from that number - a rule cannot judge the constant it is made of. 230 still left them
short by 70 and 51 frames. 180 is the first rate at which the rule fails a film that is too fast, and
it fails two films that builder made. scripts/reading_budget_report.py prints what each published
film comes to at 300, 230 and 180.
"""
from __future__ import annotations

READING_WORDS_PER_MINUTE = 180


def reading_frames(text: str, fps: int = 30, words_per_minute: int | None = None) -> int:
    """Frames a beat needs on screen for its own new text to be read once.

    Words are the whitespace-separated words of the text the beat itself newly draws, and nothing
    else: text an earlier beat already put on the board is not charged again, because it has been read
    and it is still there. The ceiling is exact integer arithmetic, so the same text and rate give the
    same frames in every path and on every machine.
    """
    rate = READING_WORDS_PER_MINUTE if words_per_minute is None else words_per_minute
    words = len(text.split())
    return -(-words * fps * 60 // rate)


def reading_seconds(text: str, words_per_minute: int | None = None) -> float:
    rate = READING_WORDS_PER_MINUTE if words_per_minute is None else words_per_minute
    return round(len(text.split()) * 60 / rate, 2)
