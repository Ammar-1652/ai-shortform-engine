"""Show the board-film check refusing the things it is supposed to refuse.

    .venv/bin/python scripts/prove_board_refusals.py \
        --authorization /tmp/gps-whiteboard-authorization.json \
        --direction configs/editorial/visual-language-gps-whiteboard-direction-v1.json \
        --content configs/editorial/visual-language-gps-v1.json

A check nobody has seen fail is a claim about the check. Each row plants one defect, runs
`verify_board_film.py` against it, and requires the named check to be the one that refuses. A plant that
passes is reported as SILENT and fails this script.
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
PYTHON = sys.executable


def run_verify(work: Path, *, authorization: Path, direction: Path, content: Path, film: Path) -> tuple[int, dict]:
    report = work / "report.json"
    completed = subprocess.run(
        [
            PYTHON,
            str(HERE / "verify_board_film.py"),
            "--authorization",
            str(authorization),
            "--direction",
            str(direction),
            "--content",
            str(content),
            "--film",
            str(film),
            "--report",
            str(report),
        ],
        capture_output=True,
        text=True,
    )
    payload = json.loads(report.read_text(encoding="utf-8")) if report.is_file() else {"checks": []}
    return completed.returncode, payload


def failing_check(payload: dict) -> list[str]:
    return [item["check"] for item in payload.get("checks", []) if not item["passed"]]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--authorization", type=Path, required=True)
    parser.add_argument("--direction", type=Path, required=True)
    parser.add_argument("--content", type=Path, required=True)
    parser.add_argument("--report", type=Path, default=None)
    args = parser.parse_args()

    rows: list[dict] = []

    def plant(name: str, expected: str, work: Path, *, authorization: Path, direction: Path, content: Path, film: Path) -> None:
        code, payload = run_verify(work, authorization=authorization, direction=direction, content=content, film=film)
        refused = code != 0 and expected in failing_check(payload)
        rows.append(
            {
                "plant": name,
                "expected_check": expected,
                "refused": refused,
                "exit": code,
                "failing": failing_check(payload),
            }
        )

    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        authorization = json.loads(args.authorization.read_text(encoding="utf-8"))
        direction_text = args.direction.read_text(encoding="utf-8")
        content_text = args.content.read_text(encoding="utf-8")

        # 1. the direction changed after it was authorized
        work = root / "direction-edited"
        work.mkdir()
        (work / "direction.json").write_text(direction_text + "\n", encoding="utf-8")
        (work / "content.json").write_text(content_text, encoding="utf-8")
        plant("direction edited by one byte", "direction digest", work, authorization=args.authorization, direction=work / "direction.json", content=work / "content.json", film=root / "absent.mp4")

        # 2. the content set changed after the direction was bound to it
        work = root / "content-edited"
        work.mkdir()
        (work / "direction.json").write_text(direction_text, encoding="utf-8")
        (work / "content.json").write_text(content_text + "\n", encoding="utf-8")
        plant("content set edited by one byte", "content digest", work, authorization=args.authorization, direction=work / "direction.json", content=work / "content.json", film=root / "absent.mp4")

        # 3. the direction declares a content digest the content does not have
        work = root / "stale-binding"
        work.mkdir()
        stale = json.loads(direction_text)
        stale["content_set_sha256"] = "0" * 64
        (work / "direction.json").write_text(json.dumps(stale, ensure_ascii=False, indent=2), encoding="utf-8")
        (work / "content.json").write_text(content_text, encoding="utf-8")
        plant("direction declares a stale content digest", "declared content binding", work, authorization=args.authorization, direction=work / "direction.json", content=work / "content.json", film=root / "absent.mp4")

        # 4. the authorization's frame count was edited
        work = root / "frames-tampered"
        work.mkdir()
        tampered = dict(authorization)
        tampered["expected_frames"] = int(authorization["expected_frames"]) + 1
        (work / "authorization.json").write_text(json.dumps(tampered), encoding="utf-8")
        plant("authorization frame count edited", "authorized frame count", work, authorization=work / "authorization.json", direction=args.direction, content=args.content, film=root / "absent.mp4")

        # 5. the film is not on this box
        work = root / "film-absent"
        work.mkdir()
        plant("film absent", "film present", work, authorization=args.authorization, direction=args.direction, content=args.content, film=work / "not-here.mp4")

        # 6. a film shorter than the direction asks
        work = root / "film-short"
        work.mkdir()
        short = work / "short.mp4"
        made = subprocess.run(
            ["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=c=white:s=64x64:d=0.0667", "-frames:v", "2", "-pix_fmt", "yuv420p", str(short)],
            capture_output=True,
            text=True,
        )
        if made.returncode == 0 and short.is_file():
            plant("film has fewer frames than the direction asks", "frame count", work, authorization=args.authorization, direction=args.direction, content=args.content, film=short)
        else:
            rows.append({"plant": "film has fewer frames than the direction asks", "expected_check": "frame count", "refused": False, "exit": None, "failing": ["ffmpeg could not build the stand-in film"]})

    silent = [row for row in rows if not row["refused"]]
    report = {"plants": rows, "count": len(rows), "silent": len(silent)}
    if args.report:
        args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))
    if silent:
        print(f"{len(silent)} plant(s) passed the check they were built to fail", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
