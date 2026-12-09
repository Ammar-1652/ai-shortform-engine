"""Every numeral in an editorial note must exist in that set's provenance file.

A number in the editorial layer with no source behind it is an assertion nobody can check, and the
caption's numerals are the line a viewer who knows the work reads first. This walks each content set
that has a provenance file, takes every numeral out of its note and its statement strings, and
refuses any that the provenance file does not carry. It is its own check rather than a widening of
the claim lint: the claim lint is about what a film states, this is about what the editorial layer
asserts to itself.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIGS = ROOT / "configs" / "editorial"


def numerals(text: str) -> set[str]:
    found = set()
    for match in re.finditer(r"[0-9][0-9,]*(?:\.[0-9]+)?(?:-[0-9][0-9,]*(?:\.[0-9]+)?)?", text):
        raw = match.group(0)
        # A range keeps its two ends: the provenance records "20-40" as one figure, so both forms count.
        for part in raw.split("-"):
            found.add(part.replace(",", ""))
        found.add(raw.replace(",", ""))
    return found


def walk_strings(node, out):
    if isinstance(node, dict):
        for value in node.values():
            walk_strings(value, out)
    elif isinstance(node, list):
        for value in node:
            walk_strings(value, out)
    elif isinstance(node, str) and len(node) > 3:
        out.append(node)


failures = []
checked = 0
for config_path in sorted(CONFIGS.glob("*.json")):
    provenance_path = config_path.with_suffix(".provenance.json")
    if not provenance_path.exists():
        continue
    checked += 1
    config = json.loads(config_path.read_text(encoding="utf-8"))
    provenance = json.loads(provenance_path.read_text(encoding="utf-8"))

    # What the note and the statements assert.
    asserted: list[str] = []
    if isinstance(config.get("note"), str):
        asserted.append(config["note"])
    for key in ("statements", "statement", "caption", "lines"):
        walk_strings(config.get(key), asserted)

    # What the provenance file can back.
    backed = set()
    for figure in provenance.get("figures", []):
        backed |= numerals(str(figure.get("number", "")))
    walk_strings(provenance.get("sources"), [])
    sources_text = json.dumps(provenance.get("sources", []), ensure_ascii=False)
    backed |= numerals(sources_text)

    for text in asserted:
        for number in sorted(numerals(text)):
            if number not in backed:
                failures.append({"config": config_path.name, "number": number, "in": text[:90]})

uncovered = sorted(
    path.name for path in CONFIGS.glob("*.json") if not path.name.endswith(".provenance.json") and not path.with_suffix(".provenance.json").exists()
)
print(json.dumps({"configs_checked": checked, "configs_without_provenance": uncovered, "unsourced": failures}, ensure_ascii=False, indent=1))
if failures:
    print(f"\n{len(failures)} numeral(s) in an editorial note have no figure in the provenance file", file=sys.stderr)
    sys.exit(1)
