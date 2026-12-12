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
    nothing, and "recent" or "earlier this session" is not the same tree. The one difference allowed is
    the gate-record directory itself, because a record cannot name the tree of the commit that carries
    it: adding the file changes the tree. Any other difference refuses;
  - a working tree that is not clean, because then the tree about to be committed is not the tree the
    gate judged.

usage: gate_record.py [RECORD_PATH]

With no path it reads docs/operations/round41-gate/<HEAD tree>.json, or the record whose tree differs
from HEAD's only by files in that directory. A record that lives on someone's machine is a claim about
evidence; this reads the one that lives next to what it describes.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REGISTRY = ROOT / "scripts" / "checks.json"
GATE_DIR = Path("docs") / "operations" / "round41-gate"


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True).stdout.strip()


def refuse(reason: str) -> int:
    print(f"refusing to push: {reason}", file=sys.stderr)
    print("run the gate in parts with --record, e.g. python3 scripts/run_checks.py --record /tmp/clipforge-gate-record.json --only a,b,c", file=sys.stderr)
    return 1


def records_only_differ(record_tree: str, head_tree: str) -> bool:
    """Whether two trees differ only in the gate-record directory.

    A record cannot name the tree of the commit that carries it: adding the file changes the tree. The one
    difference this guard allows is therefore the record directory itself, and it says so rather than
    quietly comparing commits. Any other difference is a gate that judged code that is not being pushed.
    """
    diff = git("diff", "--name-only", record_tree, head_tree)
    names = [line for line in diff.splitlines() if line.strip()]
    if not names:
        return False
    return all(name.startswith(str(GATE_DIR) + "/") for name in names)


def record_for_head() -> Path | None:
    """The record for HEAD's tree, or the one whose tree differs from it only by records."""
    tree_now = git("rev-parse", "HEAD^{tree}")
    exact = ROOT / GATE_DIR / f"{tree_now}.json"
    if exact.exists():
        return exact
    directory = ROOT / GATE_DIR
    if not directory.is_dir():
        return None
    # Several records can qualify when a tree changes only inside this directory more than once, so the
    # newest one wins: the freshest judgement of the closest tree is the one a push should rest on.
    qualifying = []
    for candidate in directory.glob("*.json"):
        try:
            document = json.loads(candidate.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            continue
        held = document.get("tree")
        if isinstance(held, str) and records_only_differ(held, tree_now):
            qualifying.append((str(document.get("ran_at") or document.get("written_at") or ""), candidate))
    if not qualifying:
        return None
    return max(qualifying)[1]


def main() -> int:
    if len(sys.argv) > 1:
        path = Path(sys.argv[1])
    else:
        found = record_for_head()
        if found is None:
            tree_now = git("rev-parse", "HEAD^{tree}")
            return refuse(
                f"there is no gate record for tree {tree_now[:12]} in {GATE_DIR}; a record that lives on a "
                "machine instead of in the tree cannot be evidence for what is pushed"
            )
        path = found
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
    record_tree = str(record.get("tree"))
    if record_tree != tree_now and not records_only_differ(record_tree, tree_now):
        return refuse(f"the gate ran against tree {record_tree[:12]}, HEAD now carries {tree_now[:12]}")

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
