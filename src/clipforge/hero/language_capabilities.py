"""What a language honours: the direction fields that reach its film, as data the build reads.

A direction can express more than a given language can draw. Until this module existed, a field a
language did not draw was dropped in silence: `beat.comparison` was never read by the swiss fixture
renderer, and `beat.relation_ids` reached the props as node and edge ids that nothing drew. A reader of
the direction believed both, and the film ignored both.

The rule this module makes checkable: a language declares the fields it honours, and a direction that
sets anything else fails the build with the field, the value and the language named. A language that
cannot draw something says so by omitting it from its list, rather than by drawing nothing and saying
nothing.
"""
from __future__ import annotations

# Every field path a beat can carry. A language's list is a subset of these, and the difference is the
# set of decisions that language refuses rather than ignores.
BEAT_FIELDS = (
    "beat.evidence_ids",
    "beat.relation_ids",
    "beat.relation_role",
    "beat.relation_note",
    "beat.claim_word",
    "beat.display_mode",
    "beat.display_number",
    "beat.display_values",
    "beat.frame_mode",
    "beat.draws",
    "beat.must_not_draw",
    "beat.graphic.drawn_as",
    "beat.graphic.start_us",
    "beat.graphic.end_us",
    "beat.graphic.start_word_id",
)

# The swiss motion fixture draws a beat's page: a written sentence, a drawn number, or a comparison pair,
# stacked, solo or on a drawing field. It does not draw a relation graph, so `relation_ids` is not on its
# list. Everything else it either draws or checks.
_SWISS = frozenset(BEAT_FIELDS) - {"beat.relation_ids"}

# The blueprint draws its plates and the relation edges between them, so a relation id is a decision it
# honours. It has no comparison pair and no sentence page.
_BLUEPRINT = frozenset({
    "beat.evidence_ids",
    "beat.relation_ids",
    "beat.relation_role",
    "beat.relation_note",
    "beat.claim_word",
    "beat.display_mode",
    "beat.display_number",
    "beat.frame_mode",
    "beat.draws",
    "beat.graphic.drawn_as",
    "beat.graphic.start_us",
    "beat.graphic.end_us",
})

HONOURED: dict[str, frozenset[str]] = {
    "swiss-motion-fixture": _SWISS,
    "blueprint": _BLUEPRINT,
}


def honoured_fields(language: str) -> frozenset[str]:
    """The fields this language honours, or a refusal: an undeclared language honours nothing."""
    if language not in HONOURED:
        raise KeyError(
            f"language {language!r} declares no honoured fields; add it to language_capabilities.HONOURED "
            "before a direction can be built for it"
        )
    return HONOURED[language]


def _set_fields(beat) -> list[str]:
    """The field paths this beat actually sets, as opposed to carrying at their default."""
    set_fields: list[str] = []
    if beat.evidence_ids:
        set_fields.append("beat.evidence_ids")
    if beat.relation_ids:
        set_fields.append("beat.relation_ids")
    if beat.relation_role != "as_recorded":
        set_fields.append("beat.relation_role")
    if beat.relation_note:
        set_fields.append("beat.relation_note")
    if beat.claim_word:
        set_fields.append("beat.claim_word")
    if beat.display_mode != "number_only":
        set_fields.append("beat.display_mode")
    if beat.display_number:
        set_fields.append("beat.display_number")
    if beat.display_values:
        set_fields.append("beat.display_values")
    if beat.frame_mode != "stacked":
        set_fields.append("beat.frame_mode")
    if beat.draws:
        set_fields.append("beat.draws")
    if beat.must_not_draw:
        set_fields.append("beat.must_not_draw")
    if beat.graphic is not None:
        if beat.graphic.drawn_as != "none":
            set_fields.append("beat.graphic.drawn_as")
        set_fields.append("beat.graphic.start_us")
        set_fields.append("beat.graphic.end_us")
        if beat.graphic.start_word_id:
            set_fields.append("beat.graphic.start_word_id")
    return set_fields


def unhonoured(direction) -> list[str]:
    """Every field this direction sets that its language does not honour, one message per field."""
    honoured = honoured_fields(direction.language)
    problems: list[str] = []
    for beat in direction.beats:
        for field in _set_fields(beat):
            if field in honoured:
                continue
            problems.append(
                f"{beat.beat_id}: sets {field}, and the language {direction.language!r} does not honour it. "
                f"That language draws {sorted(honoured)}; a decision outside that list would be dropped in "
                "silence, so it is refused here instead"
            )
    return problems
