"""Check a board film against its authorization, reading the film rather than the props.

    .venv/bin/python scripts/verify_board_film.py \
        --authorization /tmp/gps-whiteboard-authorization.json \
        --direction configs/editorial/visual-language-gps-whiteboard-direction-v1.json \
        --content configs/editorial/visual-language-gps-v1.json \
        --film /tmp/gps-whiteboard.mp4

Exit 0 when every check passes, 1 when one refuses, 3 when the film is not on this box. A missing film
is never a pass: the checks that need its bytes are reported as unmeasured, and the report says so.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from clipforge.hero.board_film import BoardFilmAuthorization, expected_frames  # noqa: E402
from clipforge.hero.content_binding import sha256_file  # noqa: E402


def probe_frames(path: Path) -> tuple[int, int, int]:
    out = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-count_frames",
            "-show_entries",
            "stream=nb_read_frames,width,height",
            "-of",
            "json",
            str(path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    stream = json.loads(out.stdout)["streams"][0]
    return int(stream["nb_read_frames"]), int(stream["width"]), int(stream["height"])


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--authorization", type=Path, required=True)
    parser.add_argument("--direction", type=Path, required=True)
    parser.add_argument("--content", type=Path, required=True)
    parser.add_argument("--film", type=Path, required=True)
    parser.add_argument("--report", type=Path, default=None)
    args = parser.parse_args()

    authorization = BoardFilmAuthorization.from_dict(json.loads(args.authorization.read_text(encoding="utf-8")))
    direction = json.loads(args.direction.read_text(encoding="utf-8"))
    checks: list[dict] = []

    def check(name: str, ok: bool, detail: str) -> None:
        checks.append({"check": name, "passed": ok, "detail": detail})

    direction_digest = sha256_file(args.direction)
    check(
        "direction digest",
        direction_digest == authorization.direction_sha256,
        f"authorized {authorization.direction_sha256[:16]}, on disk {direction_digest[:16]}",
    )
    content_digest = sha256_file(args.content)
    check(
        "content digest",
        content_digest == authorization.content_set_sha256,
        f"authorized {authorization.content_set_sha256[:16]}, on disk {content_digest[:16]}",
    )
    check(
        "declared content binding",
        direction.get("content_set_sha256") == content_digest,
        "the direction declares the content set it is built from",
    )
    frames_asked = expected_frames(direction)
    check(
        "authorized frame count",
        frames_asked == authorization.expected_frames,
        f"direction asks {frames_asked}, authorization says {authorization.expected_frames}",
    )

    if not args.film.is_file():
        checks.append({"check": "film present", "passed": False, "detail": f"{args.film} is not on this box"})
        report = {"film": str(args.film), "verdict": "absent", "checks": checks}
        if args.report:
            args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(report, indent=2))
        # The reason a check did not run is declared on its own line and last, because the report above
        # ends in a closing brace and a record that reads the last line would say "}".
        print(f"not run, the film {args.film} is not on this box")
        return 3

    frames, width, height = probe_frames(args.film)
    check("film present", True, f"{args.film} {frames} frames at {width}x{height}")
    check(
        "frame count",
        frames == authorization.expected_frames,
        f"film has {frames}, direction asks {authorization.expected_frames}",
    )
    check("film sha256", True, sha256_file(args.film))
    verdict = "pass" if all(item["passed"] for item in checks) else "refused"
    report = {"film": str(args.film), "verdict": verdict, "checks": checks}
    if args.report:
        args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))
    return 0 if verdict == "pass" else 1


if __name__ == "__main__":
    raise SystemExit(main())
