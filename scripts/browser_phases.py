"""Browser validation in resumable phases.

The Chrome render test drives preparation, rendering, diagnostics and comparison
in one process, which does not fit a capped command here. This runner performs
the same phases as separate commands, resuming each one from what the previous
phase wrote to disk, so no phase sits inside the cap.

    python scripts/browser_phases.py prepare  --root /tmp/cf-phases --case text_stack_3d
    python scripts/browser_phases.py render   --root /tmp/cf-phases
    python scripts/browser_phases.py diagnose --root /tmp/cf-phases
    python scripts/browser_phases.py compare  --root /tmp/cf-phases

Nothing is skipped: a phase that cannot run reports why and exits non-zero.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts.build_card_media_fixtures import build as build_card_video
from tests.candidate_support import SOURCE_ID, segment
from tests.preview_support import mine, ready_stack, render, short_profile
from tests.test_advanced_hero import _register_asset
from tests.test_advanced_hero_chrome import (
    _PHRASE,
    _audio,
    _lavfi,
    _marker_video,
    _persist_clean_direction,
    _persist_generic_speech_review,
)
from tests.test_hero_service import CountingAligner, _hero

from clipforge.hero.advanced_backend import RemotionAdvancedRenderBackend
from clipforge.hero.advanced_service import (
    default_advanced_profile,
    plan_advanced_candidate,
    render_advanced_drafts,
)
from clipforge.hero.backend import FakeHeroRenderBackend
from clipforge.preview.backend import FakeRoughRenderBackend
from clipforge.review.hero_board import decision_context_for
from clipforge.review.service import DecisionContext, record_decision, record_hero_decision, review_board
from clipforge.storage import Database

PHRASE = _PHRASE  # the same line the Chrome test drives

NO_BROLL_CASES = {
    "kinetic_typography",
    "kinetic_typography_expressive",
    "text_stack_3d",
    "text_stack_two",
    "text_stack_pair",
    "text_stack_max",
}


def _state(root: Path) -> dict[str, str]:
    path = root / "state.json"
    return json.loads(path.read_text()) if path.is_file() else {}


def _write_state(root: Path, state: dict[str, str]) -> None:
    (root / "state.json").write_text(json.dumps(state, indent=2))


def prepare(root: Path, case: str, language: str = "en", phrase: str = PHRASE) -> int:
    """Preparation phase: the authorized stack, plan and evidence, no rendering."""
    root.mkdir(parents=True, exist_ok=True)
    media = root / "media"
    media.mkdir(exist_ok=True)
    source = media / "source.mp4"
    broll = media / "broll.mp4"
    speech = media / "speech.flac"
    effect = media / "effect.wav"
    # The pair proof needs a timeline long enough for two sequential text stacks. It runs on
    # its own fixture; the reviewed case keeps its 1.2 s line and its TimeMap untouched.
    pair = case == "text_stack_pair"
    source_seconds = "3" if pair else "2"
    speech_seconds = 1.9 if pair else 1.2
    if not source.exists():
        _lavfi(
            source,
            f"color=c=0x00aa00:s=640x360:r=30:d={source_seconds}",
            "anullsrc=r=48000:cl=stereo",
            source_seconds,
        )
        _marker_video(broll)
        _audio(speech, "flac", duration=speech_seconds)
        _audio(effect, "wav")
    # Mining caps a single candidate at the profile's hard maximum, so the pair fixture uses
    # two spoken spans on one 2.6 s timeline instead of one long span.
    segments = (
        [segment(0, 0, 1_900_000, "the whole room leaned in and stayed quiet")]
        if pair
        else [segment(0, 0, int(speech_seconds * 1_000_000), phrase)]
    )
    fixture = ready_stack(
        root / "stack",
        segments=segments,
        duration_us=3_000_000,
        proxy_bytes=source.read_bytes(),
        asr_bytes=speech.read_bytes(),
        language=language,
    )
    mine(fixture, profile=short_profile())
    render(fixture, FakeRoughRenderBackend())
    board = review_board(fixture.database, SOURCE_ID, fixture.work)
    candidate_id = str(board["candidates"][0]["candidate_id"])
    record_decision(
        database=fixture.database,
        work_root=fixture.work,
        context=DecisionContext(
            source_asset_id=str(board["source_asset_id"]),
            project_id=str(board["project_id"]),
            artifact_id=str(board["artifact_id"]),
            preview_set_id=str(board["preview_set_id"]),
            manifest_sha256=str(board["manifest_sha256"]),
            candidate_id=candidate_id,
        ),
        decision="approved",
        reviewer_id="ada",
        notes="",
    )
    aligner = CountingAligner()
    aligner.language_code = language
    aligner.locale = language if language == "ar" else "en-US"
    _hero(fixture, FakeHeroRenderBackend(), aligner)
    hero = review_board(fixture.database, SOURCE_ID, fixture.work)["hero"]
    record_hero_decision(
        database=fixture.database,
        work_root=fixture.work,
        context=decision_context_for(hero, candidate_id),
        decision="approved",
        reviewer_id="ada",
        notes="",
    )
    _register_asset(fixture, "broll-1", "graphic", broll.read_bytes())
    _register_asset(fixture, "sfx-1", "audio", effect.read_bytes())
    card_assets: tuple[str, str] | None = None
    if case == "sticky_grid_two_cards":
        media = broll.parent / "cards"
        card_a = build_card_video(media, "card-a", (170, 20, 20), right=False)
        card_b = build_card_video(media, "card-b", (20, 40, 170), right=True)
        _register_asset(fixture, "card-a", "graphic", card_a.read_bytes())
        _register_asset(fixture, "card-b", "graphic", card_b.read_bytes())
        card_assets = ("card-a", "card-b")
    _persist_clean_direction(
        fixture,
        candidate_id,
        "broll-1",
        "sfx-1",
        "text_stack_3d"
        if case in {"text_stack_two", "text_stack_pair", "text_stack_max"}
        else ("sticky_grid" if card_assets else case),
        card_assets=card_assets,
        second_stack=case in {"text_stack_two", "text_stack_pair"},
        max_stack=case == "text_stack_max",
    )
    _persist_generic_speech_review(fixture, candidate_id)
    plan = plan_advanced_candidate(
        database=fixture.database,
        source_asset_id=SOURCE_ID,
        candidate_id=candidate_id,
        work_root=fixture.work,
        broll_asset_ids=[] if case in NO_BROLL_CASES else ["broll-1"],
        sfx_asset_ids=["sfx-1"],
        profile=default_advanced_profile(),
    )
    state = {
        "case": case,
        "language": language,
        "database": str(fixture.database.path),
        "work": str(fixture.work),
        "candidate_id": candidate_id,
        "graphics": json.dumps([g.template for g in (plan.motion_graphics or [])]),
        "broll_assets": json.dumps(
            sorted({str(getattr(event, "asset_id", "") or "") for event in (plan.broll or [])})
        ),
        "card_assets": json.dumps(
            sorted(
                {
                    str(card.asset_id)
                    for graphic in (plan.motion_graphics or [])
                    for card in (graphic.asset_cards or [])
                }
            )
        ),
        "graphic_boxes": json.dumps(
            [
                {"template": g.template, "left": g.x, "top": g.y, "width": g.width, "height": g.height}
                for g in (plan.motion_graphics or [])
            ]
        ),
        "graphic_interval_frames": json.dumps(
            sorted(
                {
                    round((g.interval.output_start_us or 0) * 30 / 1_000_000)
                    for g in (plan.motion_graphics or [])
                }
                | {
                    round((g.interval.output_end_us or 0) * 30 / 1_000_000)
                    for g in (plan.motion_graphics or [])
                }
            )
        ),
    }
    _write_state(root, state)
    print(f"prepared {case}: candidate {candidate_id} in {root}")
    return 0


def render_phase(root: Path) -> int:
    """Rendering phase: the authorized advanced render, resumed if already staged."""
    state = _state(root)
    if not state:
        print("no prepared state; run the prepare phase first", file=sys.stderr)
        return 2
    result = render_advanced_drafts(
        database=Database(Path(state["database"])),
        source_asset_id=SOURCE_ID,
        work_root=Path(state["work"]),
        profile=default_advanced_profile(),
        backend=RemotionAdvancedRenderBackend(),
    )
    state["advanced_set_id"] = str(result.advanced_set_id)
    state["manifest"] = str(result.manifest_path)
    _write_state(root, state)
    print(f"render status={result.status} set={result.advanced_set_id} seconds={result.runtime_seconds:.1f}")
    return 0 if result.status in {"rendered", "cached"} else 1


def diagnose(root: Path) -> int:
    """Diagnostics phase: measure the rendered frames that carry the evidence."""
    state = _state(root)
    manifest = Path(state.get("manifest", ""))
    if not manifest.is_file():
        print("no rendered manifest; run the render phase first", file=sys.stderr)
        return 2
    decoded = sorted(manifest.parent.rglob("viewer-evidence/decoded/frame-*.png"))
    if not decoded:
        print("no decoded frames in the rendered evidence", file=sys.stderr)
        return 1
    from PIL import Image

    boxes = json.loads(state.get("graphic_boxes", "[]"))
    frames: dict[str, dict[str, int]] = {}
    for path in decoded:
        frame = int(path.stem.split("-")[1])
        image = Image.open(path).convert("RGB")
        pixels = image.load()
        width, height = image.size
        ink = 0
        for box in boxes:
            left = int(box["left"] or 0)
            top = int(box["top"] or 0)
            for y in range(top, min(top + int(box["height"] or 0), height), 2):
                for x in range(left, min(left + int(box["width"] or 0), width), 2):
                    red, green, blue = pixels[x, y]
                    if red + green + blue > 240 and not (red < 80 and green > 120 and blue < 80):
                        ink += 1
        frames[str(frame)] = {"ink": ink}
    (root / "diagnostics.json").write_text(json.dumps({"frames": frames}, indent=2))
    print(f"diagnosed {len(frames)} frames")
    return 0


def compare(root: Path) -> int:
    """Comparison phase: the diagnostics against the interval contract."""
    diagnostics = root / "diagnostics.json"
    if not diagnostics.is_file():
        print("no diagnostics; run the diagnose phase first", file=sys.stderr)
        return 2
    frames = json.loads(diagnostics.read_text())["frames"]
    interval = json.loads(_state(root).get("graphic_interval_frames", "[0, 0]"))
    start, end = interval[0], interval[-1]
    present = sorted(int(f) for f, value in frames.items() if value["ink"] > 0)
    absent = sorted(int(f) for f, value in frames.items() if value["ink"] == 0)
    inside = [f for f in present if start <= f < end]
    outside = [f for f in absent if not start <= f < end]
    report = {
        "interval_frames": [start, end],
        "frames_with_graphic": present,
        "frames_without_graphic": absent,
        "inside_interval_with_graphic": inside,
        "outside_interval_without_graphic": outside,
        # The interval includes the entrance and exit ramps, so a frame at the
        # very start or end can be legitimately empty; what the contract requires
        # is that the graphic paints inside the interval and never outside it.
        "half_open_interval_honoured": bool(inside)
        and len(outside) == len([f for f in frames if not start <= int(f) < end]),
    }
    (root / "comparison.json").write_text(json.dumps(report, indent=2))
    print(json.dumps(report))
    return 0 if report["half_open_interval_honoured"] else 1


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("phase", choices=["prepare", "render", "diagnose", "compare"])
    parser.add_argument("--root", required=True, type=Path)
    parser.add_argument("--case", default="text_stack_3d")
    parser.add_argument("--language", default="en")
    parser.add_argument("--phrase", default=PHRASE)
    args = parser.parse_args()
    if args.phase == "prepare":
        return prepare(args.root, args.case, args.language, args.phrase)
    if args.phase == "render":
        return render_phase(args.root)
    if args.phase == "diagnose":
        return diagnose(args.root)
    return compare(args.root)


if __name__ == "__main__":
    raise SystemExit(main())
