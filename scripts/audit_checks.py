"""Audit the check registry against the repo.

Three ways a gate goes silent, all of them failures here:
  1. a check file exists that the registry does not know about;
  2. a registered check's implementing file is gone;
  3. a *.generated.* file has no generator, or names one that is not there.

A file named generated that was written by hand is the purest form of the class: its name
asserts a provenance it does not have. Such files are listed with a reason rather than
dropped, so the audit says what is outstanding instead of going green over it.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REGISTRY = ROOT / "scripts" / "checks.json"
# The gate itself is not a check, and a measure-* script writes a table rather than judging one.
CHECK_GLOBS = ("scripts/check_*.py", "scripts/verify_*.py", "scripts/prove_*.py",
               "apps/renderer/scripts/verify-*.mjs")


def main() -> int:
    data = json.loads(REGISTRY.read_text(encoding="utf-8"))
    checks = data.get("checks", [])
    problems: list[str] = []
    outstanding: list[str] = []

    known = {entry.get("file") for entry in checks}
    for pattern in CHECK_GLOBS:
        for path in sorted(ROOT.glob(pattern)):
            if not path.is_file():
                continue
            rel = path.relative_to(ROOT).as_posix()
            if rel in known:
                continue
            problems.append(f"check not in the registry: {rel}")

    for entry in checks:
        target = ROOT / str(entry.get("file", ""))
        if not target.exists():
            problems.append(f"registered check whose file is gone: {entry.get('name')} -> {entry.get('file')}")

    generators = data.get("generators", {})
    excused = {item.get("file"): item.get("reason") for item in data.get("generated_without_generator", [])}
    generated = sorted(
        p.relative_to(ROOT).as_posix()
        for p in ROOT.glob("**/*.generated.*")
        if "node_modules" not in p.parts and p.is_file()
    )
    for rel in generated:
        maker = generators.get(rel)
        if maker is None:
            if rel in excused:
                outstanding.append(f"generated without a generator (stated): {rel} - {excused[rel]}")
            else:
                problems.append(f"generated without a generator (unstated): {rel}")
        elif not (ROOT / maker).exists():
            problems.append(f"generated file names a generator that is not there: {rel} -> {maker}")

    for item in outstanding:
        print(f"  outstanding: {item}")
    print(f"registry: {len(checks)} checks, {len(generators)} generated files with a generator, "
          f"{len(generated)} generated files in the repo")
    for problem in problems:
        print(f"  {problem}")
    print("audit: " + ("clean" if not problems else f"{len(problems)} problems"))
    return 0 if not problems else 1


if __name__ == "__main__":
    raise SystemExit(main())
