"""Does every drawn element keep its ink inside the board?

The defect this exists for: the heatpump film's range label reached the column's edge and ran off the
board, letters stacking down the frame's right side, outside it. Every check we owned passed that
frame. Layout was checked against the props' own regions, motion was checked between frames, and no
check ever asked where the ink actually landed relative to the board's edges. An element can be in the
right lane, move correctly, and still be drawn off the board.

What is measured, from source stills (the components rendered frame by frame, before any encoder):

1. The film's finished frame - the union of every element it draws - has an ink box inside the board's
   own bounds (x 96..984, y 96..1824 in a 1080-wide composition). A film whose ink leaves the board is
   a film with something drawn off the edge, whatever the props said its regions were.
2. Each beat's ink, measured inside its own lane, stays inside that lane and inside the board. Lanes
   come from the same derivation the film uses (board_lanes over the beats the direction declares), so
   a lane here is the lane the board drew, not a second opinion about where things go.
3. A violation names the beat and its drawn ids, so the report says which element left the board
   rather than that something did.

--plant requires the bounds rule to reject a box drawn past the right edge and to name it. A rule that
cannot reject a planted box proves nothing about the boxes it passed.

    PYTHONPATH=src .venv/bin/python3 scripts/check_board_bounds.py --props P.json --frames DIR --report /tmp/bounds.json

Exit code 0 means every element's ink landed inside the board and inside its lane.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIRECTION = Path("configs/editorial/visual-language-spacing-whiteboard-direction-v2.json")
PROPS_BUILDER = Path("scripts/build_board_props.py")
FRAME_RENDERER = Path("apps/renderer/scripts/render-board-frames.mjs")
COMPOSITION_WIDTH = 1080
BOARD_LEFT = 96
BOARD_RIGHT = 984
BOARD_TOP = 96
BOARD_BOTTOM = 1824
# A pixel differs from the background by more than this on any channel and counts as ink.
INK_THRESHOLD = 18


def load_lanes():
    spec = importlib.util.spec_from_file_location("build_board_props", ROOT / "scripts/build_board_props.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.board_lanes


def frame_paths(frames_dir: Path) -> list[Path]:
    found = sorted(p for p in frames_dir.iterdir() if p.suffix == ".png")
    if not found:
        raise SystemExit(f"no frames in {frames_dir}")
    return found


def ink_boxes(png: Path, scale: float, bands: list[tuple[int, int]]) -> dict:
    """Ink box of the whole frame and of each vertical band, in board units."""
    from PIL import Image

    image = Image.open(png).convert("RGB")
    width, height = image.size
    pixels = image.load()
    background = pixels[2, 2]
    whole = [None, None, None, None]
    banded = [[None, None, None, None] for _ in bands]
    for y in range(height):
        band_index = None
        for index, (top, bottom) in enumerate(bands):
            if top <= y / scale < bottom:
                band_index = index
                break
        row_has_ink = False
        for x in range(width):
            r, g, b = pixels[x, y]
            if max(abs(r - background[0]), abs(g - background[1]), abs(b - background[2])) <= INK_THRESHOLD:
                continue
            row_has_ink = True
            for box in (whole, banded[band_index] if band_index is not None else None):
                if box is None:
                    continue
                if box[0] is None or x < box[0]:
                    box[0] = x
                if box[1] is None or y < box[1]:
                    box[1] = y
                if box[2] is None or x > box[2]:
                    box[2] = x
                if box[3] is None or y > box[3]:
                    box[3] = y
        del row_has_ink
    def to_units(box):
        if box[0] is None:
            return None
        return {
            "left": round(box[0] / scale, 1),
            "top": round(box[1] / scale, 1),
            "right": round((box[2] + 1) / scale, 1),
            "bottom": round((box[3] + 1) / scale, 1),
        }
    return {"whole": to_units(whole), "bands": [to_units(box) for box in banded]}


def outside(box: dict, left: float, right: float, top: float, bottom: float, tolerance: float) -> list[str]:
    found = []
    if box["left"] < left - tolerance:
        found.append(f"left edge {box['left']} < {left:g}")
    if box["right"] > right + tolerance:
        found.append(f"right edge {box['right']} > {right:g}")
    if box["top"] < top - tolerance:
        found.append(f"top edge {box['top']} < {top:g}")
    if box["bottom"] > bottom + tolerance:
        found.append(f"bottom edge {box['bottom']} > {bottom:g}")
    return found


def plant_proof(tolerance: float) -> tuple[bool, str]:
    planted = {"left": 900.0, "top": 500.0, "right": 1040.0, "bottom": 560.0}
    found = outside(planted, BOARD_LEFT, BOARD_RIGHT, BOARD_TOP, BOARD_BOTTOM, tolerance)
    if not any("right edge" in item for item in found):
        return False, "the bounds rule accepted a box drawn past the right edge"
    # And a box barely past the edge: this is the plant that only a measurement at the judging
    # resolution can catch, so it is the one that says the tolerance is the resolution and not slack.
    barely = {"left": 900.0, "top": 500.0, "right": BOARD_RIGHT + 1.5, "bottom": 560.0}
    if not outside(barely, BOARD_LEFT, BOARD_RIGHT, BOARD_TOP, BOARD_BOTTOM, tolerance):
        return False, (
            f"a box {1.5} units past the right edge passed at a tolerance of {tolerance:.2f}; "
            "the measurement is not being made at the resolution the rule is judged at"
        )
    return True, (
        f"planted box past the right edge rejected ({'; '.join(found)}), and a box 1.5 units past it "
        f"rejected at tolerance {tolerance:.2f}"
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="Test every drawn element's ink against the board's bounds.")
    parser.add_argument("--props", help="board props JSON the frames were rendered from; built from the spacing direction when omitted")
    parser.add_argument("--frames", help="directory of rendered source stills; the film's last frame is rendered when omitted")
    parser.add_argument(
        "--width",
        type=int,
        default=1080,
        help=(
            "the width the stills are rendered at. The default is the composition's own width, because "
            "the bounds rule's tolerance is one render pixel and a measurement should be made at the "
            "resolution it is judged at: at 390 that pixel is 2.77 board units, and an element could be "
            "2.77 units past the board's edge and pass."
        ),
    )
    parser.add_argument("--report", help="write the result here")
    parser.add_argument("--plant", action="store_true", help="require the rule to reject a planted box")
    args = parser.parse_args()

    if not args.props:
        args.props = "/tmp/board-bounds-props.json"
        built = subprocess.run(
            [sys.executable, str(PROPS_BUILDER), "--out", args.props, "--direction", str(DIRECTION)],
            cwd=ROOT, capture_output=True, text=True,
        )
        if built.returncode != 0:
            print(built.stdout[-1500:])
            print(built.stderr[-1500:])
            print("the props builder did not finish; nothing was measured")
            return 2
    props = json.loads(Path(args.props).read_text(encoding="utf-8"))
    beats = props.get("board") or []
    if not beats:
        print("props carry no board beats")
        return 2
    lanes = load_lanes()(beats)
    bands = [(int(lane["top"]), int(round(lane["top"] + lane["height"]))) for lane in lanes]
    scale = args.width / COMPOSITION_WIDTH
    tolerance = 1 / scale

    if not args.frames:
        # Only the finished frame is measured, so only it is rendered: the film's last frame carries
        # the union of every element it draws.
        total = sum(int(beat.get("frames") or 0) for beat in beats)
        if total <= 0:
            print("props declare no frames")
            return 2
        args.frames = "/tmp/board-bounds-frames"
        out = Path(args.frames)
        out.mkdir(parents=True, exist_ok=True)
        for stale in out.glob("*.png"):
            stale.unlink()
        rendered = subprocess.run(
            ["node", str(FRAME_RENDERER), str(args.props), str(out), str(args.width), str(total - 1), str(total - 1)],
            cwd=ROOT, capture_output=True, text=True,
        )
        if rendered.returncode != 0:
            print(rendered.stdout[-1500:])
            print(rendered.stderr[-1500:])
            print("the frame renderer did not finish; nothing was measured")
            return 2
    frames = frame_paths(Path(args.frames))
    last = frames[-1]
    boxes = ink_boxes(last, scale, bands)

    violations = []
    if boxes["whole"] is None:
        violations.append(f"{last.name}: the finished frame draws nothing at all")
    else:
        for item in outside(boxes["whole"], BOARD_LEFT, BOARD_RIGHT, BOARD_TOP, BOARD_BOTTOM, tolerance):
            violations.append(f"the finished frame's ink: {item}")

    # The lane arithmetic, with no tolerance at all. The pixel test below is a measurement and carries
    # the measurement's resolution; this is the declaration, and a caption region that does not fit the
    # lane it is drawn in is not a measurement question. The defect this exists for: a lane sized from
    # the kind's table entry while the beat drew 26 units more, leaving its caption 1.2 units past the
    # lane's floor - inside the pixel tolerance, so the measured test passed a real mismatch.
    regions = {region["id"]: region for region in props.get("captionRegions") or []}
    for beat, lane in zip(beats, lanes):
        if not beat.get("caption"):
            continue
        region = regions.get(f"{beat['beat_id']}-caption")
        if not region:
            violations.append(f"{beat['beat_id']} declares a caption and no caption region")
            continue
        bottom = region["top"] + region["height"]
        lane_bottom = lane["top"] + lane["height"]
        if region["top"] < lane["top"] or bottom > lane_bottom:
            violations.append(
                f"{beat['beat_id']}: its caption region {region['top']}..{bottom} does not fit its lane "
                f"{lane['top']}..{lane_bottom}"
            )

    measured = []
    for beat, lane, box in zip(beats, lanes, boxes["bands"]):
        name = ", ".join(beat.get("drawn_ids") or []) or beat.get("beat_id", "?")
        entry = {
            "beat": beat.get("beat_id"),
            "element": name,
            "lane": {"top": lane["top"], "bottom": round(lane["top"] + lane["height"], 1)},
            "box": box,
        }
        measured.append(entry)
        if box is None:
            continue
        for item in outside(box, BOARD_LEFT, BOARD_RIGHT, BOARD_TOP, BOARD_BOTTOM, tolerance):
            violations.append(f"{name} (lane {lane['top']}..{lane['top'] + lane['height']}): {item}")
        for item in outside(box, BOARD_LEFT, BOARD_RIGHT, lane["top"], lane["top"] + lane["height"], tolerance):
            if "left edge" in item or "right edge" in item:
                continue
            violations.append(
                f"{name} left its lane ({lane['top']}..{lane['top'] + lane['height']}): {item}"
            )

    plant_ok, plant_note = (True, "not asked")
    if args.plant:
        plant_ok, plant_note = plant_proof(tolerance)
        if not plant_ok:
            violations.append(f"plant: {plant_note}")

    result = {
        "props": str(args.props),
        "frames": str(args.frames),
        "frame": last.name,
        "width": args.width,
        "bounds": {"left": BOARD_LEFT, "right": BOARD_RIGHT, "top": BOARD_TOP, "bottom": BOARD_BOTTOM},
        "tolerance": round(tolerance, 2),
        "whole": boxes["whole"],
        "measured": measured,
        "plant": plant_note,
        "violations": violations,
    }
    if args.report:
        Path(args.report).write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    whole = boxes["whole"]
    if whole:
        print(f"finished frame {last.name}: ink x {whole['left']}..{whole['right']}, y {whole['top']}..{whole['bottom']}")
    for entry in measured:
        box = entry["box"]
        if box is None:
            print(f"{entry['element']}: nothing drawn in its lane {entry['lane']['top']}..{entry['lane']['bottom']}")
            continue
        print(
            f"{entry['element']}: x {box['left']}..{box['right']}, y {box['top']}..{box['bottom']} "
            f"(lane {entry['lane']['top']}..{entry['lane']['bottom']})"
        )
    if args.plant:
        print(f"plant: {plant_note}")
    if violations:
        print(f"\n{len(violations)} violation(s):")
        for violation in violations:
            print(f"  - {violation}")
        return 1
    print(f"\nok: {len(measured)} beat(s) drawn inside the board and inside their lanes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
