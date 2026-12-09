"""Turn a synthetic fixture's burst schedule into a DeclaredAlignmentDocument, refusing unless verified.

The fixture already knows its own timing. This script records that timing in the Hero-shaped contract
without claiming a model produced it: it re-hashes the encoded audio, re-derives every word interval by
onset detection, and writes nothing when the two disagree. The verification report it hashes into the
document holds the measured intervals, so a reader can re-run the same detection and get the same digest.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from datetime import UTC, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from build_alignment_fixture import TOLERANCE_US, detect_bursts, detection_window_us, verify  # noqa: E402

from clipforge.hero.declared_alignment import (  # noqa: E402
    DeclaredAlignmentDocument,
    DeclaredBeat,
    DeclaredWord,
)


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def build(
    fixture_path: Path,
    out_dir: Path,
    project_id: str,
    created_at: str,
    direction_path: Path | None = None,
) -> tuple[DeclaredAlignmentDocument, list[str]]:
    raw = fixture_path.read_bytes()
    fixture = json.loads(raw.decode("utf-8"))
    problems: list[str] = []
    audio_path = out_dir / fixture["audio"]["filename"]
    if not audio_path.exists():
        problems.append(f"the fixture names audio this directory does not hold: {audio_path}")
        return None, problems  # type: ignore[return-value]
    audio_sha = _sha256_file(audio_path)
    if audio_sha != fixture["audio"]["sha256"]:
        problems.append(f"audio sha256 {audio_sha} is not the fixture's declared {fixture['audio']['sha256']}")
    if fixture.get("is_speech") is not False or fixture.get("synthetic") is not True:
        problems.append("a declared alignment here is only for a labelled synthetic, non-speech fixture")
    problems.extend(verify(fixture, out_dir))
    if problems:
        return None, problems  # type: ignore[return-value]

    detected = detect_bursts(fixture, out_dir)
    deltas = [
        max(abs(word["output_start_us"] - onset), abs(word["output_end_us"] - offset))
        for word, (onset, offset) in zip(fixture["words"], detected)
    ]
    report = {
        "method": "onset detection on the encoded audio, 2 ms windows, threshold 0.02 RMS",
        "tolerance_us": TOLERANCE_US,
        "words": len(fixture["words"]),
        "detected_us": [list(pair) for pair in detected],
        "declared_us": [[word["output_start_us"], word["output_end_us"]] for word in fixture["words"]],
        "max_abs_delta_us": max(deltas) if deltas else None,
    }
    report_sha = hashlib.sha256(json.dumps(report, sort_keys=True, separators=(",", ":")).encode("utf-8")).hexdigest()

    if direction_path is not None:
        from clipforge.hero.fixture_direction import FixtureDirection, check_quiet_is_silent

        direction = FixtureDirection.model_validate(json.loads(direction_path.read_text(encoding="utf-8")))
        quiet_problems, quiet_notes = check_quiet_is_silent(
            direction, detected, detection_window_us(fixture["audio"]["sample_rate"])
        )
        problems.extend(quiet_problems)
        for note in quiet_notes:
            print(f"tolerated: {note}")
        if problems:
            return None, problems  # type: ignore[return-value]

    document = DeclaredAlignmentDocument(
        alignment_id=f"declared-{fixture['fixture_id']}",
        project_id=project_id,
        source_asset_id=f"{fixture['fixture_id']}:audio",
        fixture_id=fixture["fixture_id"],
        fixture_sha256=hashlib.sha256(raw).hexdigest(),
        audio_sha256=audio_sha,
        audio_duration_us=fixture["audio"]["duration_us"],
        language=fixture["language"],
        declared_basis=(
            "one tone burst per word, one pitch per beat, scheduled in "
            f"{fixture_path.name}; the intervals below are that schedule, not a model's output"
        ),
        declared_by="scripts/build_declared_alignment.py",
        verification_method=(
            "onset detection on the encoded audio, 2 ms windows, threshold 0.02 RMS, "
            f"tolerance {TOLERANCE_US} us; the measured intervals are hashed as verification_sha256"
        ),
        verification_sha256=report_sha,
        beats=[
            DeclaredBeat(beat_id=beat["beat_id"], text=beat["text"], word_ids=list(beat["word_ids"]))
            for beat in fixture["beats"]
        ],
        words=[
            DeclaredWord(
                word_id=word["word_id"],
                beat_id=word["beat_id"],
                text=word["text"],
                source_start_us=word["source_start_us"],
                source_end_us=word["source_end_us"],
                output_start_us=word["output_start_us"],
                output_end_us=word["output_end_us"],
                output_start_frame=word["output_start_frame"],
                output_end_frame_exclusive=word["output_end_frame_exclusive"],
            )
            for word in fixture["words"]
        ],
        provenance={
            "created_at": created_at,
            "created_by": "scripts/build_declared_alignment.py",
            "tool": "build_declared_alignment",
            "tool_version": "1",
            "source_asset_ids": [f"{fixture['fixture_id']}:audio"],
            "inputs_sha256": hashlib.sha256(raw).hexdigest(),
        },
    )
    return document, report  # type: ignore[return-value]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("fixture", help="path to <fixture_id>.fixture.json")
    parser.add_argument("--out-dir", default=None, help="directory holding the wav; defaults to the fixture's own")
    parser.add_argument("--project-id", default="round41-heatpump")
    parser.add_argument("--created-at", default=None)
    parser.add_argument("--direction", default=None, help="a fixture direction whose quiet intervals must be real silence")
    arguments = parser.parse_args()
    fixture_path = Path(arguments.fixture)
    out_dir = Path(arguments.out_dir) if arguments.out_dir else fixture_path.parent
    created_at = arguments.created_at or datetime.now(UTC).isoformat().replace("+00:00", "Z")
    document, report = build(
        fixture_path,
        out_dir,
        arguments.project_id,
        created_at,
        Path(arguments.direction) if arguments.direction else None,
    )
    if document is None:
        for problem in report:
            print("REFUSED:", problem)
        print("declared alignment NOT written")
        return 1
    target = out_dir / f"{document.fixture_id}.declared-alignment.json"
    target.write_text(json.dumps(document.model_dump(mode="json"), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"document {target.name}")
    print(f"words    {len(document.words)} in {len(document.beats)} beats, {document.audio_duration_us} us, not speech")
    print(f"audio    sha256 {document.audio_sha256[:16]}")
    print(f"verify   max |declared - measured| = {report['max_abs_delta_us']} us, report sha256 {document.verification_sha256[:16]}")
    print(f"document fingerprint {document.fingerprint()[:16]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
