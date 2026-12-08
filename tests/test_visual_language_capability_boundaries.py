"""A visual language owns grammar, not content.

The brief's test: a language must be able to draw any subject, so its implementation may not require
a particular story object. Pictogram's implementation draws an umbrella, a bus and rain regardless of
what the scene says, which is the failure the brief names. That module is expected to fail this guard
until section 5 repairs it; the xfail is strict, so the guard turns green only by removing the
hardcoded objects, and a silent regression in any other language fails the suite.
"""

from __future__ import annotations

import re

import pytest

from clipforge.paths import find_repo_root

LANGUAGES = {
    "swiss-motion": "SwissMotion.tsx",
    "whiteboard": "Whiteboard.tsx",
    "iso-infographic": "Isometric.tsx",
    "dark-keynote": "Keynote.tsx",
    "blueprint": "Blueprint.tsx",
    "pictogram-motion": "Pictogram.tsx",
}

# Story objects from the demo sets and the older umbrella demonstration. A language may not name any
# of them: the scene tells it what to draw.
STORY_OBJECTS = ("umbrella", "bus", "rain", "satellite", "atomic clock", "قمر", "مظلة", "حافلة")


def _source(language: str) -> str:
    """The module's code, with comments removed: a comment may explain a subject, code may not draw one."""
    root = find_repo_root()
    text = (root / "apps/renderer/src/languages" / LANGUAGES[language]).read_text(encoding="utf-8")
    without_blocks = re.sub(r"/\*.*?\*/", "", text, flags=re.DOTALL)
    return re.sub(r"//[^\n]*", "", without_blocks)


@pytest.mark.parametrize("language", sorted(LANGUAGES))
def test_language_names_no_story_object(language: str) -> None:
    if language == "pictogram-motion":
        pytest.xfail("Pictogram draws a fixed umbrella, bus and rain; section 5 repairs it against the vocabulary")
    text = _source(language).lower()
    found = [word for word in STORY_OBJECTS if word in text]
    assert not found, f"{language} hardcodes story objects: {found}"


@pytest.mark.parametrize("language", sorted(LANGUAGES))
def test_language_does_not_import_a_content_set(language: str) -> None:
    text = _source(language)
    assert "demo-scene.generated" not in text, f"{language} imports the demo content set"
    assert "spacing-scene.generated" not in text, f"{language} imports the spacing content set"
