"""Every visual-language layout holds its caption inside the region it declares.

The measurement comes from the mounted composition in the browser: each caption's drawn box
against the region named in the props. The caption that broke this was the longest content set
we have (three Arabic statements of three lines each), which is why the fixture here is the
spacing set and not the shorter GPS one.
"""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

from clipforge.paths import find_repo_root

pytestmark = pytest.mark.preview

LANGUAGES = ("swiss-motion", "whiteboard", "iso-infographic", "dark-keynote", "blueprint", "pictogram-motion")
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
    scene = root / "apps/renderer/src/languages/spacing-scene.generated.json"
    assert scene.is_file(), "the spacing scene artifact is missing; run generate_visual_language_scene.py"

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
    completed = subprocess.run(args, cwd=root, capture_output=True, text=True, timeout=300)
    assert completed.returncode == 0, completed.stderr[-2000:]

    problems = []
    for report_path in reports:
        report = json.loads(report_path.read_text(encoding="utf-8"))
        assert report["declared_regions"], f"{report['language']} declares no caption region"
        assert report["measured"], f"{report['language']} measured no caption"
        for violation in report["violations"]:
            problems.append(f"{report['language']} {violation['id']} frame {violation['frame']}: {violation['overflow']}")
    assert not problems, "captions drawn outside their declared region: " + "; ".join(problems)
