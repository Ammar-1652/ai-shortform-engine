"""Check a rendered fixture film against what its direction says, presence as well as absence.

Absence checks catch the wrong thing appearing. They do not catch the right thing failing to appear,
or the frame reverting to an earlier beat, which are the two defects that got through a check made
only of absence. So every beat is also asked, out of the delivered file, whether the thing the
direction says it draws is actually on the frame, and whether a declared quiet holds the beat it
belongs to rather than falling back to the first one.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image

FPS = 30
MARGIN = 72
PAPER_RIGHT = 1008
ROWS = {"row0": (894, 1188), "row1": (1188, 1482), "row2": (1482, 1776)}
DRAWING_FIELD = (894, 1776)
SOLO_ZONE = (700, 1250)
INK = 120


def run(cmd: list[str]) -> str:
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(f"{' '.join(cmd)} failed: {result.stderr[-400:]}")
    return result.stdout


def frame_at(film: Path, index: int, out: Path) -> Image.Image:
    run(["ffmpeg", "-v", "error", "-y", "-i", str(film), "-vf", f"select='eq(n\\,{index})'",
         "-vsync", "0", "-frames:v", "1", str(out)])
    return Image.open(out).convert("RGB")


def ink(px, x0, x1, y0, y1, threshold=INK) -> int:
    """Count ink pixels, every pixel and not every other one: a stride of two halves every figure and
    made a correct frame fail a threshold that had been written for a stride of one."""
    total = 0
    for y in range(y0, y1):
        for x in range(x0, x1):
            r, g, b = px[x, y]
            if r < threshold and g < threshold and b < threshold:
                total += 1
    return total


def volume(film: Path, start_s: float, length_s: float) -> tuple[float, float]:
    out = run(["ffmpeg", "-hide_banner", "-nostats", "-ss", f"{start_s:.3f}", "-t", f"{length_s:.3f}",
               "-i", str(film), "-af", "volumedetect", "-f", "null", "-"])
    # volumedetect writes to stderr; the helper returns stdout, so re-run capturing both.
    result = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-ss", f"{start_s:.3f}", "-t", f"{length_s:.3f}",
         "-i", str(film), "-af", "volumedetect", "-f", "null", "-"],
        capture_output=True, text=True)
    text = result.stdout + result.stderr
    mean = max_db = None
    for line in text.splitlines():
        if "mean_volume:" in line:
            mean = float(line.split("mean_volume:")[1].split("dB")[0])
        if "max_volume:" in line:
            max_db = float(line.split("max_volume:")[1].split("dB")[0])
    if mean is None or max_db is None:
        raise RuntimeError("volumedetect produced no levels")
    return mean, max_db


def probe(film: Path) -> dict:
    out = run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_frames",
               "-show_entries", "stream=nb_read_frames,width,height,r_frame_rate",
               "-show_entries", "format=duration", "-of", "json", str(film)])
    return json.loads(out)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--film", required=True)
    parser.add_argument("--props", required=True)
    parser.add_argument("--work", default="/tmp/probe/film/verify")
    args = parser.parse_args()

    film = Path(args.film)
    props = json.loads(Path(args.props).read_text())
    work = Path(args.work)
    work.mkdir(parents=True, exist_ok=True)
    beats = props["beats"]
    failures: list[str] = []
    report: dict = {"film": film.name, "checks": {}}

    def record(name: str, ok: bool, detail) -> None:
        report["checks"][name] = {"ok": ok, "detail": detail}
        if not ok:
            failures.append(f"{name}: {detail}")

    facts = probe(film)
    stream = facts["streams"][0]
    frames = int(stream["nb_read_frames"])
    duration_us = int(round(float(facts["format"]["duration"]) * 1_000_000))
    record("duration", frames == props["duration_frames"] and duration_us == props["duration_us"],
           {"frames": frames, "duration_us": duration_us, "expected_frames": props["duration_frames"],
            "expected_us": props["duration_us"]})

    # 1. the mark, on frames pulled out of the delivered file
    samples = sorted({0, frames // 10, frames // 4, frames // 2, (3 * frames) // 4, (9 * frames) // 10, frames - 1})
    slate_rows = []
    for index in samples:
        image = frame_at(film, index, work / f"slate-{index}.png")
        px = image.load()
        w, h = image.size
        border = {"top": ink(px, 0, w, 0, 2), "bottom": ink(px, 0, w, h - 2, h),
                  "left": ink(px, 0, 2, 0, h), "right": ink(px, w - 2, w, 0, h)}
        red = sum(1 for y in range(1840, 1920) for x in range(0, 240)
                  if px[x, y][0] > 120 and px[x, y][1] < 90 and px[x, y][2] < 90)
        label = ink(px, 60, 560, 1850, 1900)
        ok = (all(value >= 2 * (w if side in ("top", "bottom") else h) - 8 for side, value in border.items())
              and red > 80 and label > 800)
        slate_rows.append({"frame": index, "border": border, "red": red, "label": label, "ok": ok})
    record("slate_on_every_sampled_frame", all(row["ok"] for row in slate_rows), slate_rows)

    # 2. the quiet, in the film's own audio
    quiets = props.get("quiet_intervals", [])
    quiet_rows = []
    for quiet in quiets:
        start_s = quiet["start_us"] / 1_000_000
        length_s = (quiet["end_us"] - quiet["start_us"]) / 1_000_000
        mean, peak = volume(film, start_s, length_s)
        speech_mean, speech_peak = volume(film, max(0.0, start_s - 2.0), 1.0)
        quiet_rows.append({"quiet": quiet["quiet_id"], "mean_dB": mean, "max_dB": peak,
                           "reference_mean_dB": speech_mean, "reference_max_dB": speech_peak,
                           "drop_dB": speech_mean - mean})
    record("quiet_is_silent_in_the_film", all(row["max_dB"] < -50 and row["drop_dB"] > 40 for row in quiet_rows),
           quiet_rows)

    # 3. absence: no row carries text before its beat starts (whole film, quarter scale)
    gray_path = work / "film.gray"
    run(["ffmpeg", "-v", "error", "-y", "-i", str(film), "-vf", "scale=270:480", "-pix_fmt", "gray",
         "-f", "rawvideo", str(gray_path)])
    gray = np.fromfile(gray_path, dtype=np.uint8).reshape(-1, 480, 270)
    scaled = {name: (y0 // 4, y1 // 4) for name, (y0, y1) in ROWS.items()}
    row_beats = [beat for beat in beats if beat["frame_mode"] == "stacked"
                 and (beat["display_text"] or beat.get("display_values"))]
    # Which beat's frame is on screen at each frame, the way the composition decides it: the last beat
    # that has started. A drawing beat holds the field until the next beat begins, so those frames are
    # not asked a question about row text; the drawing's own presence is checked below.
    active = np.full(gray.shape[0], -1, dtype=int)
    for position, beat in enumerate(beats):
        active[beat["start_frame"]:] = position
    graphic_frames = np.zeros(gray.shape[0], dtype=bool)
    for position, beat in enumerate(beats):
        if beat["frame_mode"] == "graphic":
            graphic_frames |= active == position
    early = []
    for name, beat in zip(scaled, row_beats):
        y0, y1 = scaled[name]
        band = (gray[:, y0 + 3:y1 - 2, 10:260] < 215).sum(axis=(1, 2))
        offenders = np.where((band > 0) & (np.arange(gray.shape[0]) < beat["start_frame"]) & ~graphic_frames)[0]
        early.extend(int(x) for x in offenders[:5])
    record("no_text_before_its_beat", not early, {"frames_with_early_ink": early[:10], "count": len(early)})

    # 4. presence: every beat, mid-interval, out of the delivered file
    presence = []
    for beat in beats:
        mid = (beat["start_frame"] + beat["end_frame_exclusive"]) // 2
        image = frame_at(film, mid, work / f"beat-{beat['beat_id']}.png")
        px = image.load()
        row_index = next((i for i, other in enumerate(row_beats) if other["beat_id"] == beat["beat_id"]), None)
        if beat["frame_mode"] == "solo":
            solo_ink = ink(px, 80, 1000, SOLO_ZONE[0], SOLO_ZONE[1])
            # The numeral's own ink reaches down into the first row band, so "no rows" is asked of the
            # bands below it: a solo frame has rules nowhere on the page.
            lower_rows = sum(ink(px, MARGIN, PAPER_RIGHT, y0 + 4, y1 - 4) for y0, y1 in list(ROWS.values())[1:])
            ok = solo_ink > 50000 and lower_rows == 0
            detail = {"frame": mid, "solo_ink": solo_ink, "lower_rows_ink": lower_rows}
        elif beat["frame_mode"] == "graphic":
            field_ink = ink(px, MARGIN, PAPER_RIGHT, DRAWING_FIELD[0], DRAWING_FIELD[1])
            ok = field_ink > 2000
            detail = {"frame": mid, "drawing_field_ink": field_ink}
        else:
            y0, y1 = list(ROWS.values())[row_index]
            own = ink(px, MARGIN, PAPER_RIGHT, y0 + 4, y1 - 4)
            solo_ink = ink(px, 80, 1000, SOLO_ZONE[0], SOLO_ZONE[1])
            ok = own > 400 and solo_ink < 20000
            detail = {"frame": mid, "row_ink": own, "solo_ink": solo_ink}
        detail["beat"] = beat["beat_id"]
        detail["frame_mode"] = beat["frame_mode"]
        detail["ok"] = ok
        presence.append(detail)
    record("every_beat_draws_what_it_declares", all(item["ok"] for item in presence), presence)

    # 5. a quiet holds the frame of the beat it belongs to, byte for byte
    held = []
    for quiet in quiets:
        beat = next(item for item in beats if item["beat_id"] == quiet["beat_id"])
        beat_mid = (beat["start_frame"] + beat["end_frame_exclusive"]) // 2
        quiet_mid = (quiet["start_frame"] + quiet["end_frame"]) // 2
        a = frame_at(film, beat_mid, work / f"hold-a-{quiet['quiet_id']}.png")
        b = frame_at(film, quiet_mid, work / f"hold-b-{quiet['quiet_id']}.png")
        # Not byte equality: these are two frames of an h264 stream, and the encoder is free to
        # quantise the same picture differently. What must hold is that the quiet frame still carries
        # the beat's content, so the structural difference is what is measured, and the numeral the
        # beat draws has to be present in the quiet frame on its own account.
        delta = np.abs(np.asarray(a.convert("L"), dtype=np.int16) - np.asarray(b.convert("L"), dtype=np.int16))
        structural = int((delta > 8).sum())
        px = b.load()
        solo_ink = ink(px, 80, 1000, SOLO_ZONE[0], SOLO_ZONE[1])
        lower_rows = sum(ink(px, MARGIN, PAPER_RIGHT, y0 + 4, y1 - 4) for y0, y1 in list(ROWS.values())[1:])
        holds = structural < 200 and (beat["frame_mode"] != "solo" or (solo_ink > 50000 and lower_rows == 0))
        held.append({"quiet": quiet["quiet_id"], "beat": beat["beat_id"], "beat_frame": beat_mid,
                     "quiet_frame": quiet_mid, "structural_diff_px": structural,
                     "quiet_frame_solo_ink": solo_ink, "quiet_frame_lower_rows_ink": lower_rows, "holds": holds})
    record("quiet_holds_its_beat", all(item["holds"] for item in held), held)

    # 6. the drawing survives the size it is watched at. A frame that only works at 1080 is not
    # finished: at 390 px wide the first version of B1 was two small boxes and a thread that vanished.
    phone_scale = 390 / 1080
    phone_rows = []
    for beat in beats:
        if beat["frame_mode"] != "graphic":
            continue
        mid = (beat["start_frame"] + beat["end_frame_exclusive"]) // 2
        full = frame_at(film, mid, work / f"phone-{beat['beat_id']}.png")
        phone = full.resize((390, round(390 * full.size[1] / full.size[0])), Image.LANCZOS)
        px = phone.load()
        y0 = int(DRAWING_FIELD[0] * phone_scale)
        y1 = int(DRAWING_FIELD[1] * phone_scale)
        x0 = int(MARGIN * phone_scale)
        x1 = int(PAPER_RIGHT * phone_scale)
        xs: list[int] = []
        ys: list[int] = []
        count = 0
        for y in range(y0, y1):
            for x in range(x0, x1):
                r, g, b = px[x, y]
                if r < 150 and g < 150 and b < 150:
                    count += 1
                    xs.append(x)
                    ys.append(y)
        width = (max(xs) - min(xs)) if xs else 0
        height = (max(ys) - min(ys)) if ys else 0
        paper_scaled = (PAPER_RIGHT - MARGIN) * phone_scale
        field_scaled = (DRAWING_FIELD[1] - DRAWING_FIELD[0]) * phone_scale
        ok = count >= 800 and width >= 0.6 * paper_scaled and height >= 0.25 * field_scaled
        phone_rows.append({"beat": beat["beat_id"], "frame": mid, "ink_at_390": count,
                           "bbox_w": width, "bbox_h": height,
                           "paper_w_at_390": round(paper_scaled), "field_h_at_390": round(field_scaled),
                           "ok": ok})
        phone.save(work / f"phone-{beat['beat_id']}-390.png")
    record("drawing_survives_phone_scale", bool(phone_rows) and all(row["ok"] for row in phone_rows), phone_rows)

    print(json.dumps(report, indent=2, ensure_ascii=False))
    Path(work / "report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")
    if failures:
        print("\nFAILED:", file=sys.stderr)
        for failure in failures:
            print(f"  {failure}", file=sys.stderr)
        return 1
    print(f"\nall checks passed for {film.name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
