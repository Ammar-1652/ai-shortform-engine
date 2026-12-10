"""Refuse a film whose drawing does not sit in the beat the direction declares.

    .venv/bin/python scripts/check_beat_timeline.py --direction TIMELINE.json --ledger LEDGER.json

Rule E for a film with no words: the ledger is measured from the render, the beat windows are derived
from the ledger's own drawing events, and every object a beat declares must first be drawn inside that
beat's window. Exit 1 on any violation, so a moved graphic is a red gate rather than a review note.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, ".")

from clipforge.hero.beat_timeline import BeatTimelineDirection, check_beat_timeline  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--direction", required=True)
    parser.add_argument("--ledger", required=True)
    parser.add_argument("--content", default="configs/editorial/visual-language-spacing-v1.json")
    parser.add_argument("--provenance", default="configs/editorial/visual-language-spacing-v1.provenance.json")
    args = parser.parse_args()
    direction = BeatTimelineDirection.model_validate_json(
        Path(args.direction).read_text(encoding="utf-8")
    )
    ledger = json.loads(Path(args.ledger).read_text(encoding="utf-8"))
    content_set = json.loads(Path(args.content).read_text(encoding="utf-8"))
    provenance = json.loads(Path(args.provenance).read_text(encoding="utf-8"))
    problems = check_beat_timeline(direction, content_set, ledger, provenance)
    rule_e = [problem for problem in problems if problem.startswith("E: ")]
    budget = [problem for problem in problems if problem.startswith("BUDGET: ")]
    coverage = [problem for problem in problems if not problem.startswith(("E: ", "BUDGET: "))]
    for problem in problems:
        print(problem)
    print(
        f"{len(rule_e)} rule-E problems, {len(budget)} beat-budget shortfalls (reported, not gated), "
        f"{len(coverage)} evidence-coverage problems, {ledger['frame_count']} frames"
    )
    return 1 if rule_e else 0


if __name__ == "__main__":
    raise SystemExit(main())
