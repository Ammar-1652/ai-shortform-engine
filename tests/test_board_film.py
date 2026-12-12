"""The board film's three artifacts: authorization, receipt and the four-number sensitivity test.

These tests use only the standard library and small synthetic frames, so they run without a browser or a
rendered film. The pixel path is exercised on bytes the test builds itself; the refusals are exercised on
files the test writes.
"""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from clipforge.hero.board_film import (
    BoardFilmError,
    SensitivityError,
    authorize_board_film,
    build_receipt,
    expected_frames,
    four_numbers,
    frames_from_verification,
    require_measured,
)
from clipforge.hero.content_binding import ContentBindingError, require_current_binding, sha256_file
from clipforge.hero.statuses import STATUS_NAMES


def frame(width: int, height: int, fill: int = 0) -> bytearray:
    return bytearray([fill] * (width * height * 4))


def test_the_four_numbers_land_where_the_decision_map_says():
    width, height = 4, 2
    a = [bytes(frame(width, height, 0)) for _ in range(3)]
    b = [bytearray(item) for item in a]
    # frame 1: one pixel inside the lane changes. frame 2: one pixel outside the lane changes.
    inside = (1 * width + 1) * 4
    outside = (0 * width + 3) * 4
    b[1][inside] = 255
    b[2][outside] = 255
    report = four_numbers(
        [bytes(item) for item in a],
        [bytes(item) for item in b],
        width=width,
        height=height,
        lane=(0, 0, 2, 2),
        window_start=1,
    )
    assert report["A_frames_before_start"] == 0
    assert report["B_frames_from_start"] == 2
    assert report["B_frames_from_start_total"] == 2
    assert report["D_pixels_inside_lane"] == 1
    assert report["C_pixels_outside_lane"] == 1


def test_a_change_before_the_window_is_refused():
    width, height = 2, 1
    a = [bytes(frame(width, height, 0)) for _ in range(2)]
    b = [bytearray(item) for item in a]
    b[0][0] = 9
    report = four_numbers(
        [bytes(item) for item in a], [bytes(item) for item in b], width=width, height=height, lane=(0, 0, 2, 1), window_start=1
    )
    assert report["A_frames_before_start"] == 1
    with pytest.raises(SensitivityError):
        require_measured(report)


def test_an_unchanged_film_is_not_a_real_decision():
    width, height = 2, 1
    a = [bytes(frame(width, height, 0)) for _ in range(2)]
    report = four_numbers(a, a, width=width, height=height, lane=(0, 0, 2, 1), window_start=0)
    with pytest.raises(SensitivityError):
        require_measured(report)


def test_a_stale_content_binding_is_refused(tmp_path: Path):
    content = tmp_path / "content.json"
    content.write_text('{"scene_id": "x"}', encoding="utf-8")
    direction = {"direction_id": "d", "content_set_sha256": "0" * 64}
    with pytest.raises(ContentBindingError) as refusal:
        require_current_binding(direction, content)
    assert "0" * 16 in str(refusal.value) and sha256_file(content)[:16] in str(refusal.value)


def test_a_current_binding_passes(tmp_path: Path):
    content = tmp_path / "content.json"
    content.write_text('{"scene_id": "x"}', encoding="utf-8")
    direction = {"direction_id": "d", "content_set_sha256": sha256_file(content)}
    assert require_current_binding(direction, content) == sha256_file(content)


def test_a_beat_without_a_window_cannot_be_authorized():
    with pytest.raises(BoardFilmError):
        expected_frames({"direction_id": "d", "beats": [{"beat_id": "b1", "min_frames": None}]})


def test_the_authorization_refuses_props_of_another_length(tmp_path: Path):
    content = tmp_path / "content.json"
    content.write_text("{}", encoding="utf-8")
    direction = tmp_path / "direction.json"
    direction.write_text(
        json.dumps(
            {
                "direction_id": "d",
                "content_set_id": "c",
                "content_set_sha256": sha256_file(content),
                "beats": [{"beat_id": "b1", "min_frames": 100}],
            }
        ),
        encoding="utf-8",
    )
    with pytest.raises(BoardFilmError):
        authorize_board_film(
            direction_path=direction,
            content_path=content,
            props={"durationInFrames": 99},
            commit_sha="a" * 40,
            tree_sha="b" * 40,
            issued_at="now",
        )


def test_the_authorization_binds_what_the_render_depends_on(tmp_path: Path):
    content = tmp_path / "content.json"
    content.write_text("{}", encoding="utf-8")
    direction = tmp_path / "direction.json"
    direction.write_text(
        json.dumps(
            {
                "direction_id": "d",
                "content_set_id": "c",
                "content_set_sha256": sha256_file(content),
                "beats": [{"beat_id": "b1", "min_frames": 60}, {"beat_id": "b2", "min_frames": 40}],
            }
        ),
        encoding="utf-8",
    )
    authorization = authorize_board_film(
        direction_path=direction,
        content_path=content,
        props={"durationInFrames": 100},
        commit_sha="a" * 40,
        tree_sha="b" * 40,
        issued_at="now",
    )
    assert authorization.expected_frames == 100
    assert authorization.direction_sha256 == sha256_file(direction)
    assert authorization.content_set_sha256 == sha256_file(content)
    assert authorization.props_fingerprint


def test_the_receipt_reads_the_frame_count_from_the_verifiers_wording():
    # verify_board_film.py writes the path first: "/tmp/film.mp4 378 frames at 396x704". The first
    # version of the receipt read the detail's first token, which is the path, and died on it.
    report = {
        "verdict": "pass",
        "checks": [
            {"check": "film present", "passed": True, "detail": "/tmp/heatpump-whiteboard.mp4 378 frames at 396x704"},
            {"check": "frame count", "passed": True, "detail": "film has 378, direction asks 378"},
        ],
    }
    assert frames_from_verification(report) == 378
    # A report whose sentence carries no number yields None, not a number borrowed from a neighbour.
    assert frames_from_verification({"checks": [{"check": "film present", "detail": "/tmp/x.mp4"}]}) is None


def test_a_receipt_refuses_a_claimed_status_without_evidence():
    authorization = authorize_board_film.__annotations__  # the receipt does not need a real one here
    statuses = {name: (False, "refused") for name in STATUS_NAMES}
    statuses["rendered"] = (True, " ")
    with pytest.raises(BoardFilmError):
        build_receipt(
            receipt_id="r",
            authorization=type("A", (), {"props_fingerprint": "p", "direction_id": "d", "commit_sha": "c", "tree_sha": "t"})(),
            statuses=statuses,
            film_path=None,
            film_absent_reason="not here",
        )


def test_a_receipt_never_claims_rendered_without_the_film():
    statuses = {name: (False, "refused") for name in STATUS_NAMES}
    statuses["rendered"] = (True, "the film exists")
    with pytest.raises(BoardFilmError):
        build_receipt(
            receipt_id="r",
            authorization=type("A", (), {"props_fingerprint": "p", "direction_id": "d", "commit_sha": "c", "tree_sha": "t"})(),
            statuses=statuses,
            film_path=Path("/tmp/definitely-not-a-film.mp4"),
            film_absent_reason=None,
        )


def test_a_receipt_with_no_film_says_why_and_carries_no_hash():
    statuses = {name: (False, "refused: nothing measured") for name in STATUS_NAMES}
    receipt = build_receipt(
        receipt_id="r",
        authorization=type("A", (), {"props_fingerprint": "p", "direction_id": "d", "commit_sha": "c", "tree_sha": "t"})(),
        statuses=statuses,
        film_path=None,
        film_absent_reason="rendered on the build box",
    )
    assert receipt.film_sha256 is None
    assert receipt.film_absent_reason
    assert set(receipt.statuses) == set(STATUS_NAMES)
