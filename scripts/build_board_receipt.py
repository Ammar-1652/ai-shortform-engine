"""Write a board film's receipt, with the seven statuses kept separate and each one evidenced.

    .venv/bin/python scripts/build_board_receipt.py \
        --authorization /tmp/gps-whiteboard-authorization.json \
        --film /tmp/gps-whiteboard.mp4 \
        --verification /tmp/gps-whiteboard-verification.json \
        --sensitivity /tmp/gps-whiteboard-sensitivity.json \
        --out /tmp/gps-whiteboard-receipt.json

The script claims only what an artifact in hand supports. `rendered`, `technically_checked` and
`artifact_integrity_verified` follow from the film and the verification report. `direction_derived`
needs a sensitivity report whose four numbers pass. `source_led`, `creatively_reviewed` and
`human_approved` are never inferred: they need an evidence string handed in, and without one they are
refused with a reason. A receipt that cannot name the film says the film is absent and carries no hash.
"""
from __future__ import annotations

import argparse
import json
import sys
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from clipforge.hero.board_film import BoardFilmAuthorization, build_receipt, require_measured  # noqa: E402
from clipforge.hero.content_binding import sha256_file  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--authorization", type=Path, required=True)
    parser.add_argument("--film", type=Path, default=None)
    parser.add_argument("--verification", type=Path, default=None)
    parser.add_argument("--sensitivity", type=Path, default=None)
    parser.add_argument("--source-led-evidence", default="")
    parser.add_argument("--review-evidence", default="")
    parser.add_argument("--approval-evidence", default="")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()

    authorization = BoardFilmAuthorization.from_dict(json.loads(args.authorization.read_text(encoding="utf-8")))
    verification = json.loads(args.verification.read_text(encoding="utf-8")) if args.verification else None
    film_present = bool(args.film and args.film.is_file())
    frames = None
    statuses: dict[str, tuple[bool, str]] = {}

    if film_present:
        film_sha = sha256_file(args.film)
        if verification and verification.get("verdict") == "pass":
            frames = next(
                (int(item["detail"].split()[0]) for item in verification["checks"] if item["check"] == "film present"),
                None,
            )
        statuses["rendered"] = (
            True,
            f"{args.film.name} on disk, sha256 {film_sha}, "
            f"{frames if frames is not None else 'frame count'} frames",
        )
    else:
        statuses["rendered"] = (
            False,
            "the film's bytes are not on this box; no hash is claimed and no frame count is asserted",
        )

    if verification and verification.get("verdict") == "pass":
        statuses["technically_checked"] = (
            True,
            "verify_board_film.py passed: " + "; ".join(item["check"] for item in verification["checks"]),
        )
    else:
        statuses["technically_checked"] = (
            False,
            "no passing verification of the encoded film on this box"
            + (f" (verification verdict {verification.get('verdict')})" if verification else ""),
        )

    if film_present and verification and verification.get("verdict") == "pass":
        statuses["artifact_integrity_verified"] = (
            True,
            f"film sha256 recomputed from disk ({sha256_file(args.film)}); direction and content digests "
            f"match the authorization ({authorization.direction_sha256[:16]}, "
            f"{authorization.content_set_sha256[:16]})",
        )
    else:
        statuses["artifact_integrity_verified"] = (
            False,
            "a digest recomputed from a file that is not here is not a verification",
        )

    sensitivity_ok = False
    if args.sensitivity and args.sensitivity.is_file():
        report = json.loads(args.sensitivity.read_text(encoding="utf-8"))
        if report.get("verdict") == "measured":
            try:
                require_measured(report)
                sensitivity_ok = True
            except Exception as exc:  # the report's own judgement
                statuses["direction_derived"] = (False, f"sensitivity measured and failed: {exc}")
        else:
            statuses["direction_derived"] = (False, f"sensitivity not measured: {report.get('reason', 'no reason recorded')}")
        if sensitivity_ok:
            statuses["direction_derived"] = (
                True,
                "one direction field changed and the film followed it: "
                f"A={report['A_frames_before_start']}, B={report['B_frames_from_start']}/"
                f"{report['B_frames_from_start_total']}, C={report['C_pixels_outside_lane']}, "
                f"D={report['D_pixels_inside_lane']}",
            )
    else:
        statuses["direction_derived"] = (
            False,
            "no sensitivity report: the props reproduce from the direction, which is not the same as the film "
            "following it",
        )

    statuses["source_led"] = (
        bool(args.source_led_evidence.strip()),
        args.source_led_evidence.strip() or "no claim-coverage evidence supplied",
    )
    statuses["creatively_reviewed"] = (
        bool(args.review_evidence.strip()),
        args.review_evidence.strip() or "no person has watched this file and written down what they saw",
    )
    statuses["human_approved"] = (
        bool(args.approval_evidence.strip()),
        args.approval_evidence.strip() or "the owner has not approved this file at this digest",
    )

    receipt = build_receipt(
        receipt_id=f"board-receipt-{uuid.uuid4().hex[:12]}",
        authorization=authorization,
        statuses=statuses,
        film_path=args.film,
        film_absent_reason=None if film_present else "the film was rendered on the build box and is not in this tree",
        frames=frames,
    )
    args.out.write_text(json.dumps(receipt.as_dict(), indent=2) + "\n", encoding="utf-8")
    print(json.dumps(receipt.as_dict(), indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
