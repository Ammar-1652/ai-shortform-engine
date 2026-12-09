"""A render must not leave its chrome processes behind.

A night of films ended with 15,516 zombie chrome processes and a machine that could not launch a
browser, because PID 1 in this container does not reap orphans and every render leaks. These tests
hold the wrapper to the property that matters: after it exits, nothing the render spawned is still in
the process table, whether the render finished or died of a signal.
"""

from __future__ import annotations

import os
import signal
import subprocess
import sys
import time
from pathlib import Path

WRAPPER = Path(__file__).resolve().parents[1] / "scripts" / "run-render-isolated.py"


def _alive(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def _producer(pidfile: Path) -> list[str]:
    """A stand-in for a render: it spawns a child and exits, orphaning it."""
    return ["sh", "-c", f"sleep 2 & echo $! > {pidfile}; exit 0"]


def test_the_producer_really_orphans_a_child(tmp_path: Path) -> None:
    """Without this the wrapper test proves nothing: a producer that left nothing behind would pass
    against a wrapper that did nothing at all."""
    pidfile = tmp_path / "pid"
    subprocess.run(_producer(pidfile), check=True, timeout=30)
    time.sleep(0.2)
    pid = int(pidfile.read_text().strip())
    try:
        assert _alive(pid), "the producer left nothing behind, so the wrapper test is decoration"
    finally:
        try:
            os.kill(pid, signal.SIGKILL)
        except ProcessLookupError:
            pass


def test_the_wrapper_leaves_nothing_behind(tmp_path: Path) -> None:
    pidfile = tmp_path / "pid"
    completed = subprocess.run([sys.executable, str(WRAPPER), *_producer(pidfile)], timeout=60)
    assert completed.returncode == 0
    time.sleep(0.2)
    pid = int(pidfile.read_text().strip())
    assert not _alive(pid), "the orphaned child outlived the wrapper"


def test_the_wrapper_reports_a_crashed_render_as_a_death() -> None:
    """A render killed mid-flight is the shape that filled the process table."""
    completed = subprocess.run([sys.executable, str(WRAPPER), "sh", "-c", "kill -9 $$"], timeout=60)
    assert completed.returncode == -signal.SIGKILL


def test_the_wrapper_kills_a_tree_that_would_outlive_it() -> None:
    completed = subprocess.run(
        [sys.executable, str(WRAPPER), "sh", "-c", "for i in 1 2 3; do sleep 30 & done; exit 0"],
        timeout=60,
    )
    assert completed.returncode == 0
    left = subprocess.run(["pgrep", "-fc", "^sleep 30$"], capture_output=True, text=True)
    assert left.stdout.strip() in ("", "0"), f"the wrapper left {left.stdout.strip()} children running"


def test_a_timeout_kill_tears_the_tree_down(tmp_path: Path) -> None:
    """The harness stops a slow render with SIGTERM before it escalates, and that must not leak."""
    pidfile = tmp_path / "pid"
    wrapper = subprocess.Popen(
        [sys.executable, str(WRAPPER), "sh", "-c", f"sleep 30 & echo $! > {pidfile}; sleep 30"],
    )
    for _ in range(50):
        if pidfile.exists() and pidfile.read_text().strip():
            break
        time.sleep(0.1)
    pid = int(pidfile.read_text().strip())
    assert _alive(pid)
    wrapper.terminate()
    assert wrapper.wait(timeout=30) == 128 + signal.SIGTERM
    time.sleep(0.2)
    assert not _alive(pid), "the wrapper was stopped but its children kept running"
