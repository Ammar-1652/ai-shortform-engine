"""The five forced-only sites stay forced-only, and the type is the first lock in front of them.

Two separate protections are exercised here. The schema cannot hold a non-forced word inside a
ForcedAlignmentDocument, so a declared timing cannot be parsed into the pipeline at all. And each gate
that re-checks the words refuses a declared word when one is planted past the schema, which is what
would happen if a caller ever handed a duck-typed object to a function annotated with the document type.
"""

import re
from pathlib import Path

import pytest
from pydantic import ValidationError

from clipforge.errors import MediaError
from clipforge.hero.advanced_build import _require_forced
from clipforge.hero.captions import hero_caption_pieces, validate_caption_word_coverage
from clipforge.schemas.hero import AlignedWord, ForcedAlignmentDocument

ROOT = Path(__file__).resolve().parents[1]
# Every place in the package that decides whether a timing may be used, by file and line.
SITES = {
    # Pinned by the text of the site, not by its line number. Two commits today moved a line
    # number by adding an import above it, and a pin that fails for a reason unrelated to the
    # change teaches the next person to bump the number without reading it - which is the same
    # silence this file exists to prevent, one level up.
    ("src/clipforge/hero/advanced_build.py", 'if any(word.alignment_quality != "forced" for word in alignment.words):'),
    ("src/clipforge/hero/advanced_service.py", 'if any(word.alignment_quality != "forced" for word in alignment.words):'),
    ("src/clipforge/hero/service.py", 'if any(word.alignment_quality != "forced" for word in alignment.words):'),
    ("src/clipforge/hero/integrity.py", 'if any(word.alignment_quality != "forced" for word in alignment.words):'),
    ("src/clipforge/hero/captions.py", 'if any(word.alignment_quality != "forced" for word in expected):'),
    ("src/clipforge/hero/captions.py", 'if any(word.alignment_quality != "forced" for word in words):'),
}


def _declared_word() -> AlignedWord:
    """A word carrying a declared timing, built past validation on purpose."""
    word = AlignedWord.model_construct(
        word_id="b1-w00",
        candidate_id="candidate-1",
        text="المضخة",
        source_start_us=0,
        source_end_us=320_000,
        output_start_us=0,
        output_end_us=320_000,
        output_start_frame=0,
        output_end_frame_exclusive=10,
        alignment_quality="declared_known",
        verification_status="unverified",
        segment_index=-1,
        source_word_ids=[],
    )
    return word


def test_the_schema_cannot_hold_a_declared_word_inside_a_forced_document():
    with pytest.raises(ValidationError):
        AlignedWord(
            word_id="b1-w00",
            candidate_id="candidate-1",
            text="المضخة",
            source_start_us=0,
            source_end_us=320_000,
            output_start_us=0,
            output_end_us=320_000,
            output_start_frame=0,
            output_end_frame_exclusive=10,
            alignment_quality="declared_known",
        )


def test_the_advanced_plan_refuses_a_declared_word_planted_past_the_schema():
    class _Alignment:
        words = [_declared_word()]

    with pytest.raises(MediaError, match="provisional timing"):
        _require_forced(_Alignment())


def test_caption_coverage_refuses_a_declared_word():
    with pytest.raises(MediaError, match="provisional alignment"):
        validate_caption_word_coverage([_declared_word()], [])


def test_caption_grouping_refuses_a_declared_word():
    with pytest.raises(MediaError, match="not forced"):
        hero_caption_pieces([_declared_word()])


# Every line in the package that reads a word's alignment quality or an artifact's alignment kind, by
# file and by the line's own text, with what it does with it. A line that is not on this list fails the
# scan by existing: the bug this guards against is the seventh reader someone adds next month, not the
# six that are here today. Line numbers are deliberately not used, so an unrelated edit above a reader
# does not silently re-point its entry at a different line.
READERS: dict[tuple[str, str], str] = {
    # Refusing sites: a declared timing may not pass.
    ("src/clipforge/hero/advanced_build.py", 'if any(word.alignment_quality != "forced" for word in alignment.words):'): "refuse",
    ("src/clipforge/hero/advanced_service.py", 'if any(word.alignment_quality != "forced" for word in alignment.words):'): "refuse",
    ("src/clipforge/hero/service.py", 'if any(word.alignment_quality != "forced" for word in alignment.words):'): "refuse",
    ("src/clipforge/hero/integrity.py", 'if any(word.alignment_quality != "forced" for word in alignment.words):'): "refuse",
    ("src/clipforge/hero/captions.py", 'if any(word.alignment_quality != "forced" for word in expected):'): "refuse",
    ("src/clipforge/hero/captions.py", 'if any(word.alignment_quality != "forced" for word in words):'): "refuse",
    ("src/clipforge/hero/backend.py", 'if rendered.get("alignment_quality") != "forced":'): "refuse",
    ("src/clipforge/hero/service.py", 'return any(not isinstance(word, dict) or word.get("alignment_quality") != "forced" for word in words)'): "refuse",
    # Producers: they write the value rather than judge it.
    ("src/clipforge/hero/service.py", '"alignment_quality": "forced",'): "produce",
    ("src/clipforge/review/hero_board.py", '"alignment_quality": "forced",'): "produce",
    # Displays: a human-facing label, not a decision.
    ("src/clipforge/hero/show.py", '"alignment_quality: forced",'): "display",
    ("src/clipforge/cli/hero_cmd.py", 'typer.echo("alignment_quality: forced")'): "display",
    # Schemas: the type is the first lock, and the declared type is where declared words are legal.
    ("src/clipforge/schemas/hero.py", 'alignment_quality: Literal["forced"] = "forced"'): "schema",
    ("src/clipforge/hero/declared_alignment.py", 'alignment_quality: Literal["declared_known"] = "declared_known"'): "schema",
    # A receipt is the one place the declared kind is allowed to be named as a value, and the Literal
    # is the lock: a receipt for a forced alignment cannot be typed at all. It reads the kind to state
    # it, not to decide whether a timing may be used, which is the compiler's gate upstream.
    ("src/clipforge/hero/fixture_receipt.py", 'alignment_kind: Literal["declared_known"]'): "schema",
    # Analytics: records what it read, decides nothing.
    ("src/clipforge/analytics/service.py", '"alignment_quality": extracted.alignment_quality,'): "record",
    ("src/clipforge/analytics/features.py", "alignment_quality: str | None = None"): "record",
    ("src/clipforge/analytics/features.py", 'alignment_quality=_text(document, "alignment_quality") or _text(document, "transcript_timing_quality"),'): "record",
    ("src/clipforge/schemas/analytics.py", "alignment_quality: str | None = None"): "record",
}

SCAN = re.compile(r"alignment_quality|alignment_kind")


def _scan() -> set[tuple[str, str]]:
    found: set[tuple[str, str]] = set()
    for path in sorted((ROOT / "src" / "clipforge").rglob("*.py")):
        relative = path.relative_to(ROOT).as_posix()
        for line in path.read_text(encoding="utf-8").splitlines():
            if SCAN.search(line):
                found.add((relative, line.strip()))
    return found


def test_every_reader_of_alignment_quality_is_a_known_refusing_site():
    """A new reader that does not refuse must fail this test by existing, not by being noticed."""
    unknown = sorted(_scan() - set(READERS))
    assert not unknown, (
        "these lines read alignment_quality or alignment_kind and are not on the refusing list; "
        "classify each one and, if it decides whether a timing may be used, make it refuse:\n"
        + "\n".join(f"  {path}: {line}" for path, line in unknown)
    )


def test_the_reader_list_has_no_stale_entries():
    stale = sorted(set(READERS) - _scan())
    assert not stale, "these entries name lines that no longer exist:\n" + "\n".join(
        f"  {path}: {line}" for path, line in stale
    )


def test_no_refusing_site_admits_a_declared_timing():
    for (path, line), category in READERS.items():
        if category != "refuse":
            continue
        assert "declared_known" not in line, f"{path}: a refusing site admits declared_known: {line}"
        assert "forced" in line, f"{path}: a refusing site no longer compares against forced: {line}"


def test_the_six_sites_the_table_names_are_all_refusing_sites():
    named = {(path, line) for (path, line), category in READERS.items() if category == "refuse"}
    assert len(named) >= len(SITES)
    for path, text in SITES:
        lines = [line.strip() for line in (ROOT / path).read_text(encoding="utf-8").splitlines()]
        assert text in lines, f"{path}: no line reads {text!r} any more, so the site has moved or changed"
        assert (path, text) in named, f"{path}: {text!r} is no longer a refusing site"


def test_a_forced_alignment_document_still_parses():
    """The lock must not be so tight that the real path stops working."""
    payload = {
        "alignment_id": "alignment-1",
        "project_id": "project-1",
        "source_asset_id": "source-1",
        "candidate_id": "candidate-1",
        "transcript_id": "transcript-1",
        "transcript_sha256": "a" * 64,
        "asr_audio_sha256": "b" * 64,
        "time_map_sha256": "c" * 64,
        "review_id": "review-1",
        "review_digest": "d" * 64,
        "rough_preview_artifact_id": "rough-1",
        "model_name": "facebook/wav2vec2-base-960h",
        "whisperx_version": "3.3.1",
        "device": "cpu",
        "config_sha256": "e" * 64,
        "words": [
            {
                "word_id": "w1",
                "candidate_id": "candidate-1",
                "text": "hello",
                "source_start_us": 0,
                "source_end_us": 300_000,
                "output_start_us": 0,
                "output_end_us": 300_000,
                "output_start_frame": 0,
                "output_end_frame_exclusive": 9,
            }
        ],
        "provenance": {
            "created_at": "2026-12-09T12:00:00Z",
            "created_by": "test",
            "tool": "test",
            "tool_version": "1",
            "source_asset_ids": ["source-1"],
        },
    }
    document = ForcedAlignmentDocument.model_validate(payload)
    assert document.words[0].alignment_quality == "forced"
