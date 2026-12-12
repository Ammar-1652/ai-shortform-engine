"""A direction for the synthetic fixture, with the omissions and refusals made data.

This is the fixture-scoped direction contract, not a replacement for DirectionDocument. It exists so a
direction can be authored against a declared alignment that has no TimeMap, no candidate and no real
speech, and so the four things the direction must be able to say are checkable rather than prose:
which evidence each beat uses, which evidence it drops and why, when the film is deliberately silent,
and which relation the beat is actually asserting.

Refusals, all of them checks rather than conventions:
- every evidence item in the content set appears in a beat or is named in an omission (A);
- every graphic names the beat it belongs to (B);
- a quiet interval names its beat and its reason (C);
- a beat cites a relation id the content set actually holds (D);
- a graphic interval sits inside its beat's interval and starts no earlier than the word that makes its
  claim (E, the editorial rule);
- a beat that reads a relation differently from the content set must say so and say why.
"""

from __future__ import annotations

from typing import Literal, Self

from pydantic import Field, model_validator

from clipforge.hero.content_binding import ContentSetRebind, require_rebind_tail
from clipforge.schemas.common import EntityId, Microseconds, Versioned

_SHA = r"^[0-9a-f]{64}$"
# The tolerance is not written here. It is the detection window, which belongs to the detector, and the
# caller has to hand it in from there: a literal next to the check would keep its value while the window
# moved, and the refusal would start lying in one direction or the other.


def edge_id(edge: dict) -> str:
    """A stable id for a content-set relation, derived from what the relation connects."""
    return f"{edge['from']}.{edge['to']}:{edge['relation']}"


class DirectionGraphic(Versioned):
    """What a beat draws. No device, building or boiler may be drawn anywhere in this direction."""

    graphic_id: EntityId
    beat_id: EntityId
    shows: str = Field(min_length=1, max_length=300)
    start_us: Microseconds
    end_us: Microseconds
    start_word_id: EntityId | None = None
    drawn_as: Literal["transfer", "range", "share_bar", "share_pair", "none"] = "none"

    @model_validator(mode="after")
    def interval_is_positive(self) -> Self:
        if self.end_us <= self.start_us:
            raise ValueError(f"{self.graphic_id}: a graphic interval must be positive")
        return self


class DirectionQuiet(Versioned):
    """A deliberate silence. The film may hold still here and nowhere else."""

    quiet_id: EntityId
    beat_id: EntityId
    start_us: Microseconds
    end_us: Microseconds
    reason: str = Field(min_length=1, max_length=300)

    @model_validator(mode="after")
    def interval_is_positive(self) -> Self:
        if self.end_us <= self.start_us:
            raise ValueError(f"{self.quiet_id}: a quiet interval must be positive")
        return self


class QuotedSpan(Versioned):
    """A character range of one quoted source sentence, cited by a beat or dropped by an omission."""

    span_id: EntityId
    start_char: int = Field(ge=0)
    end_char: int = Field(gt=0)
    cited_by_beat: EntityId | None = None
    omitted_by: EntityId | None = None

    @model_validator(mode="after")
    def exactly_one_owner(self) -> Self:
        if (self.cited_by_beat is None) == (self.omitted_by is None):
            raise ValueError(f"{self.span_id}: a span is either cited by a beat or dropped by an omission")
        if self.end_char <= self.start_char:
            raise ValueError(f"{self.span_id}: a span must be a non-empty character range")
        return self


class EvidenceQuote(Versioned):
    """One quoted source sentence, held verbatim, divided into spans with no gap and no overlap."""

    evidence_id: EntityId
    quoted_text: str = Field(min_length=1)
    locator: str = Field(min_length=1, max_length=400)
    spans: list[QuotedSpan] = Field(min_length=1)

    @model_validator(mode="after")
    def spans_tile_the_quote(self) -> Self:
        ordered = sorted(self.spans, key=lambda span: span.start_char)
        cursor = 0
        for span in ordered:
            if span.start_char > cursor:
                raise ValueError(
                    f"{self.evidence_id}: characters {cursor}-{span.start_char} are in no span; "
                    "every part of a quoted sentence is used or dropped by name"
                )
            if span.start_char < cursor:
                raise ValueError(f"{self.evidence_id}: span {span.span_id} overlaps the span before it")
            cursor = span.end_char
        if cursor != len(self.quoted_text):
            raise ValueError(
                f"{self.evidence_id}: spans stop at {cursor} of {len(self.quoted_text)} characters"
            )
        return self


class DirectionConstraint(Versioned):
    """A rule this direction declares about its own film.

    A refusal hardcoded in the compiler is a universal law nobody voted for; a constraint declared
    here is a creative decision that can be inspected, attributed and dropped by a different
    direction. The compiler enforces what the direction declares and nothing else.
    """

    constraint_id: EntityId
    rule: Literal["display_must_not_reproduce_spoken_line", "no_comparator_without_a_declared_pair"]
    applies_to_beats: list[EntityId] = Field(default_factory=list)
    reason: str = Field(min_length=1, max_length=300)
    decided_by: str = Field(min_length=1, max_length=120)


class EvidenceGap(Versioned):
    """A beat that no evidence in the content set supports. Named here rather than left empty."""

    gap_id: EntityId
    beat_id: EntityId
    needed: str = Field(min_length=1, max_length=300)
    reason: str = Field(min_length=1, max_length=300)


class DirectionOmission(Versioned):
    """Evidence the direction drops, with the reason and the hand that decided it."""

    omission_id: EntityId
    evidence_id: EntityId
    dropped: str = Field(min_length=1, max_length=300)
    reason: str = Field(min_length=1, max_length=300)
    decided_by: str = Field(min_length=1, max_length=120)
    quote_span_id: EntityId


class EditorialExclusion(Versioned):
    """Something the wider source contains that this film chose not to say.

    Not an omission: it was never inside the quoted evidence, so it cannot be proven against a held
    text and it does not pretend to be. It is recorded because a choice the film made has to be
    visible, while an omission is a claim about a text we hold and has to be checkable.
    """

    exclusion_id: EntityId
    evidence_id: EntityId
    not_said: str = Field(min_length=1, max_length=300)
    reason: str = Field(min_length=1, max_length=300)
    decided_by: str = Field(min_length=1, max_length=120)


class DisplayValue(Versioned):
    """One side of a drawn comparison: the value, and the label that says what it counts.

    A comparison is two values, not a sentence with numbers in it. The direction declares the pair so
    the frame can draw two things of equal weight side by side; the words of the comparison are the
    picture, not a caption explaining one.
    """

    value: str = Field(min_length=1, max_length=40)
    label: str = Field(default="", max_length=40)


class DirectionBeatSpec(Versioned):
    """One beat: its words, the evidence it uses, the relation it asserts, what it draws."""

    beat_id: EntityId
    evidence_ids: list[EntityId] = Field(default_factory=list)
    relation_ids: list[EntityId] = Field(default_factory=list)
    relation_role: Literal["as_recorded", "counters_objection", "independent_evidence"] = "as_recorded"
    relation_note: str = ""
    claim_word: str = Field(min_length=1, max_length=80)
    display_mode: Literal["number_only", "sentence", "comparison", "none"] = "number_only"
    display_number: str = ""
    display_values: list[DisplayValue] = Field(default_factory=list, max_length=2)
    frame_mode: Literal["stacked", "solo", "graphic"] = "stacked"
    draws: str = Field(min_length=1, max_length=300)
    must_not_draw: list[str] = Field(default_factory=list)
    graphic: DirectionGraphic | None = None

    @model_validator(mode="before")
    @classmethod
    def comparison_has_one_home(cls, values):
        """`comparison` used to be a second way to say what display_mode already says. It is gone."""
        if isinstance(values, dict) and "comparison" in values:
            raise ValueError(
                f"{values.get('beat_id', 'this beat')}: `comparison` is no longer a direction field. "
                "Whether a beat draws one value or a pair is said once, in display_mode: use "
                "display_mode 'comparison' for a pair and any other display_mode for a single value"
            )
        return values

    @model_validator(mode="after")
    def the_display_policy_is_answerable(self) -> Self:
        if self.display_mode == "number_only" and not self.display_number.strip():
            raise ValueError(f"{self.beat_id}: number_only needs the number it shows")
        if self.display_mode == "sentence" and self.display_number.strip():
            raise ValueError(f"{self.beat_id}: a sentence beat does not also carry a number")
        if self.display_mode == "none" and self.display_number.strip():
            raise ValueError(f"{self.beat_id}: a beat that shows nothing does not carry a number")
        if self.display_mode == "comparison":
            if self.display_number.strip():
                raise ValueError(f"{self.beat_id}: a comparison is two values, not a sentence with numbers in it")
            if len(self.display_values) != 2:
                raise ValueError(f"{self.beat_id}: a comparison needs exactly two values, got {len(self.display_values)}")
            if not self.display_values[0].value.strip() or not self.display_values[1].value.strip():
                raise ValueError(f"{self.beat_id}: both sides of a comparison need a value")
        elif self.display_values:
            raise ValueError(f"{self.beat_id}: only a comparison carries display_values")
        return self

    @model_validator(mode="after")
    def a_graphic_frame_has_something_to_draw(self) -> Self:
        if self.frame_mode == "graphic" and self.graphic is None:
            raise ValueError(
                f"{self.beat_id}: a graphic frame is an index, a title and a drawing field; "
                "a beat that declares one and draws nothing is an empty page with a title on it"
            )
        return self

    @model_validator(mode="after")
    def a_changed_relation_is_declared(self) -> Self:
        if self.relation_role != "as_recorded" and not self.relation_note.strip():
            raise ValueError(f"{self.beat_id}: a beat that reads the relation differently must say why")
        if self.graphic is not None and self.graphic.beat_id != self.beat_id:
            raise ValueError(f"{self.beat_id}: a graphic must name the beat it belongs to")
        return self


class FixtureDirection(Versioned):
    """The direction for one fixture film, with its omissions visible."""

    document_kind: Literal["fixture_direction"] = "fixture_direction"
    direction_id: EntityId
    fixture_id: EntityId
    alignment_id: EntityId
    content_set_id: EntityId
    content_set_sha256: str = Field(pattern=_SHA)
    language: str = Field(min_length=1, max_length=40)
    claim: str = Field(min_length=1, max_length=600)
    beats: list[DirectionBeatSpec] = Field(min_length=1)
    quiet_intervals: list[DirectionQuiet] = Field(default_factory=list)
    evidence_gaps: list[EvidenceGap] = Field(default_factory=list)
    quotes: list[EvidenceQuote] = Field(default_factory=list)
    omissions: list[DirectionOmission] = Field(default_factory=list)
    editorial_exclusions: list[EditorialExclusion] = Field(default_factory=list)
    refusals: list[str] = Field(min_length=1)
    constraints: list[DirectionConstraint] = Field(default_factory=list)
    authored_by: str = Field(min_length=1, max_length=120)
    content_set_rebinds: list[ContentSetRebind] = Field(default_factory=list)
    provenance_note: str = Field(min_length=1, max_length=300)

    @model_validator(mode="after")
    def rebind_tail_is_the_declared_digest(self) -> Self:
        require_rebind_tail(self.direction_id, self.content_set_sha256, self.content_set_rebinds)
        return self

    @model_validator(mode="after")
    def ids_are_unique(self) -> Self:
        for name, values in (
            ("beat", [beat.beat_id for beat in self.beats]),
            ("omission", [omission.omission_id for omission in self.omissions]),
            ("exclusion", [row.exclusion_id for row in self.editorial_exclusions]),
            ("quiet", [quiet.quiet_id for quiet in self.quiet_intervals]),
            ("graphic", [beat.graphic.graphic_id for beat in self.beats if beat.graphic is not None]),
        ):
            if len(set(values)) != len(values):
                raise ValueError(f"{name} ids must be unique")
        return self


def _beat_intervals(direction: FixtureDirection, words_by_beat: dict[str, list]) -> dict[str, tuple[int, int]]:
    return {
        beat.beat_id: (min(word.output_start_us for word in words), max(word.output_end_us for word in words))
        for beat in direction.beats
        if (words := words_by_beat.get(beat.beat_id))
    }


def _held_quotes(provenance: dict) -> dict[str, list[tuple[str, str]]]:
    """The verbatim sentences the provenance record holds, per source id, with their locators."""
    held: dict[str, list[tuple[str, str]]] = {}
    for source in provenance.get("sources", []):
        evidence_id = f"s{source['source_index']}"
        held[evidence_id] = [(row["text"], row["locator"]) for row in source.get("quotes", [])]
    return held


def check_evidence_coverage(direction, content_set: dict, provenance: dict | None = None) -> list[str]:
    """Every evidence item is used by name or dropped by name, for any direction shape.

    This is the half of the contract that does not need words: a fixture direction and a beat
    timeline declare the same evidence, the same quoted spans and the same omissions, so they run
    the same check rather than two copies of it.
    """
    problems: list[str] = []
    known_evidence = {f"s{index}" for index in range(len(content_set["sources"]))}
    quote_ids = {quote.evidence_id for quote in direction.quotes}
    gap_beats = {gap.beat_id for gap in direction.evidence_gaps}
    for beat in direction.beats:
        if not beat.evidence_ids and beat.beat_id not in gap_beats:
            problems.append(f"A: beat {beat.beat_id} cites no evidence and names no evidence gap")
    for gap in direction.evidence_gaps:
        if gap.beat_id not in {beat.beat_id for beat in direction.beats}:
            problems.append(f"A: evidence gap {gap.gap_id} names a beat the direction does not hold")
    # Span-level coverage: a quoted sentence is tiled by spans, and every span is either cited by a
    # beat or dropped by a named omission. The unit is the clause, not the evidence item, because a
    # sentence can be used for one clause and dropped for another.
    span_owners = {span.omitted_by for quote in direction.quotes for span in quote.spans if span.omitted_by}
    for omission in direction.omissions:
        if not any(span.span_id == omission.quote_span_id for quote in direction.quotes for span in quote.spans):
            problems.append(f"A: omission {omission.omission_id} names span {omission.quote_span_id}, which no quote holds")
        if omission.omission_id not in span_owners:
            problems.append(f"A: span {omission.quote_span_id} does not point back at {omission.omission_id}")
    for row in direction.editorial_exclusions:
        if row.evidence_id not in known_evidence and row.evidence_id not in quote_ids:
            problems.append(f"A: exclusion {row.exclusion_id} names evidence the direction does not hold")
    for quote in direction.quotes:
        for span in quote.spans:
            if span.omitted_by and span.omitted_by not in {row.omission_id for row in direction.omissions}:
                problems.append(f"A: span {span.span_id} is dropped by {span.omitted_by}, which is not an omission")
            if span.cited_by_beat and span.cited_by_beat not in {beat.beat_id for beat in direction.beats}:
                problems.append(f"A: span {span.span_id} is cited by {span.cited_by_beat}, which is not a beat")
    for beat in direction.beats:
        for evidence_id in beat.evidence_ids:
            if evidence_id not in known_evidence and evidence_id not in quote_ids:
                problems.append(f"A: beat {beat.beat_id} cites evidence {evidence_id}, which the content set does not hold")
    held = _held_quotes(provenance) if provenance is not None else None
    for quote in direction.quotes:
        if held is not None:
            # The content set is a citation list and stays one. A quote with a locator is held in the
            # provenance record, so that is what a direction's quotation is checked against: it has to
            # be a substring of the held sentence, and it has to name the locator it was read at.
            candidates = held.get(quote.evidence_id, [])
            if not any(quote.quoted_text.strip("\"'") in text for text, _ in candidates):
                problems.append(
                    f"A: the quote recorded for {quote.evidence_id} is not in any sentence the provenance "
                    "record holds for it; a direction may not invent a quotation"
                )
            elif not any(quote.locator.strip() == locator for _, locator in candidates):
                problems.append(
                    f"A: the quote for {quote.evidence_id} carries the locator {quote.locator!r}, which is "
                    "not the locator its held sentence was read at"
                )
            continue
        source = next((text for index, text in enumerate(content_set["sources"]) if f"s{index}" == quote.evidence_id), None)
        if source is not None and quote.quoted_text.strip("\"'") not in source:
            problems.append(
                f"A: the quote recorded for {quote.evidence_id} is not in the content set's own text for it; "
                "a direction may not invent a quotation"
            )
    for evidence_id in sorted(known_evidence):
        if evidence_id not in quote_ids:
            problems.append(f"A: evidence {evidence_id} is held by the content set but no quote covers it")

    return problems


def check_direction(direction: FixtureDirection, content_set: dict, alignment) -> list[str]:
    """Every refusal this contract names, as problems rather than exceptions, so all of them report."""
    problems: list[str] = []
    known_evidence = {f"s{index}" for index in range(len(content_set["sources"]))}
    known_relations = {edge_id(edge) for edge in content_set["edges"]}
    words_by_beat: dict[str, list] = {}
    for word in alignment.words:
        words_by_beat.setdefault(word.beat_id, []).append(word)
    intervals = _beat_intervals(direction, words_by_beat)

    problems.extend(check_evidence_coverage(direction, content_set))
    for beat in direction.beats:
        for relation_id in beat.relation_ids:
            if relation_id not in known_relations:
                problems.append(f"D: beat {beat.beat_id} cites relation {relation_id}, which the content set does not hold")
        if beat.beat_id not in intervals:
            problems.append(f"{beat.beat_id}: no declared words, so the beat has no interval")
            continue
        start, end = intervals[beat.beat_id]
        claim = next((word for word in words_by_beat[beat.beat_id] if word.text.strip() == beat.claim_word.strip()), None)
        if claim is None:
            problems.append(f"{beat.beat_id}: the claim word {beat.claim_word!r} is not in this beat's words")
        if beat.graphic is None:
            continue
        graphic = beat.graphic
        if graphic.start_us < start or graphic.end_us > end:
            problems.append(
                f"E: graphic {graphic.graphic_id} [{graphic.start_us},{graphic.end_us}] is not contained in "
                f"{beat.beat_id} [{start},{end}]"
            )
        if claim is not None and graphic.start_us < claim.output_start_us:
            problems.append(
                f"E: graphic {graphic.graphic_id} starts at {graphic.start_us} us, before the word "
                f"{beat.claim_word!r} at {claim.output_start_us} us"
            )

    word_spans = sorted((word.output_start_us, word.output_end_us) for word in alignment.words)
    for quiet in direction.quiet_intervals:
        if quiet.beat_id not in intervals:
            problems.append(f"C: quiet {quiet.quiet_id} names beat {quiet.beat_id}, which has no words")
        for start_us, end_us in word_spans:
            if start_us < quiet.end_us and quiet.start_us < end_us:
                problems.append(
                    f"C: quiet {quiet.quiet_id} [{quiet.start_us},{quiet.end_us}] overlaps a word at "
                    f"[{start_us},{end_us}]; the film cannot fall silent over speech"
                )
                break
    # The "no static hold over 1.5 s" rule is not a check on how long a graphic occupies the frame: a
    # graphic that is moving for its whole interval is not holding still. A direction cannot say what
    # moves inside a graphic, so the only version of that rule this contract can enforce is the one it
    # can see: a graphic that declares it draws nothing may not occupy an interval at all.
    for beat in direction.beats:
        if beat.graphic is not None and beat.graphic.drawn_as == "none":
            problems.append(
                f"a graphic that draws nothing may not occupy {beat.graphic.graphic_id}'s interval in {beat.beat_id}"
            )
    return problems


def check_quiet_is_silent(
    direction: FixtureDirection,
    bursts: list[tuple[int, int]],
    tolerance_us: int,
) -> tuple[list[str], list[str]]:
    """Returns the refusals and the overlaps that were tolerated, so a creeping burst stays visible."""
    """A declared quiet is a fact about the audio, not a spacing in a document.

    The onset detection that measures the words also measures everything loud in the file, so the same
    measurement decides whether the quiet is real. A burst anywhere inside a declared quiet means the
    film would be claiming silence over a tone.
    """
    problems: list[str] = []
    notes: list[str] = []
    for quiet in direction.quiet_intervals:
        for start_us, end_us in bursts:
            overlap = min(end_us, quiet.end_us) - max(start_us, quiet.start_us)
            if 0 < overlap <= tolerance_us:
                notes.append(
                    f"quiet {quiet.quiet_id}: a burst edge falls {overlap} us inside it, within the "
                    f"{tolerance_us} us detection window"
                )
            if overlap > tolerance_us:
                problems.append(
                    f"C: quiet {quiet.quiet_id} [{quiet.start_us},{quiet.end_us}] holds a burst at "
                    f"[{start_us},{end_us}], overlapping it by {overlap} us; the declared silence is not silence"
                )
    return problems, notes
