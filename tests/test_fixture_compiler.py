"""The compiler reads the picture from the direction, and refuses the picture that reads as a slide."""

import json
from copy import deepcopy
from pathlib import Path

import pytest

from clipforge.hero.declared_alignment import DeclaredAlignmentDocument
from clipforge.hero.fixture_compiler import compile_fixture_props
from clipforge.hero.fixture_direction import FixtureDirection

ROOT = Path(__file__).resolve().parents[1]
DIRECTION = ROOT / "configs" / "fixtures" / "round41-heatpump-direction-v1.json"
SCENE = ROOT / "apps/renderer/src/languages/heatpump-scene.generated.json"
ALIGNMENT = Path("/tmp/probe/fixture41/round41-heatpump-synthetic-v1.declared-alignment.json")

pytestmark = pytest.mark.skipif(
    not ALIGNMENT.exists(), reason="the built fixture is not on this box; run scripts/build_alignment_fixture.py"
)


@pytest.fixture()
def pieces():
    direction = json.loads(DIRECTION.read_text(encoding="utf-8"))
    alignment = DeclaredAlignmentDocument.model_validate(json.loads(ALIGNMENT.read_text(encoding="utf-8")))
    base = json.loads(SCENE.read_text(encoding="utf-8"))["scene"]
    return direction, alignment, base


def _compile(direction, alignment, base):
    return compile_fixture_props(FixtureDirection.model_validate(direction), alignment, base)


def test_the_real_direction_compiles_and_the_screen_shows_numbers(pieces):
    direction, alignment, base = pieces
    props, problems = _compile(direction, alignment, base)
    assert problems == []
    assert props.scene["statements"] == [
        "3-5",
        "60%",
        "10% مقابل أكثر من 40% غاز",
        "الفيزياء محسومة والمتبقي هو الانتشار",
    ]


def test_the_punch_is_a_beat_with_no_graphic_not_a_missing_key(pieces):
    direction, alignment, base = pieces
    props, _ = _compile(direction, alignment, base)
    punch = next(beat for beat in props.beats if beat.beat_id == "B5")
    assert punch.graphic_id is None
    assert punch.display_text.startswith("الفيزياء")
    assert punch.display_mode == "sentence"


def test_the_quiet_is_carried_as_an_interval_with_its_reason(pieces):
    direction, alignment, base = pieces
    props, _ = _compile(direction, alignment, base)
    quiet = props.quiet_intervals[0]
    assert (quiet.start_us, quiet.end_us) == (16_560_000, 17_760_000)
    assert "silence" in quiet.reason


def test_the_compiler_is_deterministic(pieces):
    direction, alignment, base = pieces
    first, _ = _compile(direction, alignment, base)
    second, _ = _compile(direction, alignment, base)
    assert first.model_dump(mode="json") == second.model_dump(mode="json")
    assert first.fingerprint() == second.fingerprint()


def test_flipping_a_beat_to_its_sentence_is_refused_as_the_slide(pieces):
    """The mutation the round exists for: if the decision changes, the compiler answers."""
    direction, alignment, base = pieces
    for beat in direction["beats"]:
        if beat["beat_id"] == "B2":
            beat["display_mode"] = "sentence"
            beat["display_number"] = ""
    props, problems = _compile(direction, alignment, base)
    assert props is None
    assert any("c-display-not-sentence" in problem for problem in problems)


def test_the_same_change_compiles_when_the_direction_does_not_declare_the_constraint(pieces):
    """The rule belongs to the direction, so a direction without it may put its sentence on screen."""
    direction, alignment, base = pieces
    direction["constraints"] = [c for c in direction["constraints"] if c["constraint_id"] != "c-display-not-sentence"]
    for beat in direction["beats"]:
        if beat["beat_id"] == "B2":
            beat["display_mode"] = "sentence"
            beat["display_number"] = ""
    props, problems = _compile(direction, alignment, base)
    assert problems == []
    assert props.scene["statements"][0].startswith("والمضخات المتاحة اليوم")


def test_norway_is_drawn_alone_as_a_value_not_a_missing_node(pieces):
    direction, alignment, base = pieces
    content = json.loads((ROOT / "configs/editorial/visual-language-heatpump-v1.json").read_text())
    props, _ = compile_fixture_props(
        FixtureDirection.model_validate(direction), alignment, base, content["edges"]
    )
    norway = next(beat for beat in props.beats if beat.beat_id == "B3")
    assert norway.comparison == "none"
    assert norway.node_ids == ["norway"]
    assert norway.edge_ids == []
    pair = next(beat for beat in props.beats if beat.beat_id == "B4")
    assert pair.comparison == "pair"
    assert pair.node_ids == ["share", "pump"]
    assert pair.edge_ids == ["share.pump:measures"]


def test_a_permitted_change_to_one_beat_moves_only_that_beat(pieces):
    direction, alignment, base = pieces
    before, _ = _compile(direction, alignment, base)
    mutated = deepcopy(direction)
    for beat in mutated["beats"]:
        if beat["beat_id"] == "B2":
            beat["display_number"] = "3 إلى 5"
    after, problems = _compile(mutated, alignment, base)
    assert problems == []
    assert after.scene["statements"][0] == "3 إلى 5"
    assert after.scene["statements"][1:] == before.scene["statements"][1:]
    assert after.fingerprint() != before.fingerprint()


def test_a_quiet_that_overlaps_words_is_refused(pieces):
    direction, alignment, base = pieces
    direction["quiet_intervals"][0]["end_us"] = 20_000_000
    props, problems = _compile(direction, alignment, base)
    assert props is None
    assert any("cannot fall silent over speech" in problem for problem in problems)


def test_number_only_without_a_number_is_refused_by_the_contract(pieces):
    from pydantic import ValidationError

    direction, alignment, base = pieces
    for beat in direction["beats"]:
        if beat["beat_id"] == "B3":
            beat["display_number"] = ""
    with pytest.raises(ValidationError, match="needs the number"):
        FixtureDirection.model_validate(direction)
