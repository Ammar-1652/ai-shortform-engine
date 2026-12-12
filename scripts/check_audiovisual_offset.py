"""Measure, per beat, how far the picture is from the sound, and refuse a film outside the tolerance.

The metric is fixed in docs/operations/round41-hero-proof-definition.md section 3, before any film
existed, and this script implements it rather than redefining it:

- audio onset for a beat: the first word of that beat in the fixture's declared alignment, whose timing
  was re-derived from the encoded audio by onset detection (worst deviation 1451 us, tolerance 2000 us).
- visual onset for a beat: the first frame of the delivered film at which that beat's own row band gains
  ink beyond what it had settled at in the previous beat. The band is read off the film, not declared:
  the rows whose ink rises inside the beat are the rows that beat draws in.
- offset: (visual onset frame / fps) - (audio onset / 1e6), in milliseconds, positive when the picture
  arrives after the sound. The tolerance is 66.7 ms, two frames at 30 fps, in both directions.

Two readings, because the whole-frame difference and the beat's own band disagree when a beat's movement
starts at the end of the previous beat's window. Both are reported; the band reading is the one the
verdict uses, and the whole-frame reading is kept so the disagreement stays visible instead of being
replaced.

usage:
  .venv/bin/python scripts/check_audiovisual_offset.py --film film-A.mp4 --alignment ALIGN.json \
      --props PROPS.json [--report OUT.json] [--tolerance-ms 66.7]

Exit 0 when every beat is inside the tolerance, 1 when one is outside, 3 when the film is not on the box.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

import numpy as np

WIDTH = 270
HEIGHT = 480
BAND_GAIN = 0.05      # a row belongs to a beat when its ink rises by this much inside the beat
ONSET_GAIN = 0.02     # a frame is the beat's first when the band's ink rises by this much over settled
SETTLE_WINDOW = 3     # frames averaged to call a beat's ink settled


def decode(film: Path) -> np.ndarray:
    """Every frame as float32 grey at WIDTHxHEIGHT, through ffmpeg rather than a still-by-still read."""
    completed = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(film), "-vf", f"scale={WIDTH}:{HEIGHT}", "-pix_fmt", "gray",
         "-f", "rawvideo", "-"],
        capture_output=True,
    )
    if completed.returncode != 0:
        raise SystemExit(f"ffmpeg refused {film}: {completed.stderr[-400:]}")
    frame_bytes = WIDTH * HEIGHT
    count = len(completed.stdout) // frame_bytes
    if not count:
        raise SystemExit(f"{film} decoded to no frames")
    frames = np.frombuffer(completed.stdout[: count * frame_bytes], dtype=np.uint8)
    return frames.reshape(count, HEIGHT, WIDTH).astype(np.float32) / 255.0


def row_ink(frames: np.ndarray) -> np.ndarray:
    """Per frame, the share of dark pixels in each row."""
    dark = frames < 0.55
    return dark.mean(axis=2)


def beat_onsets(alignment: dict) -> dict[str, int]:
    """The first word's onset in each beat, in microseconds, from the declared alignment."""
    onsets: dict[str, int] = {}
    for word in alignment.get("words", []):
        beat = word.get("beat_id")
        start = int(word.get("output_start_us", 0))
        if beat and (beat not in onsets or start < onsets[beat]):
            onsets[beat] = start
    return onsets


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--film", type=Path, required=True)
    parser.add_argument("--alignment", type=Path, required=True)
    parser.add_argument("--props", type=Path, required=True)
    parser.add_argument("--report", type=Path, default=None)
    parser.add_argument("--tolerance-ms", type=float, default=66.7)
    parser.add_argument("--planted", action="store_true",
                        help="this cut was built with one beat moved; report the numbers, do not pass or fail the film")
    args = parser.parse_args()

    if not args.film.is_file():
        print(f"not run, the film {args.film} is not on this box")
        return 3
    props = json.loads(args.props.read_text(encoding="utf-8"))
    alignment = json.loads(args.alignment.read_text(encoding="utf-8"))
    fps = int(props.get("fps") or 30)
    frames = decode(args.film)
    ink = row_ink(frames)
    audio = beat_onsets(alignment)

    beats = props.get("beats", [])
    rows: list[dict] = []
    previous_settled = np.zeros(ink.shape[1], dtype=np.float32)
    previous_end = 0
    for index, beat in enumerate(beats):
        beat_id = beat["beat_id"]
        start_frame = int(round(beat["start_us"] / 1_000_000 * fps))
        end_frame = min(len(frames), int(round(beat["end_us"] / 1_000_000 * fps)))
        start_frame = max(0, min(start_frame, len(frames) - 1))
        end_frame = max(start_frame + 1, end_frame)
        middle = ink[start_frame + (end_frame - start_frame) // 3 : start_frame + 2 * (end_frame - start_frame) // 3]
        if middle.size == 0:
            middle = ink[start_frame:end_frame]
        band = np.where(middle.mean(axis=0) - previous_settled > BAND_GAIN)[0]
        onset_frame = None
        if band.size:
            series = ink[:, band].mean(axis=1)
            settled = series[max(0, start_frame - SETTLE_WINDOW) : start_frame].mean() if start_frame else series[0]
            for frame in range(start_frame, len(frames)):
                if series[frame] - settled > ONSET_GAIN:
                    onset_frame = frame
                    break
        if onset_frame is None and start_frame == 0:
            # The first beat is on the frame from the film's first frame; there is no earlier state for its
            # band to gain ink over, so its visual onset is the film's own start.
            onset_frame = 0
        audio_us = audio.get(beat_id)
        offset_ms = None
        if onset_frame is not None and audio_us is not None:
            offset_ms = round(onset_frame / fps * 1000.0 - audio_us / 1000.0, 1)
        whole_frame_onset = None
        if index and previous_end < len(frames):
            differences = np.abs(np.diff(frames[previous_end - 1 : end_frame].mean(axis=(1, 2))))
            crossings = np.where(differences > 0.05)[0]
            if crossings.size:
                whole_frame_onset = previous_end + int(crossings[0])
        rows.append({
            "beat_id": beat_id,
            "audio_onset_us": audio_us,
            "window_frames": [start_frame, end_frame],
            "band_rows": [int(band.min()), int(band.max())] if band.size else None,
            "visual_onset_frame": onset_frame,
            "offset_ms": offset_ms,
            "whole_frame_onset": whole_frame_onset,
            "inside_tolerance": None if offset_ms is None else abs(offset_ms) <= args.tolerance_ms,
        })
        if end_frame - SETTLE_WINDOW >= 0:
            previous_settled = ink[end_frame - SETTLE_WINDOW : end_frame].mean(axis=0)
        previous_end = end_frame

    outside = [row["beat_id"] for row in rows if row["inside_tolerance"] is False]
    unmeasured = [row["beat_id"] for row in rows if row["inside_tolerance"] is None]
    verdict = "pass" if not outside and not unmeasured else "refused"
    report = {
        "film": str(args.film),
        "frames": int(len(frames)),
        "fps": fps,
        "tolerance_ms": args.tolerance_ms,
        "metric": "per beat: audio onset from the declared alignment, visual onset from that beat's own row band in the delivered film",
        "beats": rows,
        "outside_tolerance": outside,
        "unmeasured": unmeasured,
        "verdict": verdict,
        "planted_cut": bool(args.planted),
    }
    if args.report:
        args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))
    if args.planted:
        return 0
    return 0 if verdict == "pass" else 1


if __name__ == "__main__":
    raise SystemExit(main())
