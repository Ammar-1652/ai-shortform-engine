"""The render refuses props that are not the scene the repo generated.

Stale props are how a film gets rendered with no objects in it: the props were built before the
scene changed, and nothing noticed. These cases pin the refusal, not the render.
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import pytest

from clipforge.paths import find_repo_root

ROOT = find_repo_root()
SCRIPT = ROOT / "apps/renderer/scripts/render-visual-language-video.mjs"
SCENE = ROOT / "apps/renderer/src/languages/demo-scene.generated.json"


def _run(tmp_path: Path, props: dict) -> subprocess.CompletedProcess[str]:
    props_path = tmp_path / "props.json"
    props_path.write_text(json.dumps(props, ensure_ascii=False), encoding="utf-8")
    return subprocess.run(
        ["node", str(SCRIPT), str(props_path), str(tmp_path / "out"), "/opt/google/chrome/google-chrome"],
        capture_output=True,
        text=True,
        timeout=120,
        cwd=ROOT,
    )


def _props(**overrides: object) -> dict:
    artifact = json.loads(SCENE.read_text(encoding="utf-8"))
    props = {
        "language": "blueprint",
        "beatFrames": 19,
        "showGrid": True,
        "captionRegions": [],
        "scene": artifact["scene"],
        "scene_sha256": artifact["scene_sha256"],
    }
    props.update(overrides)
    return props


def test_props_without_a_scene_digest_are_refused(tmp_path: Path) -> None:
    props = _props()
    del props["scene_sha256"]
    result = _run(tmp_path, props)
    assert result.returncode != 0
    assert "scene_sha256" in result.stderr


def test_props_whose_scene_is_not_the_generated_scene_are_refused(tmp_path: Path) -> None:
    props = _props()
    props["scene"] = {**props["scene"], "title": "a different scene entirely"}
    result = _run(tmp_path, props)
    assert result.returncode != 0
    assert "matches no generated scene" in result.stderr


def test_props_whose_digest_is_not_the_generated_digest_are_refused(tmp_path: Path) -> None:
    props = _props(scene_sha256="0" * 64)
    result = _run(tmp_path, props)
    assert result.returncode != 0
    assert "matches no generated scene" in result.stderr
