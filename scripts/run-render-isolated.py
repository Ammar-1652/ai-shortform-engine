#!/usr/bin/env python3
"""Run a render so its chrome processes cannot outlive it.

A night of films ended with 15,516 zombie chrome processes and a machine that could not launch a
browser: every render leaves chrome children behind, PID 1 in this container does not reap orphans,
and the dead processes keep their slots until the table fills. The fix belongs in the harness rather
than in a disposable box.

Two mechanisms were tried. A PID namespace per render (`unshare --fork --pid --mount-proc`) is the
clean answer, and it is refused here: `unshare: unshare failed: Operation not permitted`. The
fallback is this wrapper, which becomes a child subreaper, so every orphan a render leaves reparents
to it instead of to PID 1, and kills the render's whole process group on exit before reaping what is
left. Nothing survives the wrapper, however the render ended.

    python3 scripts/run-render-isolated.py node apps/renderer/scripts/render-visual-language-video.mjs ...
"""

from __future__ import annotations

import ctypes
import os
import signal
import sys

PR_SET_CHILD_SUBREAPER = 36


def become_subreaper() -> bool:
    """Ask the kernel to reparent this process's orphaned descendants to it."""
    try:
        libc = ctypes.CDLL("libc.so.6", use_errno=True)
    except OSError:
        return False
    return libc.prctl(PR_SET_CHILD_SUBREAPER, 1, 0, 0, 0) == 0


def reap(keep: int | None = None) -> None:
    """Reap every dead child, leaving ``keep`` (the render) to report its own status."""
    while True:
        try:
            pid, status = os.waitpid(-1, os.WNOHANG)
        except ChildProcessError:
            return
        if pid == 0:
            return
        if keep is not None and pid == keep:
            return


def _stop(signum, _frame):
    """A timeout kill lands here first, so the tree is still torn down before this process exits.

    A SIGKILL to the wrapper cannot be handled by anything; that one case leaves its orphans to
    PID 1, which is why the harness should ask with SIGTERM and only escalate if this does not go.
    """
    raise SystemExit(128 + signum)


def main(argv: list[str]) -> int:
    if not argv:
        print("usage: run-render-isolated.py <command> [args...]", file=sys.stderr)
        return 2
    if not become_subreaper():
        print("warning: could not become a child subreaper; orphans may outlive this run", file=sys.stderr)
    signal.signal(signal.SIGTERM, _stop)
    signal.signal(signal.SIGINT, _stop)

    pid = os.fork()
    if pid == 0:
        # The render leads its own process group, so the whole tree can be signalled as one group
        # even after the render's own parent has gone. The wrapper stays outside that group: it has
        # to survive the kill to do the reaping.
        try:
            os.setpgid(0, 0)
        except OSError:
            pass
        try:
            os.execvp(argv[0], argv)
        except OSError as exc:
            print(f"run-render-isolated: {argv[0]}: {exc}", file=sys.stderr)
            os._exit(127)

    try:
        os.setpgid(pid, pid)
    except OSError:
        pass

    status = 0
    try:
        while True:
            try:
                done, raw = os.waitpid(-1, 0)
            except ChildProcessError:
                break
            if done == pid:
                status = raw
                break
            # Any other child that died while the render ran is reaped here, so the table does not
            # grow while the render is still going.
    finally:
        # Whether the render finished, died, or this wrapper was told to stop, the tree goes first and
        # then the dead are collected: a zombie needs a wait, a live orphan needs a signal.
        try:
            os.killpg(pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        while True:
            try:
                os.waitpid(-1, 0)
            except ChildProcessError:
                break
    if not status:
        return 0
    code = os.waitstatus_to_exitcode(status)
    if code < 0:
        # The render died of a signal. Mirror it rather than returning 256 minus the signal, so a
        # caller reading the exit status sees a death and not an ordinary non-zero result.
        os.kill(os.getpid(), -code)
    return code


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
