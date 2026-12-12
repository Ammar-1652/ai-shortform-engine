"""Every visual-language layout holds its caption inside the region it declares.

The measurement comes from the mounted composition in the browser: each caption's drawn box
against the region named in the props. The caption that broke this was the longest content set
we have (three Arabic statements of three lines each), which is why the fixture here is the
spacing set and not the shorter GPS one.
"""

from __future__ import annotations

import importlib.util
import json
import shutil
import subprocess
from pathlib import Path

import pytest

from clipforge.paths import find_repo_root

STRESS_CONTENT = "configs/editorial/visual-language-caption-stress-v1.json"

pytestmark = pytest.mark.preview

LANGUAGES = ("swiss-motion", "whiteboard", "iso-infographic", "dark-keynote", "blueprint", "pictogram-motion")

# A layout that cannot hold the stress caption at the declared body size is a named limitation with
# its measurement, not a silent pass. The numbers below are what the layout overflows by on the
# stress fixture; a change beyond one pixel fails the test, so the limitation cannot quietly grow.
KNOWN_LIMITS: dict[tuple[str, str], float] = {}
CHROME_CANDIDATES = ("/opt/google/chrome/google-chrome", "/usr/bin/google-chrome", "/usr/bin/chromium")


def _chrome() -> str | None:
    for candidate in CHROME_CANDIDATES:
        if Path(candidate).is_file():
            return candidate
    found = shutil.which("google-chrome") or shutil.which("chromium")
    return found


def test_every_language_keeps_its_caption_inside_its_region(tmp_path: Path) -> None:
    chrome = _chrome()
    node = shutil.which("node")
    if chrome is None or node is None:
        pytest.skip("a browser and node are required to measure caption geometry")
    root = find_repo_root()
    # Calibrate against a set longer than any demonstration set: the stress fixture wraps to four or
    # five lines in the narrow layouts, so a future set cannot be longer than what this test covers
    # without failing here first. The scene artifact is built into tmp_path, so the repository's
    # generated scenes are untouched.
    loader = importlib.util.spec_from_file_location("scene_generator", root / "scripts/generate_visual_language_scene.py")
    assert loader and loader.loader
    generator = importlib.util.module_from_spec(loader)
    loader.loader.exec_module(generator)
    # The stress set predates the typed contract, so it goes through the builder that compiles the
    # older shape rather than the typed one: scene_document reads kind, which this set never had.
    scene_document = generator.stress_scene_document(root, Path(STRESS_CONTENT))
    scene = tmp_path / "caption-stress-scene.json"
    scene.write_text(json.dumps({"scene_id": "visual-language-caption-stress-v1",
                                 "scene_sha256": generator.scene_sha256(scene_document),
                                 "scene": scene_document}, ensure_ascii=False, indent=2), encoding="utf-8")

    args = [node, str(root / "apps/renderer/scripts/measure-visual-language-captions.mjs")]
    reports: list[Path] = []
    for language in LANGUAGES:
        props = tmp_path / f"{language}.props.json"
        subprocess.run(
            [str(root / ".venv/bin/python"), str(root / "scripts/build_visual_language_props.py"), language,
             "--scene-json", str(scene), "--out", str(props)],
            cwd=root, check=True, capture_output=True, text=True,
        )
        report = tmp_path / f"{language}.caption-report.json"
        args.extend([str(props), str(report)])
        reports.append(report)
    args.append(chrome)
    completed = subprocess.run(args, cwd=root, capture_output=True, text=True, timeout=900)  # six films measured on every frame, ~35 s each
    assert completed.returncode == 0, completed.stderr[-2000:]

    problems = []
    for report_path in reports:
        report = json.loads(report_path.read_text(encoding="utf-8"))
        assert report["declared_regions"], f"{report['language']} declares no caption region"
        assert report["measured"], f"{report['language']} measured no caption"
        for violation in report["violations"]:
            recorded = [side for side, value in violation["overflow"].items()
                        if value > 0.5 and (report["language"], side) in KNOWN_LIMITS
                        and abs(value - KNOWN_LIMITS[(report["language"], side)]) <= 1.0]
            unrecorded = [side for side, value in violation["overflow"].items() if value > 0.5 and side not in recorded]
            if unrecorded:
                problems.append(f"{report['language']} {violation['id']} frame {violation['frame']}: {violation['overflow']}")
    assert not problems, "captions drawn outside their declared region: " + "; ".join(problems)
