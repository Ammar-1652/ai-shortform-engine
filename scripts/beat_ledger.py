"""Turn a measured caption report into a frame ledger: what the film draws, frame by frame.

    .venv/bin/python scripts/beat_ledger.py --report REPORT.json --out LEDGER.json

The report is the browser measurement of the mounted composition; its per-frame obstacle ids are the
objects the film actually put on the screen. This script keeps only what a beat contract needs: which
cards were on screen, which drawn objects were present, when each drawn object first appeared, and the
film's own beat pitch measured from its drawing events. Nothing here is read from a direction.
"""

from __future__ import annotations

import argparse
import json
import statistics
from pathlib import Path

CARD_PREFIX = "card-"
CLUSTER_FRAMES = 3


def build_ledger(report: dict) -> dict:
    measured = report["measured"]
    drawn_frames: dict[str, list[int]] = {}
    cards_on_screen: dict[str, int] = {}
    frames: list[dict] = []
    for entry in measured:
        frame = entry["frame"]
        present = sorted(entry.get("obstacle_ids") or [])
        cards = [name for name in present if name.startswith(CARD_PREFIX)]
        drawn = [name for name in present if not name.startswith(CARD_PREFIX)]
        # The direction's own drawn ids, when the report carries them: rule E checks a direction
        # against a direction, and a DOM id (glyph-curve, value-number-0) is a name no beat declares.
        declared = sorted(entry.get("drawn_ids") or [])
        if declared:
            drawn = declared
        for card in cards:
            cards_on_screen[card] = cards_on_screen.get(card, 0) + 1
        for object_id in drawn:
            drawn_frames.setdefault(object_id, []).append(frame)
        frames.append({"frame": frame, "cards": cards, "drawn": drawn})
    # An object present on frame 0 is the layout, not a drawing event: it is on the screen before the
    # film's first beat and cannot say anything about when a beat began.
    events = sorted(
        {firsts[0] for object_id, firsts in drawn_frames.items() if firsts[0] > 0}
    )
    # A label lands one frame after its glyph; both belong to the same beat. Events closer than the
    # cluster tolerance are one drawing event, so the pitch is the beat pitch and not the frame gap
    # between an object and the label that names it.
    clustered: list[int] = []
    for event in events:
        if not clustered or event - clustered[-1] > CLUSTER_FRAMES:
            clustered.append(event)
    events = clustered
    gaps = [later - earlier for earlier, later in zip(events, events[1:])]
    return {
        "frame_count": len(measured),
        "frames": frames,
        "drawn_frames": drawn_frames,
        "cards_on_screen": cards_on_screen,
        "drawing_events": events,
        "first_drawn_frame": events[0] if events else 0,
        "pitch_frames": int(statistics.median(gaps)) if gaps else 0,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--report", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    report = json.loads(Path(args.report).read_text(encoding="utf-8"))
    ledger = build_ledger(report)
    Path(args.out).write_text(json.dumps(ledger, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(
        f"{ledger['frame_count']} frames, {len(ledger['drawn_frames'])} drawn objects, "
        f"{len(ledger['cards_on_screen'])} cards, first drawing at frame {ledger['first_drawn_frame']}, "
        f"pitch {ledger['pitch_frames']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
