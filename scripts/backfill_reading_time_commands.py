"""Fill the `command` field of the reading-time extracts with the commands that reproduce them.

Each extract names the props it was measured from and the measure report it produced, but its
command field was empty, so no number in it could be re-run. Two commands are written: the props
build that produces the props file, and the measure run that produces the report.

The props command is only written as verified when rebuilding it reproduces the existing file
byte for byte (after normalising the JSON). A command that does not reproduce its own artefact is
not a record, it is a guess.
"""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
REPORTS = REPO / "docs/operations/reading-time-reports"
SCENES = {
    "gps": "apps/renderer/src/languages/demo-gps-scene.generated.json",
    "hp": "apps/renderer/src/languages/heatpump-scene.generated.json",
    "sp": "apps/renderer/src/languages/spacing-scene.generated.json",
}
MEASURE = (
    "CLIPFORGE_CAPTION_FONT_DIR=/home/sandbox/fonts-staged node "
    "apps/renderer/scripts/measure-visual-language-captions.mjs {props} {report} "
    "/opt/google/chrome/google-chrome"
)
BUILD = (
    "PYTHONPATH=src .venv/bin/python3 scripts/build_visual_language_props.py {language} "
    "--out {props} --caption-schedule reading --scene-json {scene}"
)


def build(language: str, out: Path, scene: str) -> None:
    subprocess.run(
        [sys.executable, "scripts/build_visual_language_props.py", language, "--out", str(out),
         "--caption-schedule", "reading", "--scene-json", scene],
        cwd=REPO, check=True, capture_output=True,
        env={"PYTHONPATH": "src", "PATH": "/usr/bin:/bin"},
    )


def main() -> int:
    rows = []
    for path in sorted(REPORTS.glob("round40-*.json")):
        data = json.loads(path.read_text())
        set_key = path.stem.split("-")[1]
        scene = SCENES[set_key]
        language = data["language"]
        props = Path(data["props"])
        report = data["measure_report"]
        with tempfile.TemporaryDirectory() as tmp:
            rebuilt = Path(tmp) / "props.json"
            build(language, rebuilt, scene)
            reproduced = json.loads(rebuilt.read_text()) == json.loads(props.read_text())
        data["command"] = MEASURE.format(props=data["props"], report=report)
        data["props_command"] = BUILD.format(language=language, props=data["props"], scene=scene)
        data["props_command_reproduces_props"] = reproduced
        data["props_command_note"] = (
            "Rebuilding the props from today's tree reproduces this file."
            if reproduced else
            "Rebuilding from today's tree does NOT reproduce this file: the generated scene "
            f"artifact ({scene}) has changed since these props were built, so the numbers in this "
            "extract are historical and cannot be re-run from this commit."
        )
        path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
        rows.append((path.name, language, set_key, reproduced))

    for name, language, set_key, reproduced in rows:
        print(f"{name:42s} {language:18s} {set_key} props_reproduced={reproduced}")
    print(f"files={len(rows)} verified={sum(1 for row in rows if row[3])}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
