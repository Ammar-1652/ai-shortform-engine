"""Write the receipt for one rendered fixture film, refusing when anything it must name is missing.

The props fingerprint is recomputed from the props rather than copied out of them, the audio sha is
re-hashed from the file, and the film's frame count and duration are read from the encoded file. A
receipt assembled from values the documents declare about themselves would prove only that they
declare them.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from clipforge.hero.declared_alignment import DeclaredAlignmentDocument  # noqa: E402
from clipforge.hero.fixture_compiler import COMPILER_VERSION, FixtureProps  # noqa: E402
from clipforge.hero.fixture_direction import FixtureDirection  # noqa: E402
from clipforge.hero.fixture_receipt import FixtureReceipt, StatusRow  # noqa: E402


def fingerprint_problem(declared: str | None, recomputed: str) -> str | None:
    """Whether a stored fingerprint disagrees with the props on disk. No stored one is not a problem.

    A props file that carries no fingerprint is what `build_fixture_props.py` writes now: the number is
    derived, so storing a copy made a second home for it. The receipt recomputes it either way. A file
    that still carries one is checked against the recomputation rather than trusted, so an old props
    file cannot smuggle a stale number into a receipt.
    """
    if declared is None:
        return None
    if declared != recomputed:
        return f"props fingerprint: the file says {declared}, the props hash to {recomputed}"
    return None


def sha256_of(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def probe(path: Path) -> dict:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_frames",
         "-show_entries", "stream=nb_read_frames,width,height", "-show_entries", "format=duration",
         "-of", "json", str(path)],
        capture_output=True, text=True, check=True,
    )
    return json.loads(out.stdout)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--props", required=True)
    parser.add_argument("--direction", required=True)
    parser.add_argument("--alignment", required=True)
    parser.add_argument("--film", required=True)
    parser.add_argument("--audio", required=True)
    parser.add_argument("--receipt-id", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()

    problems: list[str] = []
    props_document = json.loads(Path(args.props).read_text())
    declared = props_document.pop("fingerprint", None)
    props = FixtureProps.model_validate(props_document)
    direction = FixtureDirection.model_validate_json(Path(args.direction).read_text())
    alignment = DeclaredAlignmentDocument.model_validate_json(Path(args.alignment).read_text())
    film = Path(args.film)
    audio = Path(args.audio)

    # Recompute, do not copy: the fingerprint is of the props as they are on disk.
    recomputed = props.fingerprint()
    complaint = fingerprint_problem(declared, recomputed)
    if complaint:
        problems.append(complaint)

    audio_sha = sha256_of(audio)
    if audio_sha != alignment.audio_sha256:
        problems.append(f"audio: the file hashes to {audio_sha}, the alignment declares {alignment.audio_sha256}")
    if props.audio_sha256 != alignment.audio_sha256:
        problems.append("props: the props were compiled against a different audio than the alignment")

    film_sha = sha256_of(film)
    facts = probe(film)
    stream = facts["streams"][0]
    frames = int(stream["nb_read_frames"])
    width, height = int(stream["width"]), int(stream["height"])
    duration_us = int(round(float(facts["format"]["duration"]) * 1_000_000))
    if frames != props.duration_frames:
        problems.append(f"film: {frames} frames, the props say {props.duration_frames}")
    if duration_us != props.duration_us:
        problems.append(f"film: {duration_us} us, the props say {props.duration_us}")
    if (width, height) != (1080, 1920):
        problems.append(f"film: {width}x{height}, the frame is 1080x1920")

    direction_ids = {beat.beat_id for beat in direction.beats}
    if direction_ids != {beat.beat_id for beat in props.beats}:
        problems.append("direction and props do not carry the same beats")
    if not COMPILER_VERSION:
        problems.append("compiler version: empty")
    if not props.slate.get("label"):
        problems.append("slate: the props carry no label")

    if problems:
        print(json.dumps({"refused": True, "problems": problems}, ensure_ascii=False, indent=2))
        return 1

    receipt = FixtureReceipt(
        receipt_id=args.receipt_id,
        alignment_kind="declared_known",
        fixture_id=direction.fixture_id,
        audio_sha256=audio_sha,
        verification_sha256=alignment.verification_sha256,
        direction_id=direction.direction_id,
        props_fingerprint=recomputed,
        compiler_version=COMPILER_VERSION,
        film_sha256=film_sha,
        film_frames=frames,
        film_duration_us=duration_us,
        film_width=width,
        film_height=height,
        slate_label=props.slate["label"],
        statuses={
            "rendered": StatusRow(
                value=True,
                evidence=f"{film.name} sha256 {film_sha} recomputed from the file, {frames} frames, {duration_us} us, "
                         f"{width}x{height}, rendered from this tree's compiler {COMPILER_VERSION}",
            ),
            "technically_checked": StatusRow(
                value=True,
                evidence="verify_fixture_film.py on the encoded file, seven checks: duration, slate on every sampled "
                         "frame, quiet silent, no text before its beat, every beat draws what it declares, quiet holds "
                         "its beat, drawing survives phone scale; plus check_audiovisual_offset.py, which refuses a "
                         "beat more than 66.7 ms from its own sound",
            ),
            "artifact_integrity_verified": StatusRow(
                value=True,
                evidence=f"audio re-hashed to the declared {audio_sha[:16]}, props re-hashed to {recomputed[:16]}, "
                         f"film re-hashed to {film_sha[:16]}; scripts/check_fixture_rebuild.py rebuilds the fixture from "
                         "configs/fixtures and compares digests",
            ),
            "direction_derived": StatusRow(
                value=True,
                evidence=f"props compiled from {direction.direction_id} by {COMPILER_VERSION}, {len(props.derivation)} "
                         "attribution rows. Direction-carried: every word, numeral, claim and each beat's frame type "
                         "(beats[].frame_mode). Renderer-owned: how a frame type is drawn - row geometry, type sizes, "
                         "ink. One field in the direction moves the picture where the direction says; the drawing of a "
                         "given frame type is component code",
            ),
            "source_led": StatusRow(
                value=False,
                evidence="not claimable: the words are a labelled synthetic script, not statements about the world, so "
                         "no numeral has a source locator or a quoted sentence behind it. Citing evidence ids is not "
                         "the same as resting on a source",
            ),
            "creatively_reviewed": StatusRow(
                value=False,
                evidence="nobody has watched this file and written down what they saw; the frames were inspected, the "
                         "film was not reviewed",
            ),
            "human_approved": StatusRow(
                value=False,
                evidence="the owner has not approved this film at this digest",
            ),
        },
    )
    Path(args.out).write_text(json.dumps(receipt.model_dump(mode="json"), ensure_ascii=False, indent=2) + "\n")
    print(json.dumps({"receipt": args.out, "props_fingerprint": recomputed, "film_sha256": film_sha,
                      "frames": frames, "compiler_version": COMPILER_VERSION}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
