"""Issue a board film's pre-render authorization from the direction and the content set.

    .venv/bin/python scripts/authorize_board_film.py \
        --direction configs/editorial/visual-language-gps-whiteboard-direction-v1.json \
        --content configs/editorial/visual-language-gps-v1.json \
        --out /tmp/gps-whiteboard-authorization.json

The props are built by the authoritative builder, not by this script: `build_board_props.py` refuses a
direction whose beat windows are not the constructed number, so an authorization built on anything else
would be authorizing a film the builder would not make. The frame count is the direction's own windows
added up, and the props' own count is compared with it.
"""
from __future__ import annotations

import argparse
import json
import shlex
import subprocess
import sys
import tempfile
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from clipforge.hero.board_film import BoardFilmError, authorize_board_film  # noqa: E402
from clipforge.hero.content_binding import ContentBindingError  # noqa: E402


def git(*args: str) -> str:
    return subprocess.run(["git", *args], capture_output=True, text=True, check=True).stdout.strip()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--direction", type=Path, required=True)
    parser.add_argument("--content", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--python", default=sys.executable)
    parser.add_argument(
        "--builder-command",
        default=None,
        help="how to run build_board_props.py, e.g. '.venv/bin/python scripts/build_board_props.py'",
    )
    args = parser.parse_args()

    with tempfile.TemporaryDirectory() as tmp:
        props_path = Path(tmp) / "props.json"
        built = subprocess.run(
            [
                *(shlex.split(args.builder_command) if args.builder_command else [args.python, "scripts/build_board_props.py"]),
                "--direction",
                str(args.direction),
                "--content",
                str(args.content),
                "--out",
                str(props_path),
            ],
            capture_output=True,
            text=True,
        )
        if built.returncode != 0:
            print(built.stdout, end="")
            print(built.stderr, end="", file=sys.stderr)
            print("REFUSED: the builder would not make props from this direction", file=sys.stderr)
            return 1
        props = json.loads(props_path.read_text(encoding="utf-8"))

    try:
        authorization = authorize_board_film(
            direction_path=args.direction,
            content_path=args.content,
            props=props,
            commit_sha=git("rev-parse", "HEAD"),
            tree_sha=git("rev-parse", "HEAD^{tree}"),
            issued_at=datetime.now().astimezone().isoformat(timespec="seconds"),
            notes=["props built by scripts/build_board_props.py in a temporary directory; not committed"],
        )
    except (BoardFilmError, ContentBindingError) as exc:
        print(f"REFUSED: {exc}", file=sys.stderr)
        return 1
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(authorization.as_dict(), indent=2) + "\n", encoding="utf-8")
    print(json.dumps(authorization.as_dict(), indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
