"""The text-stack envelope, checked on both sides of the render boundary.

The numbers in these tests are the ones measured from the renderer while deriving the admitted
maxima, so the Python check cannot drift away from what the renderer actually refuses.
"""

from __future__ import annotations

import pytest

from clipforge.hero.creative_layout import text_stack_content_box
from clipforge.schemas.motion_catalog import MotionGraphicParameters

REVIEWED = {
    "depth_px": 18,
    "layer_count": 4,
    "perspective_permille": 900,
    "rotation_x_deg": 0,
    "rotation_y_deg": 8,
}


def box(**overrides: int) -> tuple[int, int]:
    values = {**REVIEWED, **overrides}
    content = text_stack_content_box(width=984, height=420, **values)
    return content.content_width, content.content_height


def test_reviewed_configuration_keeps_a_content_box() -> None:
    width, height = box()
    assert width > 0 and height > 0
    assert (width, height) == (829, 127)


def test_combination_of_single_axis_maxima_is_refused_with_the_renderer_numbers() -> None:
    with pytest.raises(ValueError, match=r"433x539px of room inside a 984x420px box"):
        box(depth_px=30, layer_count=6, perspective_permille=1400, rotation_x_deg=-13, rotation_y_deg=13)


def test_each_admitted_maximum_survives_on_its_own() -> None:
    assert box(depth_px=30)
    assert box(layer_count=6)
    assert box(rotation_y_deg=13)
    assert box(rotation_x_deg=13)


@pytest.mark.parametrize(
    "field,value",
    [("depth_px", 31), ("layer_count", 7), ("rotation_x_deg", 14), ("rotation_y_deg", 14)],
)
def test_published_maxima_stop_where_the_renderer_stopped(field: str, value: int) -> None:
    with pytest.raises(ValueError):
        MotionGraphicParameters(parameter_set="text_stack_3d", **{field: value})


def test_depth_beyond_the_perspective_limit_is_refused() -> None:
    # 6 layers at 80 px reach 480 px into a 900 px perspective, whose limit is 450 px.
    with pytest.raises(ValueError, match="depth cannot fit"):
        box(depth_px=80, layer_count=6)
