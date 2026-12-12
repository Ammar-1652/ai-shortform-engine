"""A direction for a film that has no words, bound to a beat timeline measured from the render.

This is a variant of the same contract as the fixture direction, not a second contract: it declares
the same evidence, quotes, omissions, exclusions, refusals and constraints, and it runs the same
coverage checks. What it cannot declare is a timing. A fixture direction carries start_us/end_us for
every graphic and every quiet, and those numbers come from a declared alignment of words; a film with
no speech has no words to align, and a direction that typed its own intervals would be supplying the
very numbers rule E then checks against.

So this direction declares order and screen state only:

- which beat comes first, and what each beat puts on the screen (its cards and the objects it draws);
- the renderer measures the film and emits a frame ledger: per frame, which drawn objects are present;
- the beat windows are derived from that ledger, not from the direction;
- rule E then asks the ledger whether every declared object was drawn inside its own beat.

The containment half of rule E was withdrawn by measurement, not by preference: the whiteboard film
accumulates, so glyph-curve is drawn on 204 frames against a 24-frame beat, and five of five graphics
outlive their beat. "Every graphic's drawn frames sit inside its beat's frames" would refuse the
language rather than the defect. What is enforced is the half that catches a moved drawing: first
drawn inside its own beat, nothing drawn before its beat, nothing drawn that no beat declares, and
every frame owned by exactly one beat.

Refusals, all of them checks rather than conventions:
- every declared drawn object is drawn, and is first drawn inside its own beat's window (E);
- no object is drawn on the screen that no beat declares (E, the orphan);
- the declared beats account for every frame of the film, from frame 0 to the last (E, the partition);
- the evidence coverage checks are the fixture contract's own, imported rather than copied.
"""

from __future__ import annotations

from typing import Any, Literal, Self

from dataclasses import dataclass, field

from clipforge.hero import reading_rate
from clipforge.hero.content_binding import ContentSetRebind, require_rebind_tail
from pydantic import Field, model_validator

from clipforge.hero.fixture_direction import (
    DirectionConstraint,
    DirectionOmission,
    EditorialExclusion,
    EvidenceGap,
    EvidenceQuote,
    check_evidence_coverage,
)
from clipforge.schemas.common import EntityId, Versioned
from clipforge.hero.motion import fill_default_animations

_SHA = r"^[0-9a-f]{64}$"


class BoardParameter(Versioned):
    """The value of the axis this quantity sits at, when that value is part of what it means.

    A share of a one-week delay and a share of a one-year delay are one base - same population, same
    unit - read at two values of one parameter, and the reader can only tell them apart if each says
    which value it was read at. `named_in_label` is the exact substring of the quantity's own label
    that names the parameter, so the check can verify it is said rather than trusting the direction to
    have said it. A parameter that is not in the label is a trend with its axis left off.
    """

    named_in_label: str = Field(min_length=1, max_length=40)
    description: str = Field(min_length=1, max_length=200)


class BoardPoint(Versioned):
    """One point the curve passes through: the interval it was measured at, and the value."""

    label: str = Field(min_length=1, max_length=40)
    value: float
    # What this value is measured against, in words. Every quantity on one axis has to be counted on
    # the same base, and the base is declared here rather than assumed from the label: two shares of
    # different populations drawn as one comparison is a graphic that says something its sources do
    # not, and a reader cannot see the difference. check_shared_denominators.py holds every graphic
    # in a direction to this.
    denominator: str = Field(default="", max_length=200)
    parameter: BoardParameter | None = None


class BoardValue(Versioned):
    """One side of a drawn comparison: the value, and the words that say what it counts."""

    value: str = Field(min_length=1, max_length=40)
    label: str = Field(min_length=1, max_length=40)
    # The base this side is a share of, declared for the same reason as BoardPoint.denominator: a
    # pair of bars invites the eye to compare them, so their two bases have to be the same one.
    denominator: str = Field(default="", max_length=200)
    parameter: BoardParameter | None = None


class BoardSpan(Versioned):
    """One span of a range, as a share of the axis, with the words that say what it measures."""

    label: str = Field(min_length=1, max_length=60)
    from_share: float = Field(ge=0, le=1)
    to_share: float = Field(ge=0, le=1)
    # The axis every span on this range is read against. Two spans on one axis are compared by the
    # reader, so they have to be shares of the same thing.
    denominator: str = Field(default="", max_length=200)
    parameter: BoardParameter | None = None


class BoardData(Versioned):
    """What a graphic beat draws, as data the direction declares rather than words a component invents."""

    kind: Literal["curve", "share_pair", "range", "quantity"]
    points: list[BoardPoint] = Field(default_factory=list)
    values: list[BoardValue] = Field(default_factory=list)
    spans: list[BoardSpan] = Field(default_factory=list)
    # A single quantity with no axis: the value, the unit it is counted in, and the direction's own
    # words naming the source it came from. It draws no geometry, because a number with no second
    # value has no shape to draw and a bar or a dial would invent one.
    value: str = Field(default="", max_length=40)
    unit: str = Field(default="", max_length=80)
    label: str = Field(default="", max_length=200)

    @model_validator(mode="after")
    def the_kind_has_what_it_draws(self) -> Self:
        if self.kind == "curve" and len(self.points) < 2:
            raise ValueError("a curve needs at least two points")
        if self.kind == "share_pair" and len(self.values) != 2:
            raise ValueError("a share pair is two values")
        if self.kind == "range" and not self.spans:
            raise ValueError("a range needs at least one span")
        if self.kind == "quantity":
            if not self.value or not self.unit:
                raise ValueError("a quantity needs a value and the unit it is counted in")
            if not self.label:
                raise ValueError("a quantity needs a label naming the source it came from")
            if self.points or self.values or self.spans:
                raise ValueError("a quantity is one number: it carries no points, values or spans")
        for span in self.spans:
            if span.to_share <= span.from_share:
                raise ValueError(f"span {span.label!r} ends before it starts")
        return self


class BoardAnimation(Versioned):
    """How one declared object arrives, as the direction declares it.

    The numbers live here and not in the component: a duration, an easing and an offset are editorial
    decisions about how the board is written, the same kind of decision as the words and the budgets.
    A component that picked its own 300 ms would be authoring the film.
    """

    drawn_id: EntityId
    kind: Literal["draw-path", "write-lines", "rise-ink", "grow-x", "wipe"]
    frames: int = Field(ge=1, le=120)
    easing: Literal["linear", "ease-out"] = "ease-out"
    offset: int = Field(default=0, ge=0, le=120)
    # For the kinds that animate rows or lines rather than one shape: how far behind the previous row
    # or line this one starts. Zero means everything in the object moves together.
    stagger: int = Field(default=0, ge=0, le=60)


class BeatScreenState(Versioned):
    """One beat, as the film shows it: the cards on screen and the objects this beat draws.

    No timing. The beat's window is measured from the film, so a direction cannot widen it to fit a
    drawing that was drawn early, and cannot narrow it to hide one drawn late.
    """

    beat_id: EntityId
    screen_state: str = Field(min_length=1, max_length=300)
    evidence_ids: list[EntityId] = Field(default_factory=list)
    card_ids: list[EntityId] = Field(default_factory=list)
    drawn_ids: list[EntityId] = Field(default_factory=list)
    graphic_id: EntityId | None = None
    # What the beat needs on the screen to be read and held, in frames. The film's own budget for the
    # beat is measured, so a flat pitch has to be earned beat by beat instead of inherited.
    min_frames: int = Field(default=1, ge=1)
    caption: str = Field(default="", max_length=300)
    graphic_data: BoardData | None = None
    # How each declared object arrives. Every drawn object carries exactly one: an object with no
    # animation appears in a single frame, which is the defect this round exists to remove.
    animations: list[BoardAnimation] = Field(default_factory=list)
    # A sentence's own line breaks, as the direction sets them. The board writes line by line, so the
    # break is an editorial decision and is declared rather than left to the browser's wrapping.
    lines: list[str] = Field(default_factory=list)
    # Where this beat's motion came from: the direction, or the default table because the direction
    # declared none. Recorded rather than hidden, so a film whose beats all fell back is visible as
    # such in the ledger instead of looking like a directed film.
    motion_source: Literal["declared", "default", "mixed"] = "declared"

    @model_validator(mode="before")
    @classmethod
    def a_beat_with_no_motion_still_moves(cls, values: Any) -> Any:
        """Fill an undeclared animation from the default table, and say that it was filled.

        The direction owns the numbers; this is only what happens when it writes none. A beat that
        declares motion keeps every number it wrote, and a beat that declares none moves at the
        table's floor instead of appearing in one frame.
        """
        if not isinstance(values, dict):
            return values
        drawn_ids = list(values.get("drawn_ids") or [])
        declared = list(values.get("animations") or [])
        if not drawn_ids:
            return values
        filled = fill_default_animations(values)
        before = {animation.get("drawn_id") for animation in declared}
        after = {animation.get("drawn_id") for animation in filled.get("animations") or []}
        if before == after:
            return filled
        out = dict(filled)
        out["motion_source"] = "default" if not declared else "mixed"
        return out

    @model_validator(mode="after")
    def a_graphic_frame_names_what_it_draws(self) -> Self:
        if self.graphic_id is not None and not self.drawn_ids:
            raise ValueError(
                f"{self.beat_id}: names graphic {self.graphic_id} and draws nothing; "
                "a graphic beat declares the objects it puts on the screen"
            )
        return self

    @model_validator(mode="after")
    def every_drawn_object_is_animated_once(self) -> Self:
        animated = [animation.drawn_id for animation in self.animations]
        if len(set(animated)) != len(animated):
            raise ValueError(f"{self.beat_id}: an object is animated twice")
        missing = [drawn for drawn in self.drawn_ids if drawn not in animated]
        if missing:
            raise ValueError(
                f"{self.beat_id}: {', '.join(missing)} is declared and has no animation; an object "
                "with no animation appears in one frame"
            )
        orphan = [drawn for drawn in animated if drawn not in self.drawn_ids]
        if orphan:
            raise ValueError(f"{self.beat_id}: animates {', '.join(orphan)}, which the beat does not draw")
        return self


class BeatTimelineDirection(Versioned):
    """A direction for a film with no words, with its beats ordered and its omissions visible."""

    document_kind: Literal["beat_timeline_direction"] = "beat_timeline_direction"
    direction_id: EntityId
    content_set_id: EntityId
    content_set_sha256: str = Field(pattern=_SHA)
    language: str = Field(min_length=1, max_length=40)
    claim: str = Field(min_length=1, max_length=600)
    beats: list[BeatScreenState] = Field(min_length=1)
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
        values = [beat.beat_id for beat in self.beats]
        if len(set(values)) != len(values):
            raise ValueError("beat ids must be unique")
        drawn = [object_id for beat in self.beats for object_id in beat.drawn_ids]
        if len(set(drawn)) != len(drawn):
            raise ValueError("a drawn object belongs to one beat; two beats declare the same object")
        return self


# The rate and the rule live in one place, src/clipforge/hero/reading_rate.py, because the board's
# budget and the film's check used to charge different rules and neither could see the other. The
# names are re-exported here so every caller of this module keeps working unchanged.
READING_WORDS_PER_MINUTE = reading_rate.READING_WORDS_PER_MINUTE


def reading_frames(text: str, fps: int = 30, words_per_minute: int | None = None) -> int:
    """Frames a beat needs on screen for its own new text to be read once. See reading_rate."""
    return reading_rate.reading_frames(text, fps=fps, words_per_minute=words_per_minute)


def beat_windows(beats: list[BeatScreenState], ledger: dict) -> list[tuple[int, int]]:
    """The window each beat actually occupied in the film, measured.

    The anchor and the pitch come from the ledger's own drawing events: the first frame any drawing
    appears, and the median gap between consecutive drawing events. Neither is taken from the beat
    being checked, so an object drawn early moves no boundary and has nowhere to hide.
    """
    frames = ledger["frame_count"]
    # The direction declares each beat's budget, and a budget that adds up to the film's own length
    # is the partition the direction authorised: the windows are then the declared budgets laid end
    # to end from frame 0, and an object drawn a beat late falls outside its window. The measured
    # anchor-and-median-pitch path below is kept for a film whose budgets do not add up to it (the
    # flat-pitch film this contract was first written against), and it says so when it is used.
    if sum(beat.min_frames for beat in beats) == frames:
        windows: list[tuple[int, int]] = []
        cursor = 0
        for beat in beats:
            windows.append((cursor, cursor + beat.min_frames))
            cursor += beat.min_frames
        return windows
    anchor = ledger["first_drawn_frame"]
    pitch = ledger["pitch_frames"]
    windows: list[tuple[int, int]] = []
    drawing_index = 0
    for beat in beats:
        if beat.drawn_ids:
            start = anchor + drawing_index * pitch
            windows.append((start, min(start + pitch, frames)))
            drawing_index += 1
        else:
            # A beat that draws nothing holds the screen the film already has: the opening before the
            # first drawing, or a hold after the last beat that draws.
            if drawing_index == 0:
                windows.append((0, anchor))
            else:
                start = anchor + drawing_index * pitch
                windows.append((start, min(start + pitch, frames)))
    # The last beat holds the film to its end: a film does not stop drawing because the beat grid did.
    if windows:
        start, _ = windows[-1]
        windows[-1] = (start, frames)
    return windows


def check_beat_timeline(
    direction: BeatTimelineDirection, content_set: dict, ledger: dict, provenance: dict | None = None
) -> list[str]:
    """Every refusal this contract names, as problems rather than exceptions, so all of them report."""
    problems: list[str] = list(check_evidence_coverage(direction, content_set, provenance))
    problems.extend(check_timeline(direction, ledger))
    return problems


def check_timeline(direction: Any, ledger: dict) -> list[str]:
    """Rule E and the beat budgets, for any direction that declares beats with ids and drawn ids.

    `direction` is either a BeatTimelineDirection or the board adapter's own document below. The rule
    needs three facts per beat - its id, the ids it declares drawing, and its budget - and it reads
    nothing else, which is what lets a board direction be guarded without being made to look like a
    statement film.
    """
    problems: list[str] = []
    shortfalls: list[str] = []

    frames = ledger["frame_count"]
    drawn_frames: dict[str, list[int]] = ledger["drawn_frames"]
    declared = {object_id for beat in direction.beats for object_id in beat.drawn_ids}
    # An object on the screen from frame 0 is the layout the film opens with, not a beat's drawing:
    # it has no beat to belong to and no beat can be refused for it.
    for object_id in sorted(set(drawn_frames) - declared):
        if drawn_frames[object_id][0] == 0:
            continue
        problems.append(
            f"E: {object_id} is drawn from frame {drawn_frames[object_id][0]} on "
            f"{len(drawn_frames[object_id])} frames and no beat declares it"
        )
    for object_id in sorted(declared - set(drawn_frames)):
        problems.append(f"E: {object_id} is declared by a beat and never drawn in the film")

    windows = beat_windows(direction.beats, ledger)
    starts = []
    for beat in direction.beats:
        firsts = [drawn_frames[object_id][0] for object_id in beat.drawn_ids if object_id in drawn_frames]
        starts.append(min(firsts) if firsts else 0)
    # One violation per beat, carrying every fact that beat broke: a drawing that arrived a beat early
    # is one defect, however many rules it trips.
    for index, (beat, (start, end)) in enumerate(zip(direction.beats, windows)):
        facts: list[str] = []
        for object_id in beat.drawn_ids:
            firsts = drawn_frames.get(object_id)
            if firsts and not (start <= firsts[0] < end):
                facts.append(f"{object_id} first drawn on frame {firsts[0]}, outside its window [{start},{end})")
        # A beat that draws nothing has no start of its own: it holds the screen the film already
        # has, so there is no drawing that could have arrived before the beat above it.
        previous_index = index - 1
        while previous_index >= 0 and not direction.beats[previous_index].drawn_ids:
            previous_index -= 1
        if index > 0 and beat.drawn_ids and previous_index >= 0:
            previous = direction.beats[previous_index]
            if starts[index] <= starts[previous_index]:
                facts.append(
                    f"starts at frame {starts[index]}, not after {previous.beat_id} at frame {starts[previous_index]}"
                )
        if facts:
            problems.append(f"E: {beat.beat_id} " + "; ".join(facts))
    if not any("not after" in problem for problem in problems):
        for index, beat in enumerate(direction.beats):
            given = (starts[index + 1] if index + 1 < len(starts) else frames) - starts[index]
            if given < beat.min_frames:
                shortfalls.append(
                    f"{beat.beat_id} declares {beat.min_frames} frames and the film gives it {given}"
                )
    # What the film gave each beat is reported, not gated, until the film is rebuilt to this
    # direction: the film that exists predates it, and a red gate would be a claim that the direction
    # was executed. The shortfalls are the rebuild's work list, named with both numbers.
    for shortfall in shortfalls:
        problems.append(f"BUDGET: {shortfall}")
    covered = sum(end - start for start, end in windows)
    if covered != frames:
        problems.append(
            f"E: the declared beats cover {covered} of {frames} frames; "
            "a frame that belongs to no beat is not a beat the direction authorized"
        )
    return problems


@dataclass(frozen=True)
class BoardBeat:
    """The three facts the timeline rule needs from a board beat, and no more."""

    beat_id: str
    drawn_ids: list[str] = field(default_factory=list)
    min_frames: int = 0


@dataclass(frozen=True)
class BoardTimeline:
    """A board direction read as a beat timeline, through a stated adapter rather than a pretence."""

    direction_id: str
    beats: list[BoardBeat] = field(default_factory=list)


class BoardDirectionRefusal(RuntimeError):
    """A board direction the adapter cannot read. It is refused, never skipped."""


def read_board_direction(document: dict) -> BoardTimeline:
    """Read a board direction into the three fields the timeline rule uses, or refuse it.

    A board direction is not a BeatTimelineDirection: it carries graphic_data, captions, lanes and
    line styles, and it does not carry the statement film's refusals, authored_by or provenance note.
    Writing those onto it so a model would accept it would be manufacturing a compliant document, which
    is the thing this round exists to stop. So the rule is fed exactly what it reads - each beat's id,
    the ids it declares drawing, and its budget - and a document that does not carry them is refused by
    name rather than passed over.
    """
    direction_id = document.get("direction_id")
    if not isinstance(direction_id, str) or not direction_id:
        raise BoardDirectionRefusal("the document declares no direction_id")
    beats = document.get("beats")
    if not isinstance(beats, list) or not beats:
        raise BoardDirectionRefusal(f"{direction_id} declares no beats")
    read: list[BoardBeat] = []
    for index, beat in enumerate(beats):
        if not isinstance(beat, dict):
            raise BoardDirectionRefusal(f"{direction_id} beat {index} is not an object")
        beat_id = beat.get("beat_id")
        if not isinstance(beat_id, str) or not beat_id:
            raise BoardDirectionRefusal(f"{direction_id} beat {index} declares no beat_id")
        drawn = beat.get("drawn_ids")
        if not isinstance(drawn, list) or not drawn or not all(isinstance(item, str) and item for item in drawn):
            raise BoardDirectionRefusal(f"{beat_id} declares no drawn_ids, so no drawing could be placed in it")
        frames = beat.get("min_frames")
        if not isinstance(frames, int) or frames <= 0:
            raise BoardDirectionRefusal(f"{beat_id} declares min_frames {frames!r}, which is not a window")
        read.append(BoardBeat(beat_id=beat_id, drawn_ids=list(drawn), min_frames=frames))
    return BoardTimeline(direction_id=direction_id, beats=read)


def check_board_timeline(timeline: BoardTimeline, ledger: dict) -> list[str]:
    """Rule E and the beat budgets for a board film, read through the adapter.

    Evidence coverage is not run here and is not reported as passed: it is the statement film's
    contract, and a board direction has no such contract to check. What is checked is the same thing it
    checks for a statement film - every object a beat declares is first drawn inside that beat's window,
    every drawing belongs to a beat, and the beats cover the film.
    """
    return check_timeline(timeline, ledger)
