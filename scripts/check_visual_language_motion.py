"""Does the blueprint film keep drawing while its statements are read?

The defect this exists for: the first GPS blueprint film was fully drawn by frame 120 of 904 and every
frame from 400 to 903 was identical except the caption. Nineteen percent of its frame pairs differed,
against the forty percent floor the board film is held to, and every gate the round owned was green -
because layout and ink are judged on a still, and a still cannot show that nothing moves.

What is measured, from source stills at the delivered phone width, in the sheet region only: the area
above the caption band. A caption that changes is not the sheet moving, and a check that counted the
caption would pass a finished drawing with a changing sentence - which is exactly what was rendered.

1. Outside a declared hold, no frame pair is identical in the sheet region.
2. Inside a declared hold, every frame is identical to the hold's first frame.
3. Every statement window draws for at least 60 percent of its own length, and its ink changes on at
   least eight consecutive frames.
4. The film moves on at least 40 percent of its pairs. The floor and the minimum draw are imported
   from check_board_motion.py rather than restated, so the two films cannot drift apart.
5. The schedule the props carry is the TypeScript schedule, frame for frame. The plan is computed in
   Python for the props; this is what stops that mirror from becoming a second truth.

    PYTHONPATH=src .venv/bin/python3 scripts/check_visual_language_motion.py --report /tmp/vl-motion.json

Exit 0 means the sheet was still being built while every statement was read.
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

sys.path.insert(0, ".")

ROOT = Path(__file__).resolve().parent.parent
SCENE = ROOT / "apps/renderer/src/languages/gps-blueprint-scene.generated.json"
PROPS_BUILDER = ROOT / "scripts/build_visual_language_props.py"
FRAME_RENDERER = ROOT / "apps/renderer/scripts/render-board-frames.mjs"
LANGUAGE = "blueprint"
WIDTH = 390
COMPOSITION_WIDTH = 1080
CAPTION_TOP = 1440  # the caption band's top at design size, mirrored from build_visual_language_props.py
MIN_DRAW_SHARE = 0.60


def _module(path: Path, name: str):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


BOARD = _module(ROOT / "scripts/check_board_motion.py", "check_board_motion")
MIN_MOVING_SHARE = BOARD.MIN_MOVING_SHARE
MIN_DRAW_FRAMES = BOARD.MIN_DRAW_FRAMES


def build_props(out: Path) -> dict:
    subprocess.run(
        [sys.executable, str(PROPS_BUILDER), LANGUAGE, "--scene-json", str(SCENE.relative_to(ROOT)),
         "--caption-schedule", "reading", "--out", str(out)],
        check=True, capture_output=True, text=True, cwd=ROOT,
    )
    return json.loads(out.read_text(encoding="utf-8"))


def typescript_schedule(props: dict) -> dict:
    """The schedule the composition itself will use, read from captionSchedule.ts."""
    script = (
        "import('./src/languages/captionSchedule.ts').then(m => {"
        "const props = JSON.parse(process.argv[1]);"
        "const s = m.scheduleFor(props.language, props.scene.statements, props.scene.nodes.length, props.beatFrames ?? 19);"
        "console.log(JSON.stringify(s));"
        "});"
    )
    result = subprocess.run(
        ["node", "-e", script, json.dumps(props)], capture_output=True, text=True, cwd=ROOT / "apps/renderer",
    )
    if result.returncode != 0:
        raise SystemExit(f"could not read the TypeScript schedule: {result.stderr[-800:]}")
    return json.loads(result.stdout.strip().splitlines()[-1])


def render_frames(props: Path, out_dir: Path, frames: int) -> dict:
    result = subprocess.run(
        ["node", str(FRAME_RENDERER), str(props), str(out_dir), str(WIDTH), "0", str(frames - 1)],
        capture_output=True, text=True,
    )
    if result.returncode != 0:
        raise SystemExit(f"render failed: {result.stderr[-2000:]}")
    return json.loads(result.stdout.strip().splitlines()[-1])


def frame_paths(frames_dir: Path) -> list[Path]:
    paths = sorted(frames_dir.glob("element-*.png")) or sorted(frames_dir.glob("frame-*.png"))
    if not paths:
        raise SystemExit(f"no rendered frames in {frames_dir}")
    return paths


def frame_number(path: Path) -> int:
    return int(path.stem.split("-")[1])


def sheet_hashes(frames_dir: Path) -> dict[int, str]:
    """A hash of each frame's sheet region: everything above the caption band.

    The caption is excluded on purpose. A caption fading in changes the frame and changes nothing on
    the sheet, and the film this check exists for had a different caption on every one of its 904
    frames while its drawing had not moved since frame 120.
    """
    from PIL import Image

    height = round(CAPTION_TOP * WIDTH / COMPOSITION_WIDTH)
    hashes = {}
    for path in frame_paths(frames_dir):
        with Image.open(path) as image:
            crop = image.convert("L").crop((0, 0, WIDTH, height))
            hashes[frame_number(path)] = hashlib.sha256(crop.tobytes()).hexdigest()
    return hashes


def check(plan: dict, hashes: dict[int, str], schedule: dict) -> dict:
    violations: list[str] = []
    windows = plan["windows"]
    holds = [(start, end) for start, end in plan["holds"]]
    window_firsts = {window["from"] for window in windows} | {0}
    # The frame a hold begins on is the frame the drawing landed on: the pair entering a hold is not a
    # stall inside a draw, exactly as the board check treats a hold's first frame.
    hold_firsts = {start for start, _ in holds}

    def in_hold(frame: int) -> bool:
        return any(start <= frame < end for start, end in holds)

    ordered = sorted(hashes)
    pairs = len(ordered) - 1
    identical = 0
    for frame in ordered[1:]:
        same = hashes[frame] == hashes[frame - 1]
        if same:
            identical += 1
        if frame in window_firsts:
            continue
        if frame in hold_firsts:
            continue
        if in_hold(frame) and in_hold(frame - 1):
            continue
        if same:
            violations.append(
                f"frame {frame}: the sheet is byte-identical to frame {frame - 1}, and neither is inside a "
                "declared hold; the drawing stopped while the film ran"
            )

    for start, end in holds:
        held = [hashes[frame] for frame in range(start, end) if frame in hashes]
        if len(set(held)) > 1:
            violations.append(
                f"hold {start}..{end - 1}: {len(set(held))} distinct sheet frames inside a declared hold; "
                "a hold that drifts is not a hold"
            )

    moving_share = (pairs - identical) / pairs if pairs else 0.0
    if moving_share < MIN_MOVING_SHARE:
        violations.append(
            f"the sheet moves on {pairs - identical} of {pairs} frame pairs ({moving_share:.1%}), and the floor "
            f"is {MIN_MOVING_SHARE:.0%}: a film that finishes its drawing early and holds it is a still film"
        )

    beats = []
    for window in windows:
        draw = window["draw_end"] - window["from"]
        share = draw / window["frames"]
        run = 0
        longest = 0
        for frame in range(window["from"] + 1, window["draw_end"]):
            if hashes.get(frame) != hashes.get(frame - 1):
                run += 1
                longest = max(longest, run)
            else:
                run = 0
        beats.append({"statement": window["statement"], "from": window["from"], "frames": window["frames"],
                      "draw": draw, "draw_share": round(share, 3), "longest_run": longest})
        if share < MIN_DRAW_SHARE:
            violations.append(
                f"statement {window['statement']}: its window is {window['frames']} frames and it draws for "
                f"{draw} ({share:.0%}), under the {MIN_DRAW_SHARE:.0%} floor; the sentence is read over a still sheet"
            )
        if longest < MIN_DRAW_FRAMES:
            violations.append(
                f"statement {window['statement']}: its sheet changed on {longest} consecutive frames of its "
                f"{draw}-frame draw, and the rule needs {MIN_DRAW_FRAMES}; the plate appears rather than draws"
            )
    return {"violations": violations, "beats": beats, "frame_pairs": pairs, "identical_pairs": identical,
            "moving_share": round(moving_share, 4)}


def schedule_mismatch(plan: dict, props: dict, schedule: dict) -> list[str]:
    problems = []
    segments = schedule["segments"]
    windows = plan["windows"]
    if len(segments) != len(windows):
        problems.append(f"the props plan has {len(windows)} statement windows and the schedule has {len(segments)}")
    for window, segment in zip(windows, segments):
        if window["from"] != segment["from"] or window["frames"] != segment["frames"]:
            problems.append(
                f"statement {segment['index']}: the plan draws from {window['from']} for {window['frames']} frames, "
                f"the TypeScript schedule paints from {segment['from']} for {segment['frames']}"
            )
    if props.get("durationInFrames") != schedule["durationInFrames"]:
        problems.append(
            f"the props say the film is {props.get('durationInFrames')} frames and the composition renders "
            f"{schedule['durationInFrames']}"
        )
    return problems


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--frames-dir", type=Path, default=None, help="judge frames already rendered here")
    parser.add_argument("--props", type=Path, default=None, help="props to judge (default: build them from the scene)")
    parser.add_argument("--report", type=Path, default=None)
    args = parser.parse_args()

    work = Path(tempfile.mkdtemp(prefix="vl-motion-"))
    props_path = args.props or work / "props.json"
    props = build_props(props_path) if args.props is None else json.loads(props_path.read_text(encoding="utf-8"))
    plan = props.get("revealPlan")
    if not plan or not plan.get("declared"):
        raise SystemExit(
            f"{LANGUAGE} props carry no reveal plan: a drawing with no declared schedule is the film this check "
            "exists to refuse"
        )
    schedule = typescript_schedule(props)
    frames = schedule["durationInFrames"]
    if args.frames_dir is None:
        rendered = render_frames(props_path, work / "frames", frames)
        frames_dir = work / "frames"
    else:
        rendered = {"reused": str(args.frames_dir)}
        frames_dir = args.frames_dir

    hashes = sheet_hashes(frames_dir)
    if len(hashes) != frames:
        raise SystemExit(f"{len(hashes)} frames in {frames_dir}, and the schedule says the film is {frames}")
    result = check(plan, hashes, schedule)
    result["violations"].extend(schedule_mismatch(plan, props, schedule))
    result.update({"frames": frames, "width": WIDTH, "rendered": rendered, "scene": str(SCENE),
                   "props": str(props_path), "holds": plan["holds"]})
    if args.report:
        args.report.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    for beat in result["beats"]:
        print(f"statement {beat['statement']}: {beat['frames']} frames, draws {beat['draw']} "
              f"({beat['draw_share']:.0%}), sheet moved on {beat['longest_run']} consecutive frames")
    if result["violations"]:
        print(f"\n{len(result['violations'])} violation(s):")
        for violation in result["violations"][:20]:
            print(f"  - {violation}")
        return 1
    print(f"\nok: {frames} frames at {WIDTH} px, {result['frame_pairs'] - result['identical_pairs']} of "
          f"{result['frame_pairs']} sheet pairs differ ({result['moving_share']:.1%}), floor {MIN_MOVING_SHARE:.0%}; "
          f"every statement window draws for at least {MIN_DRAW_SHARE:.0%} of its length")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
