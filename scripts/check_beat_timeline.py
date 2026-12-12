"""Refuse a film whose drawing does not sit in the beat the direction declares.

    .venv/bin/python scripts/check_beat_timeline.py --direction TIMELINE.json --ledger LEDGER.json
    .venv/bin/python scripts/check_beat_timeline.py --direction-kind board \
        --direction BOARD_DIRECTION.json --ledger LEDGER.json [--plant]

Rule E for a film with no words: the ledger is measured from the render, the beat windows come from the
direction's own budgets, and every object a beat declares must first be drawn inside that beat's window.
Exit 1 on any violation, so a moved graphic is a red gate rather than a review note.

TWO KINDS OF DIRECTION, AND THE ADAPTER IS NAMED. A statement film's direction is a
BeatTimelineDirection and is validated as one, evidence coverage included. A board direction is not:
it carries graphic_data, captions, lanes and line styles and it lacks the statement film's refusals,
authored_by and provenance note, so it is read through `read_board_direction` - the beat id, the ids each
beat declares drawing, and its budget, which are the only three facts this rule reads. The output says
which adapter ran and what it read, and a board direction the adapter cannot read is refused by name
rather than skipped. Writing the missing keys onto the document to satisfy the statement-film model
would be manufacturing a compliant document, which is what this round exists to stop.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, ".")

from clipforge.hero.beat_timeline import (  # noqa: E402
    BeatTimelineDirection,
    BoardDirectionRefusal,
    beat_windows,
    check_beat_timeline,
    check_board_timeline,
    read_board_direction,
)


def planted(direction, ledger: dict, content_set: dict, provenance: dict, board: bool) -> list[str]:
    """Move one declared object one frame before its own beat's window and return the rule's answer."""
    windows = beat_windows(direction.beats, ledger)
    target = next(
        ((beat, window) for beat, window in zip(direction.beats, windows) if beat.drawn_ids and window[0] > 0),
        None,
    )
    if target is None:
        return ["plant: no beat with a drawn object and a window to move it out of"]
    beat, window = target
    moved = json.loads(json.dumps(ledger))
    object_id = beat.drawn_ids[0]
    early = window[0] - 1
    moved["drawn_frames"][object_id] = [early] + [f for f in moved["drawn_frames"][object_id] if f != early]
    problems = (
        check_board_timeline(direction, moved) if board else check_beat_timeline(direction, content_set, moved, provenance)
    )
    named = [
        problem for problem in problems
        if problem.startswith("E: ") and object_id in problem and "outside its window" in problem
    ]
    if not named:
        return [f"plant: {object_id} moved to frame {early}, one before its window, was not refused"]
    return [f"plant: {object_id} moved to frame {early} is refused: {named[0]}"]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--direction", required=True)
    parser.add_argument("--ledger", required=True)
    parser.add_argument("--direction-kind", choices=("statement", "board"), default="statement")
    parser.add_argument("--content", default="configs/editorial/visual-language-spacing-v1.json")
    parser.add_argument("--provenance", default="configs/editorial/visual-language-spacing-v1.provenance.json")
    parser.add_argument("--plant", action="store_true", help="move one drawn object outside its beat's window")
    args = parser.parse_args()

    ledger = json.loads(Path(args.ledger).read_text(encoding="utf-8"))
    document = json.loads(Path(args.direction).read_text(encoding="utf-8"))
    content_set = json.loads(Path(args.content).read_text(encoding="utf-8"))
    provenance = json.loads(Path(args.provenance).read_text(encoding="utf-8"))

    board = args.direction_kind == "board"
    if board:
        try:
            direction = read_board_direction(document)
        except BoardDirectionRefusal as refusal:
            print(f"{args.direction}: the board adapter cannot read it: {refusal}")
            return 1
        print(
            f"adapter: board direction read for beat_id, drawn_ids and min_frames only "
            f"({len(direction.beats)} beats of {direction.direction_id}); evidence coverage is the "
            "statement film's contract and is not claimed here"
        )
        problems = check_board_timeline(direction, ledger)
    else:
        direction = BeatTimelineDirection.model_validate_json(Path(args.direction).read_text(encoding="utf-8"))
        print("adapter: none, the direction is a BeatTimelineDirection and is validated as one")
        problems = check_beat_timeline(direction, content_set, ledger, provenance)

    rule_e = [problem for problem in problems if problem.startswith("E: ")]
    budget = [problem for problem in problems if problem.startswith("BUDGET: ")]
    coverage = [problem for problem in problems if not problem.startswith(("E: ", "BUDGET: "))]
    for problem in problems:
        print(problem)

    if args.plant:
        planted_problems = planted(direction, ledger, content_set, provenance, board)
        print(planted_problems[0])
        if planted_problems[0].startswith("plant: ") and "was not refused" in planted_problems[0]:
            return 1
        if planted_problems[0].startswith("plant: no beat"):
            return 1

    print(
        f"{len(rule_e)} rule-E problems, {len(budget)} beat-budget shortfalls (reported, not gated), "
        f"{len(coverage)} evidence-coverage problems, {ledger['frame_count']} frames"
    )
    return 1 if rule_e else 0


if __name__ == "__main__":
    raise SystemExit(main())
