"""A direction must cover the film it authorizes, not merely hash into it."""

from types import SimpleNamespace

from clipforge.hero.visual_language_production import direction_interval_problem


def _direction(language: str, start_us: int, end_us: int, selected: str = "option-b"):
    graphic = SimpleNamespace(
        template="visual_language",
        parameters=SimpleNamespace(visual_language=language),
        interval=SimpleNamespace(output_start_us=start_us, output_end_us=end_us),
    )
    option = SimpleNamespace(option_id=selected, motion_graphics=[graphic])
    other = SimpleNamespace(option_id="option-a", motion_graphics=[])
    return SimpleNamespace(options=[other, option], selected_option_id=selected)


def test_a_graphic_that_spans_the_film_covers_it():
    assert direction_interval_problem(_direction("swiss-motion", 0, 19_000_000), language="swiss-motion", frames=569, fps=30) is None


def test_an_interval_that_ends_before_the_film_is_refused_with_the_numbers():
    problem = direction_interval_problem(_direction("swiss-motion", 0, 8_000_000), language="swiss-motion", frames=569, fps=30)
    assert problem is not None
    assert "8000000" in problem and "18966667" in problem and "569 frames" in problem


def test_a_direction_for_another_language_is_refused():
    problem = direction_interval_problem(_direction("swiss-motion", 0, 19_000_000), language="whiteboard", frames=582, fps=30)
    assert problem is not None and "no visual_language graphic for whiteboard" in problem


def test_a_graphic_that_starts_late_is_refused():
    problem = direction_interval_problem(_direction("swiss-motion", 1_000_000, 19_000_000), language="swiss-motion", frames=569, fps=30)
    assert problem is not None and "1000000..19000000" in problem
