"""Run every check the registry knows about, and account for every one of them.

The states are the point. A check that ran and passed, a check that ran and failed, and a check that
did not run with a reason are three different things, and the summary says which is which. A check in
neither of the first two without a reason fails the run, because "0 gates silent or wrong" is a true
statement about the gates a script happened to run and a false impression about the gates that exist.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REGISTRY = ROOT / "scripts" / "checks.json"


def main() -> int:
    checks = json.loads(REGISTRY.read_text(encoding="utf-8")).get("checks", [])
    failed: list[str] = []
    skipped: list[str] = []
    passed: list[str] = []
    for entry in checks:
        name = entry.get("name", "?")
        gate_file = ROOT / str(entry.get("file", ""))
        if not gate_file.exists():
            failed.append(f"{name}: implementing file is gone ({entry.get('file')})")
            print(f"== {name}: FAILED, its file is gone ==")
            continue
        needs = entry.get("when")
        if needs and not Path(needs).exists():
            skipped.append(f"{name}: not run, {needs} is not on this box")
            print(f"== {name}: not run, {needs} is not on this box ==")
            continue
        print(f"== {name} ==")
        completed = subprocess.run(entry["command"], shell=True, cwd=ROOT)
        if completed.returncode == 0:
            passed.append(name)
        else:
            failed.append(f"{name}: exit {completed.returncode}")
    print()
    print(f"checks: {len(passed)} ran and passed, {len(failed)} ran and failed, {len(skipped)} not run with a reason, "
          f"out of {len(checks)} in the registry")
    for line in skipped:
        print(f"  not run: {line}")
    for line in failed:
        print(f"  failed: {line}")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
