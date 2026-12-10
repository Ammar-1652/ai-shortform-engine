"""Two quantities on one axis must be counted on the same base.

A share pair, a curve and a range all put two or more quantities in one graphic element, and the eye
reads them against each other whether or not the direction meant it. Ten percent of global space
heating and sixty percent of Norway's buildings are both percentages and they are shares of different
things; drawn as a pair of bars they claim a comparison neither source makes. This check refuses that.

WHAT THE BASE IS, exactly, because this is the line the rule stands on and the next person will want to
move it. The base is the population and the unit. Two shares of the same measure, on the same
population, at two values of one parameter, are one base: the parameter is the axis, and its value
belongs in the quantity's own label. A one-week test delay and a one-year test delay are the same
population and the same unit read at two values of the delay parameter, so a range may put them side by
side - that is what a range is for - and the reader can tell them apart because each label says its own
delay. Ten percent of the world's space heating needs and sixty percent of Norway's buildings are two
different populations, and no label makes those comparable. A rule that bit on any difference at all
would refuse every range beat and would be answering a question nobody asked.

WHAT IT REQUIRES, for every graphic in every direction:
- every quantity declares the base it is counted on, in words, and every quantity in one graphic
  declares the same base;
- a quantity whose parameter is part of what it means declares that parameter as the exact substring
  of its own label which names it, and the substring has to be in the label. If one quantity in a
  graphic declares a parameter, every quantity in that graphic has to: a share read at a delay next to
  a share that does not say what it was read at is a trend with its axis left off.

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


def quantities(graphic: dict) -> list[tuple[str, str, str, dict | None]]:
    """(what it is, its base, its label, its declared parameter) for every quantity in the graphic."""
    out: list[tuple[str, str, str, dict | None]] = []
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
            parameter = item.get("parameter")
            out.append((what, str(item.get("denominator", "") or ""), label, parameter if isinstance(parameter, dict) else None))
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
        bases = {base for _, base, _, _ in items if base}
        parameters = [parameter for _, _, _, parameter in items if parameter]
        if parameters and len(parameters) != len(items):
            missing = [label or what for what, _, label, parameter in items if not parameter]
            failures.append({
                "direction": path.name,
                "beat": beat.get("beat_id"),
                "graphic": graphic.get("kind"),
                "quantity": ", ".join(missing),
                "problem": "another quantity in this graphic declares the parameter it was read at and this one does not",
                "bases": sorted(bases),
            })
        for what, base, label, parameter in items:
            if parameter:
                named = str(parameter.get("named_in_label", "") or "")
                if named and named not in label:
                    failures.append({
                        "direction": path.name,
                        "beat": beat.get("beat_id"),
                        "graphic": graphic.get("kind"),
                        "quantity": label or what,
                        "problem": (
                            f"declares the parameter {named!r} but its own label does not name it; "
                            "the reader cannot see which value of the axis this quantity was read at"
                        ),
                        "bases": sorted(bases),
                    })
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
                "quantity": ", ".join(label or what for what, _, label, _ in items),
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
        elif failure["problem"] != "no base declared":
            print(
                f"\n{failure['direction']} {failure['beat']} ({failure['graphic']}): "
                f"{failure['quantity']!r} {failure['problem']}",
                file=sys.stderr,
            )
        else:
            print(
                f"\n{failure['direction']} {failure['beat']} ({failure['graphic']}): "
                f"{failure['quantity']!r} declares no base",
                file=sys.stderr,
            )
    sys.exit(1)
