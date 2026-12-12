"""Run the gate as PID 1 of a private PID namespace, so the chrome it launches can be reaped.

WHY. This box's `ulimit -u` is 15,672 and its PID 1 never calls wait(): every chrome helper that exits
becomes a permanent zombie. One full gate left 1,175 of them; the box before this one died at 15,640,
with pthread_create failing on launch, and ten checks reported launch errors that were then recorded as
product failures. A gate that cannot start a browser has not judged the tree.

WHAT. Inside `unshare --user --map-root-user --pid --fork --mount-proc` this process is PID 1 of a new
namespace, so every orphan is reparented to it and `os.wait()` reaps it. It runs the gate as a child,
keeps reaping until no child is left, and exits with the gate's own code. Zombies stay at zero outside
the namespace because none are ever created there.

usage (from the repository root):

    python3 scripts/run_gate_in_namespace.py [--record PATH] [--only a,b] [--registry PATH]

Exit status is the runner's. Nothing about the gate changes; only the process tree it runs in.
"""
from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RUNNER = ROOT / "scripts" / "run_checks.py"
PYTHON = ROOT / ".venv" / "bin" / "python3"


def main(argv: list[str]) -> int:
    if os.getpid() != 1:
        # Not PID 1: re-exec inside the namespace. `--mount-proc` gives chrome a /proc of its own, and
        # `--fork` makes the child we exec the namespace's first process.
        command = [
            "unshare", "--user", "--map-root-user", "--pid", "--fork", "--mount-proc",
            sys.executable, str(Path(__file__).resolve()), *argv,
        ]
        return subprocess.run(command, cwd=ROOT).returncode

    environment = dict(os.environ, PYTHONPATH=str(ROOT / "src"))
    gate = subprocess.Popen([str(PYTHON), str(RUNNER), *argv], cwd=ROOT, env=environment)
    code: int | None = None
    while True:
        try:
            pid, status = os.wait()
        except ChildProcessError:
            break
        if pid == gate.pid:
            code = os.waitstatus_to_exitcode(status)
    return 0 if code is None else code


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
