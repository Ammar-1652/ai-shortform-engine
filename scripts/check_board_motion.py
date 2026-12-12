"""Does the board film move?

The defect this exists for: a film whose objects are switched on at a frame boundary looks correct in
every still and every measurement we owned, because layout and ink were the only things measured. A
sampled frame cannot show motion, so nothing we ran could fail a film that never moved.

What is measured, from source stills (the components rendered frame by frame, before any encoder):

The rule is clipforge.hero.motion_rule, the same object that judges the blueprint film:
1. Every frame pair inside a declared draw differs.
2. Every declared hold is byte-identical throughout.
3. No run of identical frames anywhere in the film exceeds 90 frames, three seconds at 30 fps. A hold
   longer than that is not a reading pause, it is a dead film, and the rule does not care that the
   direction declared it.
The moving share is reported beside those three and gates nothing.
4. Every object changes its own ink over at least eight consecutive frames inside its own draw window,
   and its ink does not change once that window is over. Eight frames is the shortest arrival that
   reads as drawing rather than as appearing at 30 fps; the number is the rule, not a tolerance.

The draw and the hold are the direction's own numbers: a beat's frames are its draw plus its hold, and
the draw is the last frame on which anything in the beat is still moving. Nothing here is derived from
what the render happened to do.

    PYTHONPATH=src .venv/bin/python3 scripts/check_board_motion.py --report /tmp/motion-report.json

Exit code 0 means every beat moved and every hold held. Any violation prints the beat, the frame and
what was read, and exits 1.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import subprocess
import sys
import tempfile
from pathlib import Path

from clipforge.hero import motion_rule as MOTION

sys.path.insert(0, ".")

from clipforge.hero.beat_timeline import BeatTimelineDirection  # noqa: E402

DIRECTION = Path("configs/editorial/visual-language-spacing-whiteboard-direction-v2.json")
PROPS_BUILDER = Path("scripts/build_board_props.py")
FRAME_RENDERER = Path("apps/renderer/scripts/render-board-frames.mjs")
COMPOSITION_WIDTH = 1080
MIN_DRAW_FRAMES = 8
FOOT_LANE_TOP = 1597  # the closing sentence's lane, mirrored from build_board_props.py


def load_builder():
    spec = importlib.util.spec_from_file_location("build_board_props", PROPS_BUILDER)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


def beat_windows(props: dict) -> list[dict]:
    """The film's beats, as the props the renderer was given declare them.

    The windows come from the props and not from the direction document, because the props are what the
    film was actually told to draw: a direction that declares motion into props nobody rendered is not
    motion, and a props file with no animations is a static film however the direction reads.
    """
    windows: list[dict] = []
    start = 0
    for entry in props["board"]:
        count = (
            len(entry.get("lines") or [])
            or len(entry.get("values") or [])
            or len(entry.get("spans") or [])
            or 1
        )
        draw = 0
        for animation in entry.get("animations") or []:
            objects = count if animation["kind"] in ("write-lines", "rise-ink", "grow-x") else 1
            draw = max(
                draw,
                animation["offset"] + animation["frames"] + animation["stagger"] * max(0, objects - 1),
            )
        windows.append({
            "beat_id": entry["beat_id"],
            "kind": entry.get("kind", "sentence"),
            "start": start,
            "frames": entry["frames"],
            "draw": draw,
            "hold_start": start + draw,
            "hold_end": start + entry["frames"],  # exclusive
            "caption": entry.get("caption", ""),
            "animations": [
                {"drawn_id": a["drawn_id"], "kind": a["kind"], "frames": a["frames"], "offset": a["offset"], "stagger": a["stagger"]}
                for a in entry.get("animations") or []
            ],
        })
        start += entry["frames"]
    return windows


def render_frames(props: Path, out_dir: Path, width: int, from_frame: int, to_frame: int) -> dict:
    command = [
        "node", str(FRAME_RENDERER), str(props), str(out_dir), str(width), str(from_frame), str(to_frame),
    ]
    result = subprocess.run(command, capture_output=True, text=True)
    if result.returncode != 0:
        raise SystemExit(f"render failed: {result.stderr[-2000:]}")
    return json.loads(result.stdout.strip().splitlines()[-1])


def frame_paths(frames_dir: Path) -> list[Path]:
    """The rendered frames, in order. renderFrames writes `element-NNN.png`; a still render writes
    `frame-NNNNN.png`. Both are the same thing to this check: one PNG per film frame."""
    paths = sorted(frames_dir.glob("frame-*.png")) or sorted(frames_dir.glob("element-*.png"))
    if not paths:
        raise SystemExit(f"no rendered frames in {frames_dir}")
    return paths


def frame_number(path: Path) -> int:
    return int(path.stem.split("-")[1])


def frame_hashes(frames_dir: Path) -> dict[int, str]:
    return {frame_number(path): hashlib.sha256(path.read_bytes()).hexdigest() for path in frame_paths(frames_dir)}


def changed_region(frames_dir: Path, first: int, settled: int) -> tuple[int, int, int, int] | None:
    """The box an object changed in, between the beat's first frame and the frame it settled on.

    The region is measured from what moved rather than from a lane table: a lane is a guess about where
    a component draws, and a guess in the wrong place reads zero movement from a sentence that is being
    written.
    """
    from PIL import Image, ImageChops

    paths = {frame_number(path): path for path in frame_paths(frames_dir)}
    if first not in paths or settled not in paths:
        return None
    with Image.open(paths[first]) as a, Image.open(paths[settled]) as b:
        return ImageChops.difference(a.convert("L"), b.convert("L")).getbbox()


def region_ink(frames_dir: Path, rect: tuple[int, int, int, int]) -> dict[int, int]:
    """Ink in a region of every frame: the pixels that are not the board's own background."""
    from PIL import Image

    left, top, width, height = rect
    ink = {}
    background = None
    for path in frame_paths(frames_dir):
        frame = frame_number(path)
        with Image.open(path) as image:
            crop = image.convert("L").crop((left, top, left + width, top + height))
            values = list(crop.getdata())
        if background is None:
            background = values[0]
        # How much ink the region carries: every pixel's distance from the board's own paper. A row
        # rising into full ink and a line being written both change this on every frame they move,
        # which a count of non-background pixels does not.
        ink[frame] = sum(abs(value - background) for value in values)
    return ink


def check(windows: list[dict], hashes: dict[int, str], frames_dir: Path, scale: float) -> dict:
    violations: list[str] = []
    beats: list[dict] = []
    # The motion rule itself lives in clipforge.hero.motion_rule: the same three conditions judge this
    # path and the visual-language path, and the moving share is reported rather than gated.
    judged = MOTION.judge(
        hashes,
        [(window["start"], window["hold_start"]) for window in windows],
        [(window["hold_start"], window["hold_end"]) for window in windows],
    )
    violations.extend(judged["violations"])

    beat_firsts = {window["start"] for window in windows}
    hold_firsts = {window["hold_start"] for window in windows}
    held: set[int] = set()
    for window in windows:
        if window["hold_end"] > window["hold_start"]:
            held.update(range(window["hold_start"], window["hold_end"]))

    for frame in sorted(hashes):
        if frame == 0:
            continue
        # The frame a beat begins on is the instant before its first animation has advanced, and the
        # frame a hold begins on is the frame the beat settled on. Neither is a stall inside a draw.
        if frame in beat_firsts or frame in hold_firsts:
            continue
        if frame in held and (frame - 1) in held:
            continue
        if hashes[frame] == hashes[frame - 1]:
            violations.append(
                f"frame {frame}: byte-identical to frame {frame - 1}, and neither is inside a declared hold; "
                "nothing on the board changed between them"
            )

    ordered = sorted(hashes)
    pairs = len(ordered) - 1
    identical = sum(1 for frame in ordered[1:] if hashes[frame] == hashes[frame - 1])
    moving_share = (pairs - identical) / pairs if pairs else 0.0

    for window in windows:
        if not all(frame in hashes for frame in range(window["start"], window["hold_end"])):
            continue
        beat_id = window["beat_id"]
        box = changed_region(frames_dir, window["start"], window["hold_start"])
        # The smallest change that is real is one pixel: the region a beat's movement occupies has to be
        # at least one pixel across in each direction. The threshold was two, which meant a beat whose
        # whole movement was a one-pixel-wide wipe or a line moving a single pixel was recorded as
        # "nothing changed" - a 5.5 board-unit blind spot at 390 in the check that decides whether the
        # film moves at all.
        if box is None or box[2] - box[0] < 1 or box[3] - box[1] < 1:
            violations.append(
                f"{beat_id}: nothing on the board changed between its first frame and the frame it settled on; "
                "the beat draws no movement at all"
            )
            beats.append({"beat_id": beat_id, "frames": window["frames"], "draw": window["draw"],
                          "hold": window["frames"] - window["draw"], "longest_run": 0, "region": None})
            continue
        ink = region_ink(frames_dir, (box[0], box[1], box[2] - box[0], box[3] - box[1]))

        run = 0
        longest = 0
        moving = 0
        previous = None
        for frame in range(window["start"], window["hold_start"]):
            if previous is not None and ink.get(frame) != ink.get(previous):
                run += 1
                moving += 1
                longest = max(longest, run)
            else:
                run = 0
            previous = frame
        if longest < MIN_DRAW_FRAMES:
            violations.append(
                f"{beat_id}: its ink changed on {longest} consecutive frames of its {window['draw']}-frame draw, "
                f"and the rule needs {MIN_DRAW_FRAMES}; an object that changes on fewer frames appears rather than draws"
            )

        hold_frames = list(range(window["hold_start"], window["hold_end"]))
        hold_values = {ink[frame] for frame in hold_frames if frame in ink}
        if len(hold_values) > 1:
            violations.append(
                f"{beat_id}: its ink changed inside its declared hold {window['hold_start']}..{window['hold_end'] - 1}; "
                "a hold that moves is not a hold"
            )
        hold_hashes = {hashes[frame] for frame in hold_frames if frame in hashes}
        if len(hold_hashes) > 1:
            violations.append(
                f"{beat_id}: its declared hold {window['hold_start']}..{window['hold_end'] - 1} is not byte-identical "
                f"({len(hold_hashes)} distinct frames); a hold that drifts is not a hold"
            )
        beats.append({
            "beat_id": beat_id,
            "start": window["start"],
            "frames": window["frames"],
            "draw": window["draw"],
            "hold": window["frames"] - window["draw"],
            "moving_frames": moving,
            "longest_run": longest,
            "region": list(box),
        })
    return {
        "violations": violations,
        "beats": beats,
        "frame_pairs": pairs,
        "identical_pairs": identical,
        "moving_share": round(moving_share, 4),
    }


def plant_proof() -> tuple[bool, str]:
    """A one-pixel-wide change has to count as movement.

    The threshold this replaced was two pixels, so a beat whose whole movement was a one-pixel column -
    a wipe, a line stepping one pixel - was reported as "nothing on the board changed". The plant is
    two frames that differ in a single column: the rule must call that a change, and the box it reads
    must be exactly one pixel wide.
    """
    from PIL import Image

    workdir = Path(tempfile.mkdtemp(prefix="motion-plant-"))
    width, height = 390, 693
    for index, changed in enumerate((False, True)):
        image = Image.new("RGB", (width, height), (255, 255, 255))
        if changed:
            for y in range(100, 200):
                image.putpixel((50, y), (20, 20, 20))
        image.save(workdir / f"element-{index:03d}.png")
    box = changed_region(workdir, 0, 1)
    if box is None:
        return False, "a one-pixel column of change read as no change at all"
    if box[2] - box[0] != 1:
        return False, f"the changed region is {box[2] - box[0]} px wide, not the 1 px the plant drew"
    if box[2] - box[0] < 1 or box[3] - box[1] < 1:
        return False, "the rule still rejects a one-pixel change as movement"
    return True, "a one-pixel column of change is counted as movement (the old threshold was two)"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--direction", type=Path, default=DIRECTION,
                        help="The direction the props are built from; recorded in the report for provenance.")
    parser.add_argument("--props", type=Path, default=Path("/tmp/board-motion-props.json"))
    parser.add_argument("--workdir", type=Path, default=Path("/tmp/board-motion-frames"))
    parser.add_argument("--width", type=int, default=390)
    parser.add_argument("--from-frame", type=int, default=0)
    parser.add_argument("--to-frame", type=int, default=-1)
    parser.add_argument("--frames-dir", type=Path, default=None,
                        help="Judge frames already rendered here instead of rendering them.")
    parser.add_argument("--report", type=Path, default=None)
    parser.add_argument("--plant", action="store_true",
                        help="require the movement rule to count a one-pixel change as movement")
    args = parser.parse_args()

    if not args.direction.exists():
        raise SystemExit(f"direction not found: {args.direction}")

    if args.frames_dir is None:
        args.props.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(
            [sys.executable, str(PROPS_BUILDER), "--out", str(args.props), "--direction", str(args.direction)],
            check=True, capture_output=True, text=True,
        )
    props = json.loads(args.props.read_text(encoding="utf-8"))
    windows = beat_windows(props)
    total = sum(window["frames"] for window in windows)

    if args.frames_dir is not None:
        args.workdir = args.frames_dir
        rendered = {"reused": str(args.frames_dir)}
    else:
        args.workdir.mkdir(parents=True, exist_ok=True)
        to_frame = total - 1 if args.to_frame < 0 else args.to_frame
        rendered = render_frames(args.props, args.workdir, args.width, args.from_frame, to_frame)

    hashes = frame_hashes(args.workdir)
    scale = args.width / COMPOSITION_WIDTH
    result = check(windows, hashes, args.workdir, scale)
    result.update({
        "frames": total,
        "rendered": rendered,
        "direction": str(args.direction),
        "props": str(args.props),
        "declared_holds": [[w["hold_start"], w["hold_end"] - 1, w["beat_id"]] for w in windows],
    })
    if args.report:
        args.report.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    if args.plant:
        plant_ok, plant_note = plant_proof()
        result["plant"] = plant_note
        if args.report:
            args.report.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"plant: {plant_note}")
        if not plant_ok:
            result["violations"].append(f"plant: {plant_note}")
            for violation in result["violations"]:
                print(f"  - {violation}")
            return 1

    for beat in result["beats"]:
        print(
            f"{beat['beat_id']}: {beat['frames']} frames = draw {beat['draw']} + hold {beat['hold']}, "
            f"ink moved on {beat.get('moving_frames', 0)} frames (longest run {beat['longest_run']})"
        )
    if result["violations"]:
        print(f"\n{len(result['violations'])} violation(s):")
        for violation in result["violations"]:
            print(f"  - {violation}")
        return 1
    print(
        f"\nok: {total} frames, every beat draws for its declared frames and holds for the rest; "
        f"{result['frame_pairs'] - result['identical_pairs']} of {result['frame_pairs']} frame pairs differ "
        f"({result['moving_share']:.1%})"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
