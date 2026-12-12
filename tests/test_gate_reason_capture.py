"""The gate records why a check did not run, and a reason that is a closing brace is not a reason.

Two checks proved the old rule wrong on 2026-12-12: `refusals-fire` printed its reason on stderr, so the
record said "no reason given", and `board-film-verification` prints its JSON report last, so the record
said "}". The rule is now: a check declares its reason on a line beginning with "not run", on either
stream, and that line wins wherever it sits. These tests hold the rule at the function and end to end,
with a planted check whose stdout ends in JSON.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from run_checks import declared_reason  # noqa: E402

# What the planted check prints: its report, then its reason. board-film-verification's shape.
PLANTED_OUTPUT = '{\n  "verdict": "absent",\n  "checks": []\n}\nnot run, the planted film /tmp/nowhere.mp4 is not on this box\n'

PLANTED_SOURCE = """
import json, sys
print(json.dumps({"verdict": "absent", "checks": []}, indent=2))
print("not run, the planted film /tmp/nowhere.mp4 is not on this box")
sys.exit(3)
"""

JSON_ONLY_SOURCE = """
import json, sys
print(json.dumps({"verdict": "absent"}))
sys.exit(3)
"""


def test_a_reason_survives_the_json_that_follows_it() -> None:
    """The plant: the reason is printed, then a JSON report, and the reason is still the reason."""
    assert declared_reason(PLANTED_OUTPUT, "") == "the planted film /tmp/nowhere.mp4 is not on this box"


def test_a_reason_on_stderr_is_still_a_reason() -> None:
    """refusals-fire's shape: the reason went to stderr and the record said "no reason given"."""
    assert declared_reason("", "not run, the planted fixture is not on this box\n") == "the planted fixture is not on this box"


def test_a_json_only_check_says_so_instead_of_reporting_a_brace() -> None:
    """board-film-verification's old shape: JSON last, and the record said "}"."""
    assert declared_reason('{\n  "verdict": "absent"\n}\n', "") == "no reason given"


def test_the_runner_records_the_reason_not_the_last_line(tmp_path: Path) -> None:
    """End to end: the real runner, a registry with two planted checks, the record it writes."""
    tail = tmp_path / "planted_json_tail.py"
    tail.write_text(PLANTED_SOURCE, encoding="utf-8")
    only = tmp_path / "planted_json_only.py"
    only.write_text(JSON_ONLY_SOURCE, encoding="utf-8")
    checks = {
        "checks": [
            {"name": "planted-json-tail", "file": str(tail), "command": f"{sys.executable} {tail}"},
            {"name": "planted-json-only", "file": str(only), "command": f"{sys.executable} {only}"},
        ]
    }
    registry = tmp_path / "checks.json"
    registry.write_text(json.dumps(checks), encoding="utf-8")
    record = tmp_path / "record.json"
    completed = subprocess.run(
        [sys.executable, "scripts/run_checks.py", "--registry", str(registry), "--record", str(record)],
        cwd=ROOT, capture_output=True, text=True,
    )
    assert completed.returncode == 0, completed.stderr
    written = json.loads(record.read_text(encoding="utf-8"))
    assert written["checks"]["planted-json-tail"]["exit"] == 3
    assert written["checks"]["planted-json-tail"]["reason"] == "the planted film /tmp/nowhere.mp4 is not on this box"
    assert written["checks"]["planted-json-only"]["reason"] == "no reason given"
