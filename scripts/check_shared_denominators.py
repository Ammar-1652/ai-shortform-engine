"""Two quantities on one axis must be counted on the same base.

A share pair, a curve and a range all put two or more quantities in one graphic element, and the eye
reads them against each other whether or not the direction meant it. Ten percent of global space
heating and sixty percent of Norway's buildings are both percentages and they are shares of different
things; drawn as a pair of bars they claim a comparison neither source makes. This check refuses that.

What it requires, for every graphic in every direction:
- every quantity in a graphic declares the base it is counted on, in words;
- every quantity in the same graphic declares the same base.

The violation names both bases, because the person reading the failure needs to see which two things
were about to be compared.

A graphic with one quantity still declares its base: a single bar with no base named is a number
floating on the board, and the same rule catches it a beat later when a second bar joins it.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIGS = ROOT / "configs" / "editorial"


def quantities(graphic: dict) -> list[tuple[str, str, str]]:
    """(what it is, its base, its label) for every quantity the graphic draws."""
    out: list[tuple[str, str, str]] = []
    for key in ("points", "values", "spans"):
        for item in graphic.get(key, []) or []:
            if not isinstance(item, dict):
                continue
            label = str(item.get("label", "") or item.get("value", ""))
            if key == "spans":
                what = f"span {item.get('from_share')}..{item.get('to_share')}"
            elif key == "points":
                what = f"point {item.get('value')}"
            else:
                what = f"value {item.get('value')}"
            out.append((what, str(item.get("denominator", "") or ""), label))
    return out


failures = []
checked = 0
for path in sorted(CONFIGS.glob("*.json")):
    if path.name.endswith(".provenance.json"):
        continue
    try:
        direction = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        continue
    if direction.get("document_kind") != "beat_timeline_direction":
        continue
    for beat in direction.get("beats", []) or []:
        graphic = beat.get("graphic_data")
        if not isinstance(graphic, dict):
            continue
        checked += 1
        items = quantities(graphic)
        bases = {base for _, base, _ in items if base}
        for what, base, label in items:
            if not base:
                failures.append({
                    "direction": path.name,
                    "beat": beat.get("beat_id"),
                    "graphic": graphic.get("kind"),
                    "quantity": label or what,
                    "problem": "no base declared",
                    "bases": sorted(bases),
                })
        if len(bases) > 1:
            first = sorted(bases)
            failures.append({
                "direction": path.name,
                "beat": beat.get("beat_id"),
                "graphic": graphic.get("kind"),
                "quantity": ", ".join(label or what for what, _, label in items),
                "problem": "two quantities in one graphic are counted on different bases",
                "bases": first,
            })

print(json.dumps({"graphics_checked": checked, "violations": failures}, ensure_ascii=False, indent=1))
if failures:
    for failure in failures:
        if len(failure["bases"]) > 1:
            print(
                f"\n{failure['direction']} {failure['beat']} ({failure['graphic']}): "
                f"two quantities in one graphic, counted on different bases: "
                f"{failure['bases'][0]!r} and {failure['bases'][1]!r}",
                file=sys.stderr,
            )
        else:
            print(
                f"\n{failure['direction']} {failure['beat']} ({failure['graphic']}): "
                f"{failure['quantity']!r} declares no base",
                file=sys.stderr,
            )
    sys.exit(1)
