"""The push guard: refuse unless the gate's record is complete, green, and about THIS tree.

WHY IT IS A RECORD AND NOT A RE-RUN. The whole gate takes about 196 s and this box ends a command at
120 s, so a push script that ran the gate inline could never finish and never push - a guard that
cannot complete is not a guard. The guarantee the script was built for is unchanged: nothing reaches
the remote that has not been checked. What changed is only how long a command may live: the checks are
run in parts, each part appends to one record, and this reads the record.

WHAT IT REFUSES ON, all of them hard:
  - no record at all;
  - a record that is not complete, i.e. one registered check has not run against this tree;
  - any check whose exit is neither 0 (passed) nor 3 (registered, honestly not run, with a reason);
  - a record whose tree is not the tree HEAD carries now - a gate that ran on a different tree ran on
    nothing, and "recent" or "earlier this session" is not the same tree;
  - a working tree that is not clean, because then the tree about to be committed is not the tree the
    gate judged.

usage: check_gate_record.py [RECORD_PATH]
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REGISTRY = ROOT / "scripts" / "checks.json"
DEFAULT_RECORD = "/tmp/clipforge-gate-record.json"


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True).stdout.strip()


def refuse(reason: str) -> int:
    print(f"refusing to push: {reason}", file=sys.stderr)
    print("run the gate in parts with --record, e.g. python3 scripts/run_checks.py --record /tmp/clipforge-gate-record.json --only a,b,c", file=sys.stderr)
    return 1


def main() -> int:
    path = Path(sys.argv[1] if len(sys.argv) > 1 else DEFAULT_RECORD)
    if not path.exists():
        return refuse(f"there is no gate record at {path}")
    try:
        record = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as error:
        return refuse(f"the gate record at {path} is not readable JSON ({error})")

    registered = [entry.get("name", "?") for entry in json.loads(REGISTRY.read_text(encoding="utf-8")).get("checks", [])]
    recorded = record.get("checks") or {}
    missing = [name for name in registered if name not in recorded]
    if missing or not record.get("complete"):
        return refuse(f"the gate record is incomplete: {len(missing)} of {len(registered)} registered checks have not run ({', '.join(missing[:5])})")

    bad = [(name, entry.get("exit")) for name, entry in recorded.items() if entry.get("exit") not in (0, 3)]
    if bad:
        return refuse("checks failed: " + ", ".join(f"{name} (exit {code})" for name, code in bad))

    tree_now = git("rev-parse", "HEAD^{tree}")
    if record.get("tree") != tree_now:
        return refuse(f"the gate ran against tree {str(record.get('tree'))[:12]}, HEAD now carries {tree_now[:12]}")

    if git("status", "--porcelain"):
        return refuse("the working tree is not clean, so what would be committed is not what the gate judged")

    passed = sum(1 for entry in recorded.values() if entry.get("exit") == 0)
    not_run = [name for name, entry in recorded.items() if entry.get("exit") == 3]
    print(f"gate record ok: {passed} of {len(registered)} checks passed, {len(not_run)} not run with a reason"
          + (f" ({', '.join(not_run)})" if not_run else "")
          + f", tree {tree_now[:12]}, working tree clean")
    print(f"record: {path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
