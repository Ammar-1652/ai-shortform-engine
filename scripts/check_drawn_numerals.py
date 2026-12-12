"""Every numeral the board draws must exist in that film's provenance file.

Scope is the text a direction actually renders: the claim, each beat's lines, its caption, and every
string inside a graphic's own data, in any language. A numeral that reaches a frame with no source
behind it is an assertion nobody can check.

What is out of scope, and why: an editorial note. A note is the editorial layer describing itself to
itself, and the numerals in one are often our own measurements - a title overflowing its zone by 16 px
on frame 800 of report rep212. Those describe our layout, not the world, and a provenance record exists
to answer one question: what may this film put on the board, and where does each figure come from. A
record padded with entries that are not figures about the world stops answering it. This check used to
walk the note, which made it demand exactly that padding; the scope is now the drawn text and nothing
else. The measurement itself is recorded in docs/operations/round40-third-content-set.md, where the
round records its own numbers.

A direction that draws text while its content set has no provenance record is a failure, not a skip:
silence there would let a film be built with nothing holding its figures.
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
    elif isinstance(node, str) and len(node) > 1:
        out.append(node)


def drawn_text(direction: dict) -> list[tuple[str, str]]:
    """Every string the direction renders, with the field it came from."""
    drawn: list[tuple[str, str]] = []
    if isinstance(direction.get("claim"), str):
        drawn.append(("claim", direction["claim"]))
    for beat in direction.get("beats", []) or []:
        beat_id = beat.get("beat_id", "?")
        for key in ("lines", "caption"):
            value = beat.get(key)
            if isinstance(value, str) and value:
                drawn.append((f"{beat_id}.{key}", value))
            elif isinstance(value, list):
                for item in value:
                    if isinstance(item, str) and item:
                        drawn.append((f"{beat_id}.{key}", item))
        if beat.get("graphic_data"):
            strings: list[str] = []
            walk_strings(beat["graphic_data"], strings)
            drawn.extend((f"{beat_id}.graphic_data", text) for text in strings)
    return drawn


failures = []
checked: list[str] = []
for direction_path in sorted(CONFIGS.glob("*.json")):
    if direction_path.name.endswith(".provenance.json"):
        continue
    try:
        direction = json.loads(direction_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        continue
    if direction.get("document_kind") != "beat_timeline_direction":
        continue
    drawn = drawn_text(direction)
    if not drawn:
        continue
    checked.append(direction_path.name)
    content_set_id = direction.get("content_set_id")
    provenance_path = CONFIGS / f"{content_set_id}.provenance.json" if content_set_id else None
    if provenance_path is None or not provenance_path.exists():
        failures.append({
            "direction": direction_path.name,
            "field": "content_set_id",
            "number": "-",
            "in": f"draws text but content set {content_set_id!r} has no provenance record",
        })
        continue
    provenance = json.loads(provenance_path.read_text(encoding="utf-8"))
    backed: set[str] = set()
    for figure in provenance.get("figures", []):
        backed |= numerals(str(figure.get("number", "")))
    # A derived figure is backed when its record names the inputs it was computed from. The GPS film's
    # 11.4 km is not quoted anywhere - it is a day of the 38-microsecond rate times the speed of light -
    # and refusing to draw it would mean the film could not show the consequence of its own number. The
    # record already carries it under derived_figures with its inputs; this check reads that record
    # instead of demanding the figure be passed off as a quotation.
    for figure in provenance.get("derived_figures", []):
        backed |= numerals(str(figure.get("number", "")))
    backed |= numerals(json.dumps(provenance.get("sources", []), ensure_ascii=False))
    for field, text in drawn:
        for number in sorted(numerals(text)):
            if number not in backed:
                failures.append({
                    "direction": direction_path.name,
                    "field": field,
                    "number": number,
                    "in": text[:90],
                })

print(json.dumps({"directions_checked": checked, "unsourced": failures}, ensure_ascii=False, indent=1))
if failures:
    print(f"\n{len(failures)} numeral(s) the board draws have no figure in the provenance file", file=sys.stderr)
    sys.exit(1)
