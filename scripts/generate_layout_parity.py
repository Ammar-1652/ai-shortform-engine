"""Generate the sticky-grid parity cases that both resolvers must reproduce.

The shared fixtures are hand-written examples. This generator adds the two things hand-written
cases miss: the boundaries of every admitted limit, and a deterministic sweep of representative
inputs. It is seeded and reproducible, so the committed JSON is a checked artifact rather than a
sample someone happened to pick. Expected values come from the Python resolver; the renderer test
then has to agree with them, and refusal cases record which rule fired so the two sides have to
refuse for the same reason, not merely refuse.

    python scripts/generate_layout_parity.py            # rewrite the parity file
    python scripts/generate_layout_parity.py --check     # fail if the committed file is stale
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from clipforge.hero.creative_layout import (
    CARD_MAX_COUNT,
    CARD_MIN_PX,
    GAP_MAX_PX,
    CreativeLayoutError,
    resolve_sticky_grid_layout,
)

OUTPUT_PATH = Path("apps/renderer/src/hero/creative-layout.parity.json")
SEED = 20261208


def reason_for(message: str) -> str:
    """Which rule refused the case, in a form both languages can assert."""

    if message.startswith("sticky grid axis"):
        return "axis"
    if message.startswith("sticky grid supports"):
        return "count"
    if message.startswith("sticky grid gap"):
        return "gap"
    if message.startswith("sticky grid box"):
        return "box"
    if message.startswith("sticky grid cards cannot fit"):
        return "cannot-fit"
    raise SystemExit(f"unclassified refusal: {message}")


def expected_for(case: dict) -> dict:
    try:
        layout = resolve_sticky_grid_layout(
            axis=case["axis"],
            count=case["count"],
            gap_px=case["gapPx"],
            width=case["width"],
            height=case["height"],
        )
    except CreativeLayoutError as error:
        return {"rejects": True, "reason": reason_for(str(error))}
    return {
        "expected": {
            "cardWidth": layout.card_width,
            "cardHeight": layout.card_height,
            "entryTravelPx": layout.entry_travel_px,
            "cards": [
                {
                    "index": card.index,
                    "left": card.left,
                    "top": card.top,
                    "width": card.width,
                    "height": card.height,
                }
                for card in layout.cards
            ],
            "contentWidth": layout.content_width,
            "contentHeight": layout.content_height,
            "occupiedLeft": layout.occupied_left,
            "occupiedTop": layout.occupied_top,
            "occupiedRight": layout.occupied_right,
            "occupiedBottom": layout.occupied_bottom,
        }
    }


def minimum_along(count: int, gap_px: int) -> int:
    return CARD_MIN_PX * count + gap_px * (count - 1)


def boundary_cases() -> list[dict]:
    cases: list[dict] = []
    for axis in ("x", "y"):
        for count in range(1, CARD_MAX_COUNT + 1):
            for gap_px in (0, 12, GAP_MAX_PX):
                exact = minimum_along(count, gap_px)
                short = exact - 1
                over = exact + 1
                variants = (
                    (exact, "exact-minimum"),
                    (short, "one-pixel-short"),
                    (over, "one-pixel-over"),
                )
                for along, suffix in variants:
                    cases.append(
                        {
                            "name": f"boundary-{axis}-{count}cards-gap{gap_px}-{suffix}",
                            "axis": axis,
                            "count": count,
                            "gapPx": gap_px,
                            "width": along if axis == "x" else 640,
                            "height": along if axis == "y" else 640,
                        }
                    )
    cases.extend(
        [
            {"name": "limit-count-zero", "axis": "x", "count": 0, "gapPx": 0, "width": 600, "height": 300},
            {
                "name": "limit-count-too-many",
                "axis": "x",
                "count": CARD_MAX_COUNT + 1,
                "gapPx": 0,
                "width": 900,
                "height": 300,
            },
            {"name": "limit-gap-negative", "axis": "x", "count": 2, "gapPx": -1, "width": 600, "height": 300},
            {
                "name": "limit-gap-too-wide",
                "axis": "x",
                "count": 2,
                "gapPx": GAP_MAX_PX + 1,
                "width": 600,
                "height": 300,
            },
            {"name": "limit-box-zero-width", "axis": "x", "count": 1, "gapPx": 0, "width": 0, "height": 300},
            {"name": "limit-box-zero-height", "axis": "y", "count": 1, "gapPx": 0, "width": 300, "height": 0},
            {"name": "limit-axis-unknown", "axis": "z", "count": 2, "gapPx": 0, "width": 600, "height": 300},
            {"name": "fractional-count", "axis": "x", "count": 2.5, "gapPx": 0, "width": 600, "height": 300},
            {"name": "fractional-gap", "axis": "x", "count": 2, "gapPx": 24.5, "width": 600, "height": 300},
            {"name": "fractional-box", "axis": "x", "count": 2, "gapPx": 24, "width": 600.5, "height": 300},
            {"name": "boolean-count", "axis": "x", "count": True, "gapPx": 0, "width": 600, "height": 300},
        ]
    )
    return cases


class Generator:
    """A tiny reproducible generator; no `random` so the stream cannot change between versions."""

    def __init__(self, seed: int) -> None:
        self.state = seed

    def next_int(self, low: int, high: int) -> int:
        self.state = (self.state * 6364136223846793005 + 1442695040888963407) % (1 << 64)
        return low + (self.state >> 33) % (high - low + 1)


def generated_cases(count: int = 48) -> list[dict]:
    generator = Generator(SEED)
    cases: list[dict] = []
    for index in range(count):
        axis = "x" if generator.next_int(0, 1) == 0 else "y"
        cards = generator.next_int(1, CARD_MAX_COUNT)
        gap = generator.next_int(0, GAP_MAX_PX)
        floor = minimum_along(cards, gap)
        first = generator.next_int(max(1, floor - 120), floor + 400)
        second = generator.next_int(max(1, floor - 120), floor + 400)
        cases.append(
            {
                "name": f"generated-{index:02d}-{axis}-{cards}cards-gap{gap}",
                "axis": axis,
                "count": cards,
                "gapPx": gap,
                "width": first if axis == "x" else second,
                "height": second if axis == "x" else first,
            }
        )
    return cases


def build() -> dict:
    cases = [{**case, **expected_for(case)} for case in boundary_cases() + generated_cases()]
    return {
        "schema_version": "1.0.0",
        "generator": "scripts/generate_layout_parity.py",
        "seed": SEED,
        "note": (
            "Deterministic parity cases: every admitted limit boundary, the fractional and boolean "
            "inputs the renderer rejects, and a seeded sweep. Expected values come from the Python "
            "resolver; the renderer test must reproduce them and refuse the same cases for the same reason."
        ),
        "cases": cases,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--check", action="store_true", help="fail if the committed file is stale")
    arguments = parser.parse_args()
    rendered = json.dumps(build(), indent=2) + "\n"
    if arguments.check:
        current = OUTPUT_PATH.read_text(encoding="utf-8") if OUTPUT_PATH.is_file() else ""
        if current != rendered:
            print(f"{OUTPUT_PATH} is stale; run scripts/generate_layout_parity.py")
            return 1
        print(f"{OUTPUT_PATH} matches the generator")
        return 0
    OUTPUT_PATH.write_text(rendered, encoding="utf-8")
    print(f"wrote {OUTPUT_PATH}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
