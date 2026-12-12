"""Build renderer props for one visual-language film from the generated scene artifact.

Props are read from apps/renderer/src/languages/demo-scene.generated.json, which the scene generator
writes in the same run as the TypeScript module. Nothing here parses TypeScript.
"""

from __future__ import annotations

import argparse
import json
import math
import re
from pathlib import Path

from clipforge.paths import find_repo_root

DATA = Path("apps/renderer/src/languages/demo-scene.generated.json")

# The rect each layout reserves for its caption, in frame pixels. This is the container the
# caption's drawn box is measured against: a layout that draws outside it is a plan-time failure,
# not a reviewer's judgement. Kept here rather than in the components so the declaration is data
# that a check can read without running the renderer's DOM.
FRAME_W, FRAME_H, SAFE = 1080, 1920, 72
SWISS_ROWS = {"margin": 72, "gutter": 20, "rows": 12}


# The masthead's declared zone. It was 330 until the separation floor needed room: 24 px of the
# zone's slack went to the statement band (930 -> 906) and 12 more gave the tightest row 2 px of
# daylight (906 -> 894). The component in SwissMotion.tsx declares the same 294, and the two must
# move together or the gate measures a band the film does not draw.
SWISS_ZONE = {"top": 600, "height": 294}


def _swiss_row(index: int) -> dict:
    # The statement rows are spread over the band rather than dropped onto the bottom six rows of the
    # 12-row grid. On the grid they started at 970 and their ink ran 1002-1785 inside a band of
    # 930-1848, so the block filled 81.9% of the band it defines (rep168). The band is the region the
    # rows occupy, so the rows divide it: three equal rows from the headline zone's bottom to the
    # frame's bottom margin.
    band_top = SWISS_ZONE["top"] + SWISS_ZONE["height"]
    band_bottom = FRAME_H - SWISS_ROWS["margin"]
    row_h = (band_bottom - band_top) / 3
    return {"left": SWISS_ROWS["margin"], "top": round(band_top + index * row_h, 2),
            "width": FRAME_W - 2 * SWISS_ROWS["margin"], "height": round(row_h, 2)}


CAPTION_REGIONS = {
    "swiss-motion": [_swiss_row(i) for i in range(3)],
    "whiteboard": [{"left": 84, "top": 1544, "width": 912, "height": FRAME_H - SAFE - 1544}],
    "iso-infographic": [{"left": 84, "top": 1440, "width": 912, "height": FRAME_H - SAFE - 1440}],
    "dark-keynote": [{"left": 96, "top": 1440, "width": 888, "height": FRAME_H - SAFE - 1440}],
    "blueprint": [{"left": 124, "top": 1440, "width": 836, "height": FRAME_H - SAFE - 1440}],
    "pictogram-motion": [{"left": 96, "top": 1320, "width": 888, "height": FRAME_H - SAFE - 1320}],
}

# The caption schedule's own numbers, mirrored from apps/renderer/src/languages/captionSchedule.ts.
# The reveal plan below is computed here, in the props, so the drawing and the check that judges the
# drawing read one schedule instead of two; scripts/check_visual_language_motion.py compares this
# mirror against the TypeScript schedule frame for frame and refuses if they differ, which is what
# keeps a mirror from becoming a second truth.
from clipforge.hero import reading_rate

FPS = 30
TAIL_FRAMES = 30
REVEAL_FRAMES = {
    "swiss-motion": 18,
    "whiteboard": None,  # beatFrames, resolved below
    "iso-infographic": 20,
    "dark-keynote": 18,
    "blueprint": 22,
    "pictogram-motion": None,  # beatFrames, resolved below
}
ENTRANCE_FRAMES = {
    "swiss-motion": lambda nodes, beat_frames: max(1, nodes) * beat_frames,
    "whiteboard": lambda nodes, beat_frames: 10 + nodes * beat_frames,
    "iso-infographic": lambda nodes, beat_frames: 30 + nodes * 8,
    "dark-keynote": lambda nodes, beat_frames: max(1, nodes) * beat_frames,
    "blueprint": lambda nodes, beat_frames: 40,
    "pictogram-motion": lambda nodes, beat_frames: 3 * beat_frames,
}

# Frames of declared settle at the end of every statement window: the sentence is still on screen and
# the sheet has stopped moving. Eight frames is a quarter second, long enough to read as a stop rather
# than a stutter, short enough that it cannot become the film's resting state.
SETTLE_FRAMES = 8

def reading_frames(text: str, fps: int = FPS) -> int:
    """The frames a caption needs on screen, by the house rule captionSchedule.ts now reads.

    This mirrored Lemo's per-character allowance while the renderer charged the same thing; it now
    calls the one rule in clipforge.hero.reading_rate, so the props cannot disagree with the schedule
    about how long a statement takes to read.
    """
    return reading_rate.reading_frames(text, fps)


def caption_schedule(language: str, statements: list[str], nodes: int, beat_frames: int) -> dict:
    entrance = ENTRANCE_FRAMES[language](nodes, beat_frames)
    reveal = REVEAL_FRAMES[language] if REVEAL_FRAMES[language] is not None else beat_frames
    cursor = entrance
    segments = []
    for index, text in enumerate(statements):
        # One function computes the window, here and on the board. This line used to add the charge to
        # the reveal itself and then ask a check whether `frames - reveal` was at least the charge - the
        # same statement written twice, which no film could fail.
        frames = reading_rate.window_for(text, reveal)
        complaint = reading_rate.charge_after_legibility(text, frames, reveal, f"statement {index}")
        if complaint:
            raise SystemExit(complaint)
        segments.append({"index": index, "from": cursor, "frames": frames, "text": text})
        cursor += frames
    # The closing hold is the last statement's, not a tail of its own: the film's final frame carries
    # the sentence that ends it, credit included.
    if segments:
        segments[-1]["frames"] += TAIL_FRAMES
    return {"segments": segments, "entrance": entrance, "tail": 0, "duration": cursor + TAIL_FRAMES,
            "reveal": reveal}


def reveal_plan(scene: dict, schedule: dict) -> dict:
    """Where every part of the sheet arrives, from the beats the scene declares.

    A film whose drawing has no schedule finishes in its opening seconds and then holds a finished
    sheet for the rest of its length: the first GPS blueprint did exactly that, and 81 percent of its
    frame pairs were identical. The schedule is the fix, and it is computed here rather than in the
    component so the props are the whole truth about what the film was told to draw - the same reason
    the motion check reads props instead of asking the renderer what it did.

    Each statement window is filled: the plates of that beat draw, then the relations it turns on, and
    the last of them lands on the frame before the declared settle. No window has a stretch where the
    sheet is still, because a still stretch inside a window is exactly the defect this replaces.
    """
    plates: dict[str, dict] = {}
    edges: dict[str, list[int]] = {}
    windows: list[dict] = []
    edge_index = {(edge["from"], edge["to"]): index for index, edge in enumerate(scene.get("edges", []))}
    for beat in scene.get("reveal_beats", []):
        segment = schedule["segments"][beat["statement"]]
        start = segment["from"]
        end = max(start + 24, start + segment["frames"] - SETTLE_FRAMES)
        span = end - start
        ids = list(beat.get("nodes") or [])
        relations = [tuple(pair) for pair in (beat.get("edges") or [])]
        slot = (span * 0.55) / max(1, len(ids))
        for order, node_id in enumerate(ids):
            s = start + order * slot
            plates[node_id] = {
                "plate": [round(s, 3), round(slot * 0.55, 3)],
                "glyph": [round(s + slot * 0.30, 3), round(slot * 0.50, 3)],
                "label": [round(s + slot * 0.45, 3), round(slot * 0.55, 3)],
                "value": [round(s + slot * 0.65, 3), round(slot * 0.35, 3)],
                "leader": [round(s + slot * 0.80, 3), round(slot * 0.20, 3)],
            }
        if relations:
            step = (span * 0.45) / len(relations)
            for order, pair in enumerate(relations):
                index = edge_index.get(pair)
                if index is None:
                    raise SystemExit(f"reveal beat names edge {pair[0]} -> {pair[1]}, which the scene does not have")
                edges[str(index)] = [round(start + span * 0.55 + order * step, 3), round(step, 3)]
        elif ids:
            # A beat with no relation still has to fill its window: the last plate's label keeps
            # writing until the settle, which reads as a hand finishing a callout.
            last = plates[ids[-1]]["label"]
            plates[ids[-1]]["label"] = [last[0], round(end - last[0], 3)]
        windows.append({"statement": beat["statement"], "from": start, "frames": segment["frames"],
                        "draw_end": end})
    entrance = schedule["entrance"]
    title_block = [round(entrance * 0.48), round(entrance * 0.52)]
    # A window draws through the frame its last element lands on, so the settle starts one frame
    # later: a hold that begins on the landing frame is a hold whose first frame still moves.
    holds = []
    holds += [[window["draw_end"] + 1, window["from"] + window["frames"]] for window in windows]
    tail = [schedule["duration"] - schedule["tail"], schedule["tail"]]
    holds.append([tail[0], tail[0] + tail[1]])
    return {
        "declared": True,
        "entrance": {
            "sheet": [0, round(entrance * 0.31)],
            "grid": [round(entrance * 0.15), round(entrance * 0.40)],
            "title_block": title_block,
        },
        "plates": plates,
        "edges": edges,
        "windows": windows,
        # The frames the film declares still: the settle at the end of each statement window, the beat
        # between the sheet being ruled and the first statement, and the closing tail. Every other
        # frame has to carry movement, and the check reads these rather than deriving them so a plan
        # that quietly stops drawing cannot declare its own stillness.
        "holds": holds,
        "tail": tail,
        "settle_frames": SETTLE_FRAMES,
    }



def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("language")
    parser.add_argument("--beat-frames", type=int, default=19)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--caption-schedule", choices=["reading"], default=None,
                        help="derive the film duration and caption reveals from the text")
    parser.add_argument("--scene-json", type=Path, default=DATA,
                        help="generated scene artifact to build from (default: the GPS demo scene)")
    args = parser.parse_args()
    root = find_repo_root()
    artifact = json.loads((root / args.scene_json).read_text(encoding="utf-8"))
    props = {
        "language": args.language,
        "captionRegions": [
            {"id": f"statement-{index}" if len(CAPTION_REGIONS.get(args.language, [])) > 1 else "statement", **region}
            for index, region in enumerate(CAPTION_REGIONS.get(args.language, []))
        ],
        "beatFrames": args.beat_frames,
        **({"captionSchedule": args.caption_schedule} if args.caption_schedule else {}),
        "showGrid": True,
        "scene": artifact["scene"],
        # The digest of the scene these props were built from, so a render can refuse stale props.
        "scene_sha256": artifact["scene_sha256"],
    }
    if args.caption_schedule == "reading" and artifact["scene"].get("reveal_beats"):
        schedule = caption_schedule(args.language, artifact["scene"]["statements"], len(artifact["scene"]["nodes"]),
                                    args.beat_frames)
        props["revealPlan"] = reveal_plan(artifact["scene"], schedule)
        props["captionWindows"] = [{"statement": segment["index"], "from": segment["from"],
                                    "frames": segment["frames"]} for segment in schedule["segments"]]
        props["durationInFrames"] = schedule["duration"]
    args.out.write_text(json.dumps(props, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    beats = len(artifact["scene"]["nodes"]) + len(artifact["scene"]["statements"])
    if args.caption_schedule == "reading":
        # The film's length is the schedule's, not this script's: the composition computes it from
        # the statements at render time (Root.tsx), so printing a frame count here would be a guess.
        print(f"wrote {args.out}: language {args.language}, {beats} beats, {args.beat_frames} frames per beat, "
              f"duration from the reading schedule (captionSchedule.ts)")
    else:
        print(f"wrote {args.out}: language {args.language}, {beats} beats, {args.beat_frames} frames per beat, "
              f"{max(150, args.beat_frames * beats + 30)} frames")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
