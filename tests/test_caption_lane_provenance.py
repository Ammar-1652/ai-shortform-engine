"""A caption lane must say what it was built from before it certifies anything."""

from clipforge.hero.creative_layout import Box, caption_lane_verdict


def test_a_drawn_lane_certifies() -> None:
    boxes = [Box(left=40, top=1500, width=1000, height=60)]
    verdict = caption_lane_verdict(boxes)
    assert verdict.status == "verified"
    assert verdict.box is not None and verdict.box.top == 1500
    assert "drawn by the renderer" in verdict.describe()


def test_a_modelled_lane_refuses_to_certify_and_names_itself() -> None:
    boxes = [Box(left=40, top=1500, width=1000, height=60)]
    verdict = caption_lane_verdict(boxes, ("caption-01", "caption-02"))
    assert verdict.status == "collision_unverified"
    # The lane is still usable for placing a graphic; what it cannot do is report no collision.
    assert verdict.box is not None
    assert "caption-01" in verdict.describe() and "caption-02" in verdict.describe()
    assert "plate model" in verdict.describe()


def test_no_captions_is_its_own_state_not_a_silent_pass() -> None:
    verdict = caption_lane_verdict([])
    assert verdict.status == "no_captions"
    assert verdict.box is None
