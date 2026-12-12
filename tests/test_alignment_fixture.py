"""The synthetic fixture's timing must be re-derivable from its own audio, and the check must bite."""

import importlib.util
import json
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "build_alignment_fixture.py"
SPEC = Path(__file__).resolve().parents[1] / "configs" / "fixtures" / "round41-heatpump-synthetic-v1.json"


def _module():
    spec = importlib.util.spec_from_file_location("build_alignment_fixture", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


@pytest.fixture()
def built(tmp_path):
    module = _module()
    spec = json.loads(SPEC.read_text(encoding="utf-8"))
    spec["beats"] = spec["beats"][:2]
    fixture = module.build(spec, tmp_path)
    return module, fixture, tmp_path


def test_the_declared_table_matches_the_audio(built):
    module, fixture, out_dir = built
    assert module.verify(fixture, out_dir) == []


def test_a_shifted_word_is_refused_with_the_word_named(built):
    module, fixture, out_dir = built
    fixture["words"][3]["output_start_us"] += 50_000
    problems = module.verify(fixture, out_dir)
    assert problems
    assert fixture["words"][3]["word_id"] in problems[0]


def test_a_dropped_word_is_refused(built):
    module, fixture, out_dir = built
    fixture["words"].pop()
    problems = module.verify(fixture, out_dir)
    assert any("bursts" in problem for problem in problems)
