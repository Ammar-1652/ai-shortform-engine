"""Does every caption fit the lane it is drawn in and the column it sits in?

The defect this exists for: a caption's region was placed from a lane height that no longer matched the
beat it held, so the caption was drawn 1.2 units past its lane's floor and the measured check passed it
because that is inside one render pixel. The browser test that would have caught the text overflowing
its region cannot run on this box and is deselected, so nothing that runs was enforcing the property.

What is checked, from the props alone and with no tolerance:

1. Every caption a direction declares has a region.
2. That region sits inside its beat's lane: it starts at or below the lane's top and ends at or above
   the lane's floor.
3. That region sits inside the board's column: 96 to 984 of a 1080-wide composition.

This is the declaration fitting the declaration. It does not measure the text, which is what the
browser test does and what only a browser can see; it measures that the box the caption is drawn into
was placed where the film's own lane arithmetic says it belongs.

    PYTHONPATH=src .venv/bin/python3 scripts/check_caption_regions.py --plant

--plant shifts one caption region ten units down and requires the rule to reject it and name it.

Exit code 0 means every caption's region fits its lane and the column.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
COLUMN_LEFT = 96
COLUMN_RIGHT = 984
DIRECTIONS = (
    (Path("configs/editorial/visual-language-spacing-whiteboard-direction-v2.json"),
     Path("configs/editorial/visual-language-spacing-v1.json")),
    (Path("configs/editorial/visual-language-heatpump-whiteboard-direction-v1.json"),
     Path("configs/editorial/visual-language-heatpump-v1.json")),
    (Path("configs/editorial/visual-language-gps-whiteboard-direction-v1.json"),
     Path("configs/editorial/visual-language-gps-v1.json")),
)


def load_builder():
    spec = importlib.util.spec_from_file_location("build_board_props", ROOT / "scripts/build_board_props.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def build(direction: Path, content: Path, out: Path) -> dict:
    completed = subprocess.run(
        [sys.executable, str(ROOT / "scripts/build_board_props.py"),
         "--direction", str(direction), "--content", str(content), "--out", str(out)],
        cwd=ROOT, capture_output=True, text=True,
    )
    if completed.returncode != 0:
        raise SystemExit(f"{direction} did not build:\n{completed.stdout[-1200:]}\n{completed.stderr[-1200:]}")
    return json.loads(out.read_text(encoding="utf-8"))


def problems(props: dict, lanes: list[dict], direction_beats: list[dict] | None = None,
             shift: dict | None = None) -> list[str]:
    regions = {region["id"]: dict(region) for region in props.get("captionRegions") or []}
    if shift:
        for region in regions.values():
            if region["id"] == shift["id"]:
                region["top"] += shift["units"]
    found = []
    # A CREDIT THE DIRECTION DECLARES MUST REACH THE BAND. Until now this rule could only ask whether
    # a caption the props carried had a region, so a sentence whose source credit was a line of its own
    # stack was invisible here: the band held nothing for it, and a check looking for a band object
    # found none and passed. The direction is the thing that says a credit exists, so the direction is
    # what this reads.
    for beat, prop in zip(direction_beats or [], props["board"]):
        styles = beat.get("line_styles") or []
        if any(style.get("color") == "citation" for style in styles) and not prop.get("caption"):
            found.append(
                f"{prop['beat_id']}: the direction marks one of its lines as a citation and the props carry "
                "no band object for it"
            )
    for beat, lane in zip(props["board"], lanes):
        if not beat.get("caption"):
            continue
        region = regions.get(f"{beat['beat_id']}-caption")
        name = f"{beat['beat_id']}'s caption"
        if region is None:
            found.append(f"{name}: declares a caption and has no region")
            continue
        lane_bottom = lane["top"] + lane["height"]
        bottom = region["top"] + region["height"]
        if region["top"] < lane["top"]:
            found.append(f"{name}: region top {region['top']} is above its lane's top {lane['top']}")
        if bottom > lane_bottom:
            found.append(f"{name}: region {region['top']}..{bottom} runs past its lane's floor {lane_bottom}")
        if region["left"] < COLUMN_LEFT:
            found.append(f"{name}: region left {region['left']} is outside the column at {COLUMN_LEFT}")
        if region["left"] + region["width"] > COLUMN_RIGHT:
            found.append(f"{name}: region ends at {region['left'] + region['width']}, past the column at {COLUMN_RIGHT}")
    return found


def main() -> int:
    parser = argparse.ArgumentParser(description="Test every caption's region against its lane and the column.")
    parser.add_argument("--plant", action="store_true", help="require the rule to reject a shifted region")
    parser.add_argument("--report", help="write the result here")
    args = parser.parse_args()

    builder = load_builder()
    workdir = Path(tempfile.mkdtemp(prefix="caption-regions-"))
    violations = []
    measured = []
    for direction, content in DIRECTIONS:
        props = build(direction, content, workdir / f"{direction.stem}.json")
        lanes = builder.board_lanes(props["board"])
        direction_beats = json.loads((ROOT / direction).read_text(encoding="utf-8"))["beats"]
        found = problems(props, lanes, direction_beats)
        measured.append({"direction": str(direction), "captions": len(props.get("captionRegions") or []),
                         "violations": found})
        violations.extend(f"{direction.name}: {item}" for item in found)

    plant_note = "not asked"
    if args.plant:
        direction, content = DIRECTIONS[0]
        props = build(direction, content, workdir / "plant.json")
        lanes = builder.board_lanes(props["board"])
        region = (props.get("captionRegions") or [None])[0]
        if region is None:
            violations.append("plant: the spacing direction declares no caption to shift")
            plant_note = "no caption to plant"
        else:
            found = problems(props, lanes, shift={"id": region["id"], "units": 10})
            if not any("runs past its lane's floor" in item for item in found):
                violations.append("plant: a region shifted 10 units down was not rejected")
                plant_note = "the rule accepted a region 10 units past its lane's floor"
            else:
                plant_note = f"a region shifted 10 units down is rejected: {found[0]}"

        # THE SECOND PLANT: a sentence's credit stripped out of the band, which is the defect this
        # repair exists for. The gps direction marks one of b4-fix's lines as a citation; with the
        # props' band object removed the rule must name that beat.
        gps_direction, gps_content = DIRECTIONS[2]
        gps = build(gps_direction, gps_content, workdir / "plant-credit.json")
        gps_beats = json.loads((ROOT / gps_direction).read_text(encoding="utf-8"))["beats"]
        credited = [beat for beat in gps["board"] if beat.get("caption_line") is not None]
        if not credited:
            violations.append("plant: no sentence in the gps direction carries a credit in the band")
        else:
            stripped = credited[0]
            stripped.pop("caption")
            stripped.pop("caption_line")
            gps["captionRegions"] = [
                region for region in gps["captionRegions"] if region["id"] != f"{stripped['beat_id']}-caption"
            ]
            found = problems(gps, builder.board_lanes(gps["board"]), gps_beats)
            if not any(stripped["beat_id"] in item and "no band object" in item for item in found):
                violations.append("plant: a sentence credit stripped from the band was not rejected")
            else:
                plant_note += f"; a stripped sentence credit is rejected: {found[0]}"

    result = {"directions": measured, "plant": plant_note, "violations": violations}
    if args.report:
        Path(args.report).write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    for entry in measured:
        print(f"{entry['direction']}: {entry['captions']} caption(s)")
    if args.plant:
        print(f"plant: {plant_note}")
    if violations:
        print(f"\n{len(violations)} violation(s):")
        for violation in violations:
            print(f"  - {violation}")
        return 1
    print("\nok: every caption's region fits its lane and the column")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
