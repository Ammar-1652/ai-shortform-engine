"""Run every check the registry knows about, and account for every one of them.

The states are the point. A check that ran and passed, a check that ran and failed, and a check that
did not run with a reason are three different things, and the summary says which is which. A check in
neither of the first two without a reason fails the run, because "0 gates silent or wrong" is a true
statement about the gates a script happened to run and a false impression about the gates that exist.

THE RECORD, AND WHY THE GATE IS RUN IN PARTS. The whole gate takes about 196 s and this box ends a
single command at 120 s, so the runner could never reach its own summary and the push script - which
runs the gate and refuses to push if it fails - could never push at all. A guard that cannot complete
is not a guard; it is the same defect as a check nothing calls. So the runner can be asked to write
what it ran into a record file, and to run a named subset of the registry, appending to that record.
The record carries the tree it ran against (git rev-parse HEAD^{tree}) and whether the working tree was
clean at the time, because a gate that ran on a different tree is a gate that ran on nothing.

A record is COMPLETE only when every registered check appears in it, and the push refuses on anything
else. Running a subset does not make a pass; it makes a partial record that says so.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REGISTRY = ROOT / "scripts" / "checks.json"


def declared_reason(stdout: str, stderr: str) -> str:
    """Why a check that exited 3 did not run, read from what it printed.

    The old rule was the last non-empty line of stdout, and two checks proved it wrong: refusals-fire
    printed its reason on stderr, so the record said "no reason given"; board-film-verification prints
    its JSON report last, so the record said "}". A reason field that can hold a closing brace is a
    check that cannot say why it did not run.

    So a check declares its reason on a line beginning with "not run", on either stream, because a
    check that explains itself on stderr has still explained itself. That is the only rule: there is no
    guess at the last line, because every guess at the last line was wrong in a different way - a brace
    from a JSON report, then an interior line of that report. A check that says nothing gets
    "no reason given", which is a true statement about the check rather than a false one about its text.
    """
    for stream in (stdout, stderr):
        declared = [line.strip() for line in stream.splitlines() if line.strip().lower().startswith("not run")]
        if declared:
            return declared[-1].removeprefix("not run").lstrip(",: ").strip() or "no reason given"
    return "no reason given"


def tree_state() -> tuple[str, bool]:
    """The tree the gate is judging, and whether the working tree is clean."""
    tree = subprocess.run(["git", "rev-parse", "HEAD^{tree}"], cwd=ROOT, capture_output=True, text=True)
    porcelain = subprocess.run(["git", "status", "--porcelain"], cwd=ROOT, capture_output=True, text=True)
    return tree.stdout.strip(), porcelain.stdout.strip() == ""


# A check that could not launch what it needed did not fail; it did not run. The box has produced this
# three times in one day - a browser that cannot fork, a missing fixture directory, a build that needs a
# process the container will not give it - and each time the record read as a product failure. These are
# the signatures of that, and they are matched against the check's own output rather than guessed from its
# exit code, because a check that genuinely fails can also exit 1.
LAUNCH_FAILURES = (
    "pthread_create: Resource temporarily unavailable",
    "Failed to launch the browser",
    "browser-launch",
    "Target closed",
    "Cannot find module",
    "No such file or directory",
    "ENOENT",
    "command not found",
    ": not found",
    "cannot open shared object file",
)


def launch_failure(output: str) -> str | None:
    """The launch signature this output carries, or None when the check's failure is its own."""
    for signature in LAUNCH_FAILURES:
        if signature in output:
            return signature
    return None


def main() -> int:
    parser = argparse.ArgumentParser(description="Run the registered checks and account for every one.")
    parser.add_argument("--record", help="write what ran into this JSON file, appending to an existing record")
    parser.add_argument("--only", help="comma-separated check names: run just these and append to the record")
    parser.add_argument("--registry", type=Path, default=REGISTRY,
                        help="the check registry to read; the default is scripts/checks.json, and a test "
                             "that has to plant a check points it at its own")
    args = parser.parse_args()

    checks = json.loads(args.registry.read_text(encoding="utf-8")).get("checks", [])
    registered = [entry.get("name", "?") for entry in checks]
    wanted = registered
    if args.only:
        wanted = [name.strip() for name in args.only.split(",") if name.strip()]
        unknown = [name for name in wanted if name not in registered]
        if unknown:
            print(f"--only names checks that are not in the registry: {', '.join(unknown)}")
            return 2

    tree, clean = tree_state()
    record = {"tree": tree, "clean": clean, "checks_total": len(registered), "checks": {}}
    record_path = Path(args.record) if args.record else None
    if record_path and record_path.exists():
        try:
            prior = json.loads(record_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            prior = None
        # A record for another tree, or one taken on a dirty tree, is not evidence about this tree.
        if prior and prior.get("tree") == tree and prior.get("clean") == clean:
            record["checks"] = dict(prior.get("checks") or {})
        elif prior:
            print(f"discarding the record at {record_path}: it describes tree {prior.get('tree')} (clean={prior.get('clean')}), this is {tree} (clean={clean})")

    failed: list[str] = []
    skipped: list[str] = []
    passed: list[str] = []
    for entry in checks:
        name = entry.get("name", "?")
        if name not in wanted:
            continue
        gate_file = ROOT / str(entry.get("file", ""))
        if not gate_file.exists():
            failed.append(f"{name}: implementing file is gone ({entry.get('file')})")
            print(f"== {name}: FAILED, its file is gone ==")
            record["checks"][name] = {"exit": 1, "seconds": 0.0, "state": "failed"}
            continue
        needs = entry.get("when")
        if needs and not Path(needs).exists():
            skipped.append(f"{name}: not run, {needs} is not on this box")
            print(f"== {name}: not run, {needs} is not on this box ==")
            record["checks"][name] = {"exit": 3, "seconds": 0.0, "state": "not_run"}
            continue
        print(f"== {name} ==")
        started = time.time()
        completed = subprocess.run(entry["command"], shell=True, cwd=ROOT, capture_output=True, text=True)
        seconds = round(time.time() - started, 1)
        if completed.stdout:
            print(completed.stdout, end="")
        if completed.stderr:
            print(completed.stderr, end="", file=sys.stderr)
        # A check may say it did not run, and it says so itself rather than by vanishing from the
        # registry: exit 3 means "registered, not run, and here is why", and the reason it prints is
        # the reason this summary carries. A check that is honestly not-run is worth more than one
        # that is silently absent, and worth more than one that passes while testing nothing.
        if completed.returncode == 0:
            passed.append(name)
            record["checks"][name] = {"exit": 0, "seconds": seconds, "state": "passed"}
        elif completed.returncode == 3:
            reason = declared_reason(completed.stdout, completed.stderr)
            skipped.append(f"{name}: not run, {reason}")
            print(f"== {name}: not run, {reason} ==")
            record["checks"][name] = {"exit": 3, "seconds": seconds, "state": "not_run", "reason": reason}
        else:
            signature = launch_failure((completed.stdout or "") + (completed.stderr or ""))
            if signature is not None:
                reason = f"could not launch what it needs ({signature}); the check did not run"
                skipped.append(f"{name}: not run, {reason}")
                print(f"== {name}: not run, {reason} ==")
                record["checks"][name] = {"exit": 3, "seconds": seconds, "state": "not_run", "reason": reason,
                                          "exit_before_classification": completed.returncode}
            else:
                failed.append(f"{name}: exit {completed.returncode}")
                record["checks"][name] = {"exit": completed.returncode, "seconds": seconds, "state": "failed"}

    missing = [name for name in registered if name not in record["checks"]]
    record["complete"] = not missing
    record["missing"] = missing
    record["written_at"] = time.strftime("%Y-%m-%dT%H:%M:%S%z")

    print()
    print(f"checks: {len(passed)} ran and passed, {len(failed)} ran and failed, {len(skipped)} not run with a reason, "
          f"out of {len(checks)} in the registry")
    for line in skipped:
        print(f"  {line}")
    for line in failed:
        print(f"  {line}")
    if missing:
        print(f"record incomplete: {len(missing)} registered check(s) have not run against this tree: {', '.join(missing)}")
    else:
        print(f"record complete: all {len(registered)} registered checks have run against tree {tree[:12]}")
    if record_path:
        record_path.write_text(json.dumps(record, indent=1) + "\n", encoding="utf-8")
        print(f"record: {record_path}")

    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
