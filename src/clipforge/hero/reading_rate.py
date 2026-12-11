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


def legible_frames(window_frames: int, text_end: int) -> int:
    """Frames in which a beat's new text is complete and still: from the frame it finishes to the window's end.

    A charge counted from the window's start is a charge a beat can claim while its caption is still
    being written, so the count starts at the frame the last word lands. A beat whose ink keeps moving
    through its window after that does not shorten the charge: the text is legible from that frame on.
    """
    return window_frames - text_end


def charge_after_legibility(text: str, window_frames: int, text_end: int, label: str = "") -> str | None:
    """Why a beat does not give its new text its own reading charge after the text is legible, or None.

    The message names the frames, so a direction that satisfies the rate by never letting its caption
    settle is refused here rather than passing a budget it paid while the words were still arriving.
    """
    charge = reading_frames(text)
    legible = legible_frames(window_frames, text_end)
    if legible >= charge:
        return None
    where = f"{label}: " if label else ""
    return (
        f"{where}its new text is complete and still for {legible} of its {window_frames} frames, and the "
        f"reading rule charges {charge} for its {len(text.split())} words. The charge is counted from the "
        "frame the text is legible, not from the start of the window: a caption still being written is "
        "not a caption being read."
    )


# A settle shorter than this is not a settle: the eye needs a moment on the finished line before the
# next beat starts drawing. It is also where the motion rule's headroom comes from - a beat whose settle
# is this and whose last line charges less than 70 ends 20 frames under the 90-frame cap, by construction
# rather than by a number that happens to land there.
MIN_SETTLE_FRAMES = 70


def settle_frames(text: str) -> int:
    """The frames a beat settles for after its last line lands: the line's own charge, or the minimum."""
    return max(reading_frames(text), MIN_SETTLE_FRAMES)


def line_floor(units: list[tuple[str, int]]) -> int:
    """The window a beat needs when each line is charged from its own landing.

    A board writes lines, and a line that lands at frame 40 is not read while the next one is being
    written. Charging the beat's whole text from the last landing would ask a two-line hook for the sum
    of both lines after the second one arrives, which is longer than the film's own motion rule allows
    and is not what a reader does. Each line is charged from its own landing, and the window is the
    latest of those landings plus that line's own charge.
    """
    return max((landing + settle_frames(text) for text, landing in units), default=0)


def line_charge_violations(units: list[tuple[str, int]], window_frames: int, label: str = "") -> list[str]:
    """Every line that does not get its own reading charge after the frame it lands on."""
    where = f"{label}: " if label else ""
    violations = []
    for text, landing in units:
        charge = reading_frames(text)
        legible = legible_frames(window_frames, landing)
        if legible >= charge:
            continue
        violations.append(
            f"{where}the line {text!r} lands on frame {landing} and is legible for {legible} frames of the "
            f"{window_frames}-frame window, and the reading rule charges {charge} for its {len(text.split())} "
            "words. A line is charged from its own landing, not from the end of the beat."
        )
    return violations
