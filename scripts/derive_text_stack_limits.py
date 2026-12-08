"""Derive the placeable text-stack limits from the planner envelope.

Sweeps one parameter at a time from the reviewed default up to the published schema maximum, holding the
others at their reviewed defaults, and reports the largest value whose trajectory still fits the platform
lane. The renderer's own fit check is swept separately by the companion vitest probe, because it needs the
measured block rather than the declared box.
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from clipforge.schemas.motion_catalog import MotionGraphicParameters
from clipforge.schemas.advanced import motion_graphic_occupied_bounds

BOX = {"x": 48, "y": 600, "width": 984, "height": 420}
DEFAULTS = {
    "depth_px": 18,
    "layer_count": 4,
    "perspective_permille": 900,
    "rotation_x_deg": 0,
    "rotation_y_deg": 8,
}
LANE = (270, 1320)


def fits(**overrides: int) -> tuple[bool, int, int]:
    values = {**DEFAULTS, **overrides}
    parameters = MotionGraphicParameters(parameter_set="text_stack_3d", duration_frames=12, **values)
    _left, top, _right, bottom = motion_graphic_occupied_bounds(
        template="text_stack_3d",
        x=BOX["x"],
        y=BOX["y"],
        width=BOX["width"],
        height=BOX["height"],
        parameters=parameters,
        safe_region_id="platform-resilient-portrait-v1",
    )
    return LANE[0] <= top and bottom <= LANE[1], top, bottom


def sweep(name: str, low: int, high: int, step: int = 1) -> None:
    largest = None
    for value in range(low, high + 1, step):
        ok, top, bottom = fits(**{name: value})
        if ok:
            largest = value
        else:
            print(f"{name}={value}: refused, occupied {top}-{bottom}")
            break
    print(f"{name}: largest placeable {largest} (published max {high})")


def main() -> int:
    ok, top, bottom = fits()
    print(f"reviewed defaults: {'fits' if ok else 'refused'} occupied {top}-{bottom}")
    sweep("depth_px", 18, 80)
    sweep("layer_count", 4, 8)
    sweep("perspective_permille", 900, 1400, 50)
    sweep("rotation_x_deg", 0, 20)
    sweep("rotation_y_deg", 8, 20)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
