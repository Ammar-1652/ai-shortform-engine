"""The motion rule, against the films it was written for and the two ways a film tries to pass without moving.

Negative cases, each of which must fail:
  - the pre-fix blueprint cut, 904 frames, whose sheet stops changing at frame 76 and is byte-identical
    for 827 frames after it. This is the film the rule exists for, and the number is measured, not
    arithmetic: the 730 that was first quoted for it was arithmetic on the wrong artifact;
  - a frozen tail relabelled as a declared hold. The 90-frame cap applies to declared holds, so a
    direction cannot buy a longer pause by declaring one;
  - a declared hold that drifts by a single frame.
Positive cases:
  - the 688 cut, whose sheet draws under every statement;
  - the 848 cut, which is not the film that was still: it draws per statement and its longest run is 8
    frames. It is kept here so the naming mistake that first stood in for a negative case stays visible.

The fixtures are sheet-region hashes of films rendered from source stills at 390, with their provenance
in the file. The rule itself is clipforge.hero.motion_rule, which judges both the board path and the
visual-language path.
"""
import json
from pathlib import Path

import pytest

from clipforge.hero import motion_rule

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "motion"


def load(name: str) -> dict:
    return json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8"))


def hashes_of(fixture: dict) -> dict[int, str]:
    """The fixture's run-length encoded hashes, back as one hash per frame."""
    hashes: dict[int, str] = {}
    frame = 0
    for token, count in fixture["runs"]:
        for _ in range(count):
            hashes[frame] = token
            frame += 1
    assert frame == fixture["frames"]
    return hashes


def film(name: str) -> tuple[dict[int, str], list[tuple[int, int]], list[tuple[int, int]]]:
    fixture = load(name)
    draws = [tuple(pair) for pair in fixture.get("draws", [])]
    holds = [tuple(pair) for pair in fixture.get("holds", [])]
    return hashes_of(fixture), draws, holds


def synthetic(runs: list[tuple[str, int]]) -> dict[int, str]:
    hashes: dict[int, str] = {}
    frame = 0
    for token, count in runs:
        for _ in range(count):
            hashes[frame] = token
            frame += 1
    return hashes


def test_the_904_cut_fails_on_its_827_frame_freeze():
    hashes, draws, holds = film("blueprint-904-prefix")
    result = motion_rule.judge(hashes, draws, holds)
    assert result["longest_static_run"] == 827
    assert result["longest_static_run_ends"] == 903
    assert result["violations"], "the film the rule exists for passed it"
    assert "827 consecutive frames" in result["violations"][-1]
    assert result["moving_share"] < 0.10


def test_the_848_cut_passes_at_a_maximum_run_of_eight():
    hashes, draws, holds = film("blueprint-848")
    result = motion_rule.judge(hashes, draws, holds)
    assert result["violations"] == []
    assert result["longest_static_run"] == 8


def test_the_688_cut_passes():
    hashes, draws, holds = film("blueprint-688")
    result = motion_rule.judge(hashes, draws, holds)
    assert result["violations"] == []
    assert result["longest_static_run"] <= motion_rule.MAX_STATIC_RUN


def test_a_frozen_tail_relabelled_as_a_hold_fails():
    """300 frames that draw for 40 and then do not change, with the freeze declared as a hold."""
    hashes = synthetic([(f"draw-{i}", 1) for i in range(40)] + [("settled", 260)])
    result = motion_rule.judge(hashes, draws=[(0, 40)], holds=[(40, 300)])
    # The stretch is 260 frames; the run counts the pairs inside it, so it reads 259.
    assert result["longest_static_run"] == 259
    assert any("259 consecutive frames" in violation for violation in result["violations"])
    assert not any("declared hold" in violation for violation in result["violations"]), (
        "the hold was byte-identical, so the byte-identical clause is not what catches this"
    )


def test_a_hold_that_drifts_by_one_frame_fails():
    hashes = synthetic([(f"draw-{i}", 1) for i in range(20)] + [("settled", 30)]
                       + [("drifted", 1)] + [("settled", 49)])
    result = motion_rule.judge(hashes, draws=[(0, 20)], holds=[(20, 100)])
    assert any("2 distinct frames inside a declared hold" in violation for violation in result["violations"])


def test_a_stalled_draw_fails():
    hashes = synthetic([(f"draw-{i}", 1) for i in range(10)] + [("stalled", 5)]
                       + [(f"draw-{i}", 1) for i in range(10, 30)] + [("settled", 70)])
    result = motion_rule.judge(hashes, draws=[(0, 35)], holds=[(35, 105)])
    assert any("inside a declared draw" in violation for violation in result["violations"])


def test_the_moving_share_is_reported_and_not_gated():
    """A paced film: one frame of movement every 90, so a share floor would fail it and this rule does not."""
    runs = []
    for index in range(10):
        runs.append((f"moved-{index}", 1))
        runs.append((f"held-{index}", 89))
    hashes = synthetic(runs)
    result = motion_rule.judge(hashes, draws=[(index * 90, index * 90 + 1) for index in range(10)], holds=[])
    assert result["violations"] == []
    assert result["moving_share"] < 0.05, "the share is reported and this film's is tiny"


@pytest.mark.parametrize("name", ["blueprint-904-prefix", "blueprint-848", "blueprint-688"])
def test_every_fixture_declares_where_its_frames_came_from(name):
    fixture = load(name)
    assert fixture["frames"] == sum(count for _, count in fixture["runs"])
    assert fixture["width"] == 390
    assert fixture["source"] and fixture["commit"] and fixture["region"]
