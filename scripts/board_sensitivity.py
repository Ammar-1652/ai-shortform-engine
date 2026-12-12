"""Measure the decision map's four numbers between two renders of the same film, one field changed.

    .venv/bin/python scripts/board_sensitivity.py \
        --frames-a /tmp/sens/original --frames-b /tmp/sens/changed \
        --width 270 --height 480 --lane 0,120,270,240 --window-start 178 \
        --out /tmp/sensitivity.json

Both directories hold the renderer's own stills (`element-%03d.png`). The script streams each directory
through ffmpeg as raw RGBA and compares frame by frame, so the numbers are pixels and not a report's
opinion. With either directory missing it writes `verdict: not_measured` and the reason, and never a
number: an unmeasured sensitivity is not a passed one.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from clipforge.hero.board_film import SensitivityError, four_numbers, require_measured  # noqa: E402


def stream_frames(directory: Path, pattern: str, stride: int, limit: int | None) -> list[bytes]:
    frames: list[bytes] = []
    process = subprocess.Popen(
        [
            "ffmpeg",
            "-v",
            "error",
            "-framerate",
            "30",
            "-i",
            str(directory / pattern),
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgba",
            "-",
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    assert process.stdout is not None
    try:
        while True:
            block = process.stdout.read(stride)
            if len(block) < stride:
                break
            frames.append(block)
            if limit is not None and len(frames) >= limit:
                break
    finally:
        process.stdout.close()
        process.wait()
    return frames


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--frames-a", type=Path, required=True)
    parser.add_argument("--frames-b", type=Path, required=True)
    parser.add_argument("--pattern", default="element-%03d.png")
    parser.add_argument("--width", type=int, required=True)
    parser.add_argument("--height", type=int, required=True)
    parser.add_argument("--lane", required=True, help="x0,y0,x1,y1 in the rendered frame's pixels")
    parser.add_argument("--window-start", type=int, required=True)
    parser.add_argument("--max-frames", type=int, default=None)
    parser.add_argument("--expect-page-level", action="store_true")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()

    for name, directory in (("frames-a", args.frames_a), ("frames-b", args.frames_b)):
        if not directory.is_dir() or not any(directory.glob(args.pattern.replace("%03d", "*"))):
            payload = {
                "verdict": "not_measured",
                "reason": f"{name} ({directory}) holds no frames matching {args.pattern}; the four numbers need two renders",
            }
            args.out.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
            print(json.dumps(payload, indent=2))
            return 3

    stride = args.width * args.height * 4
    lane = tuple(int(part) for part in args.lane.split(","))
    if len(lane) != 4:
        raise SystemExit("--lane needs four integers: x0,y0,x1,y1")
    frames_a = stream_frames(args.frames_a, args.pattern, stride, args.max_frames)
    frames_b = stream_frames(args.frames_b, args.pattern, stride, args.max_frames)
    try:
        report = four_numbers(
            frames_a,
            frames_b,
            width=args.width,
            height=args.height,
            lane=lane,  # type: ignore[arg-type]
            window_start=args.window_start,
        )
    except SensitivityError as exc:
        payload = {"verdict": "not_measured", "reason": str(exc)}
        args.out.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(payload, indent=2))
        return 3
    report["verdict"] = "measured"
    try:
        require_measured(report, expect_page_level=args.expect_page_level)
        report["judgement"] = "real"
    except SensitivityError as exc:
        report["judgement"] = f"failed: {exc}"
    args.out.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))
    return 0 if report["judgement"] == "real" else 1


if __name__ == "__main__":
    raise SystemExit(main())
