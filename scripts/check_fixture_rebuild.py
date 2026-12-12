"""Rebuild the committed Hero fixture from its spec and refuse if the bytes moved.

The fixture and the film are committed so a clone can check the chain. That raises a question the
committed bytes cannot answer by themselves: are they the output of the builder in this tree, or a file
someone once put here? This rebuilds the fixture from configs/fixtures and compares digests, so the
committed artifact has to be the builder's own output.

Deterministic as of 2026-12-12: the wav and the fixture table come back byte-identical on every run. The
declared alignment does not, because its own id and created_at are stamped from the clock when it is built;
that file is compared on content with those two fields removed, and the report says which comparison each
file got rather than calling them all bytes.

usage: .venv/bin/python scripts/check_fixture_rebuild.py [--committed DIR]
Exit 0 when every digest matches, 1 when one does not, 3 when the committed artifacts are not on the box.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = ROOT / "configs" / "fixtures" / "round41-heatpump-synthetic-v1.json"
DIRECTION = ROOT / "configs" / "fixtures" / "round41-heatpump-direction-v1.json"
DEFAULT_COMMITTED = ROOT / "docs" / "operations" / "round41-hero-proof"
NAMES = [
    "round41-heatpump-synthetic-v1.wav",
    "round41-heatpump-synthetic-v1.fixture.json",
    "round41-heatpump-synthetic-v1.declared-alignment.json",
]


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--committed", type=Path, default=DEFAULT_COMMITTED)
    args = parser.parse_args()

    missing = [name for name in NAMES if not (args.committed / name).is_file()]
    if missing:
        print(f"not run, the committed fixture is not on this box: {', '.join(missing)}")
        return 3

    created_at = json.loads((args.committed / NAMES[2]).read_text(encoding="utf-8")).get("created_at")
    with tempfile.TemporaryDirectory() as work:
        built = Path(work)
        first = subprocess.run([sys.executable, "scripts/build_alignment_fixture.py", str(SPEC), str(built)],
                               cwd=ROOT, capture_output=True, text=True)
        if first.returncode != 0:
            print(f"the fixture builder refused: {(first.stderr or first.stdout)[-500:]}")
            return 1
        second = subprocess.run(
            [sys.executable, "scripts/build_declared_alignment.py",
             str(built / "round41-heatpump-synthetic-v1.fixture.json"),
             "--out-dir", str(built), "--direction", str(DIRECTION)]
            + (["--created-at", str(created_at)] if created_at else []),
            cwd=ROOT, capture_output=True, text=True,
        )
        if second.returncode != 0:
            print(f"the alignment builder refused: {(second.stderr or second.stdout)[-500:]}")
            return 1

        rows = []
        for name in NAMES:
            fresh_path, committed_path = built / name, args.committed / name
            fresh, committed = sha256(fresh_path), sha256(committed_path)
            same = fresh == committed
            compared = "bytes"
            if not same and name.endswith("declared-alignment.json"):
                # The alignment's own id and created_at are stamped from the clock when it is built, so two
                # runs cannot agree on those two fields. Everything else - every word interval, every
                # digest, every beat - is compared, and the comparison says so rather than claiming bytes.
                fresh_doc = json.loads(fresh_path.read_text(encoding="utf-8"))
                committed_doc = json.loads(committed_path.read_text(encoding="utf-8"))
                def strip(value):
                    """Drop the fields the builder stamps from the clock, at any depth."""
                    if isinstance(value, dict):
                        return {k: strip(v) for k, v in value.items() if k not in ("alignment_id", "created_at")}
                    if isinstance(value, list):
                        return [strip(item) for item in value]
                    return value

                same = strip(fresh_doc) == strip(committed_doc)
                compared = "content, minus alignment_id and every created_at (stamped from the clock)"
            rows.append({"file": name, "rebuilt": fresh, "committed": committed, "same": same, "compared": compared})
        report = {"committed_dir": str(args.committed), "created_at": created_at, "files": rows}
        print(json.dumps(report, indent=2))
        moved = [row["file"] for row in rows if not row["same"]]
        if moved:
            print(f"refused: the rebuild does not reproduce {', '.join(moved)}", file=sys.stderr)
            return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
