"""Compile a fixture direction into renderer props, and refuse the picture that reads as a slide.

The compiler is a pure function: the same direction, alignment, content set and base scene produce
byte-identical props, and it reads the on-screen text from the direction's own display policy rather
than from the scene artifact. That is what makes a creative decision demonstrable: flip one beat from
number_only to sentence and the picture in that beat changes, because nothing else was ever the source
of the words.

Two refusals, both of them the point of the round:
- a beat whose display text reproduces the spoken sentence it is heard over is refused, because that is
  the film reading as a slide;
- a props document whose beats do not account for the declared quiet intervals is refused, because a
  quiet that nothing carries is a gap in the timeline rather than a decision.

What this does not do: it does not draw anything new. The scene it emits keeps the base scene's nodes
and edges, and every beat's statement is the direction's display text. Building nodes and edges from
the direction's relations is the next piece of work and is named as missing rather than faked.
"""

from __future__ import annotations

import hashlib
import json
import re
from typing import Literal

from pydantic import Field

from clipforge.schemas.common import EntityId, Versioned

from clipforge.hero.fixture_direction import FixtureDirection

_SHA = r"^[0-9a-f]{64}$"

# Bumped when this compiler's output changes, so a receipt names the code that made the film rather
# than the code that happens to be in the tree when the receipt is read. 1.1.0: display_values for a
# comparison, bidi isolates on digit runs, and the sentence-copy refusal comparing words after
# isolates are stripped.
COMPILER_VERSION = "clipforge-fixture-compiler/1.1.0"


def _normalise(text: str) -> str:
    """Compare words, not typography: a sentence copied with different punctuation is still a copy.

    Bidi isolates are typography too. A sentence that carries them is the same words, so stripping
    them here is what keeps the slide refusal biting on text the compiler has itself isolated.
    """
    text = re.sub(r"[\u2066-\u2069\u200e\u200f\u202a-\u202e]", "", text)
    return re.sub(r"[\s\u060c.,:;!?\"'()\[\]-]+", " ", text).strip()


_DIGIT_RUN = re.compile(r"[0-9][0-9.,]*(?:\s?%)?")
_ARABIC = re.compile(r"[\u0600-\u06ff]")


def isolate_digit_runs(text: str) -> str:
    """Wrap each Latin digit run in U+2066..U+2069 so an RTL line cannot reorder it.

    The B4 row read "10% مقابل أكثر من 40% غاز" with the Arabic split around the 40: a bare digit run
    inside an RTL paragraph is a bidi boundary the line is free to move. An isolate says which side of
    it the run belongs to. The frame is the proof, not this docstring.
    """
    return _DIGIT_RUN.sub(lambda m: "\u2066" + m.group(0) + "\u2069", text)


class CompiledDisplayValue(Versioned):
    """One side of a drawn comparison, as the renderer receives it."""

    value: str = Field(min_length=1)
    label: str = ""
    dir: Literal["ltr", "rtl"] = "rtl"


class CompiledBeat(Versioned):
    """One beat as the renderer receives it: when it runs, what it says, what it draws."""

    beat_id: EntityId
    start_us: int = Field(ge=0)
    end_us: int = Field(gt=0)
    start_frame: int = Field(ge=0)
    end_frame_exclusive: int = Field(gt=0)
    display_mode: Literal["number_only", "sentence", "comparison", "none"]
    display_text: str = ""
    graphic_kind: str | None = None
    graphic_start_frame: int | None = None
    graphic_end_frame: int | None = None
    graphic_anchor_frame: int | None = None
    display_values: list[CompiledDisplayValue] = Field(default_factory=list)
    comparison: Literal["none", "pair"] = "pair"
    frame_mode: Literal["stacked", "solo", "graphic"] = "stacked"
    node_ids: list[str] = Field(default_factory=list)
    edge_ids: list[str] = Field(default_factory=list)
    graphic_id: EntityId | None = None
    graphic_start_us: int | None = None
    graphic_end_us: int | None = None


class CompiledQuietFrames(Versioned):
    """A declared silence as frame spans, the shape the renderer reads."""

    beat_id: EntityId
    start_frame: int = Field(ge=0)
    end_frame: int = Field(ge=0)


class CompiledQuiet(Versioned):
    """A declared silence, carried as an interval rather than as the absence of one.

    The quiet belongs to a beat, and the frame holds that beat for the whole interval: a silence after
    a number is that number still on screen, not a page that has forgotten it.
    """

    quiet_id: EntityId
    beat_id: EntityId
    start_us: int = Field(ge=0)
    end_us: int = Field(gt=0)
    start_frame: int = Field(ge=0)
    end_frame: int = Field(gt=0)
    reason: str = Field(min_length=1)


class FixtureProps(Versioned):
    """Props for one fixture film, every field traceable to a direction element."""

    props_id: EntityId
    language: str = Field(min_length=1)
    direction_id: EntityId
    alignment_id: EntityId
    fixture_id: EntityId
    audio_sha256: str = Field(pattern=_SHA)
    verification_sha256: str = Field(pattern=_SHA)
    content_set_sha256: str = Field(pattern=_SHA)
    fps: Literal[30] = 30
    duration_us: int = Field(gt=0)
    duration_frames: int = Field(gt=0)
    beats: list[CompiledBeat] = Field(min_length=1)
    quiet_intervals: list[CompiledQuiet] = Field(default_factory=list)
    # The same silences as frame spans, which is what the renderer reads. The compiler computes them, the
    # builder used to write them beside the compiled document as an extra key the model forbids, so the
    # builder's own output could not be loaded back. They are a field now: required, so a props file
    # without them is refused rather than quietly rendering with no silences.
    quiets: list[CompiledQuietFrames]
    scene: dict = Field(default_factory=dict)
    slate: dict = Field(default_factory=dict)
    derivation: list[dict] = Field(default_factory=list)

    def fingerprint(self) -> str:
        payload = self.model_dump(mode="json")
        payload.pop("derivation", None)
        raw = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
        return hashlib.sha256(raw).hexdigest()


def _number(text: str) -> str:
    """The digits of a numeral, so 10%, 10 percent and 10.0 compare as the same number."""
    return "".join(character for character in text if character.isdigit())


def _drawn_graph(beat, content_edges: list[dict]) -> tuple[list[str], list[str]]:
    """The nodes and edges one beat's cited relations require, and nothing else."""
    nodes: list[str] = []
    edges: list[str] = []
    for relation_id in beat.relation_ids:
        for edge in content_edges:
            if f"{edge['from']}.{edge['to']}:{edge['relation']}" != relation_id:
                continue
            for node in (edge["from"], edge["to"]):
                if node not in nodes:
                    nodes.append(node)
            if relation_id not in edges:
                edges.append(relation_id)
    return nodes, edges


def compile_fixture_props(
    direction: FixtureDirection,
    alignment,
    base_scene: dict,
    content_edges: list[dict] | None = None,
    slate_label: str = "TEST FIXTURE - NOT SPEECH",
) -> tuple[FixtureProps | None, list[str]]:
    """Compile, or refuse with every problem found rather than the first."""
    problems: list[str] = []
    content_edges = content_edges or []
    words_by_beat: dict[str, list] = {}
    for word in alignment.words:
        words_by_beat.setdefault(word.beat_id, []).append(word)

    beats: list[CompiledBeat] = []
    derivation: list[dict] = []
    for beat in direction.beats:
        words = words_by_beat.get(beat.beat_id)
        if not words:
            problems.append(f"{beat.beat_id}: the declared alignment holds no words for this beat")
            continue
        spoken = " ".join(word.text for word in words)
        start_us = min(word.output_start_us for word in words)
        end_us = max(word.output_end_us for word in words)
        if beat.display_mode == "number_only":
            display = beat.display_number
        elif beat.display_mode == "sentence":
            display = isolate_digit_runs(spoken)
        else:
            display = ""
        values: list[CompiledDisplayValue] = []
        if beat.display_mode == "comparison":
            for side in beat.display_values:
                # A value that mixes Arabic and digits is the case that broke: isolate its digits so
                # the reading order is carried by the string, not by the paragraph it lands in.
                text = isolate_digit_runs(side.value) if _ARABIC.search(side.value) else side.value
                values.append(
                    CompiledDisplayValue(
                        value=text,
                        label=side.label,
                        dir="rtl" if _ARABIC.search(side.value) else "ltr",
                    )
                )
        # Enforced only where this direction declares it. The rule is the parent's creative decision
        # for this film, not a law of the compiler, so a direction without the constraint may put its
        # own sentence on screen and the compiler will draw it.
        for constraint in direction.constraints:
            if constraint.rule != "display_must_not_reproduce_spoken_line":
                continue
            if constraint.applies_to_beats and beat.beat_id not in constraint.applies_to_beats:
                continue
            if beat.graphic is not None and display and _normalise(display) == _normalise(spoken):
                problems.append(
                    f"{beat.beat_id}: constraint {constraint.constraint_id} refuses display text that "
                    "reproduces the spoken sentence; the sentence is heard, the screen shows the number"
                )
        drawn_numbers = " ".join(part for part in [display] + [value.value for value in values] if part)
        claimed = _number(beat.claim_word or "")
        if claimed and claimed not in _number(drawn_numbers):
            # The direction carries the same numeral twice: once as the editorial claim_word and once as
            # what the board draws. Only the drawn one reaches the film, so a claim that disagrees with
            # it is a direction saying two things about one number, and the film silently follows one.
            problems.append(
                f"{beat.beat_id}: its claim_word is {beat.claim_word!r} and the board draws "
                f"{drawn_numbers!r}. The numeral has one home - the drawn value - and the claim has to "
                "agree with it or the direction is saying two different things about one number"
            )
        graphic_kind = None
        graphic_start_frame = graphic_end_frame = graphic_anchor_frame = None
        if beat.graphic is not None:
            graphic_kind = beat.graphic.drawn_as
            graphic_start_frame = round(beat.graphic.start_us / 1_000_000 * 30)
            graphic_end_frame = round(beat.graphic.end_us / 1_000_000 * 30)
            anchor = next((word for word in words if word.word_id == beat.graphic.start_word_id), None)
            if anchor is None:
                # The drawing starts on a word. If that word is not in this beat, the anchor is a
                # label rather than a fact, and the crossing would begin wherever the author guessed.
                problems.append(
                    f"{beat.beat_id}: the graphic starts on word {beat.graphic.start_word_id}, "
                    "which is not one of this beat's words"
                )
            else:
                graphic_anchor_frame = round(anchor.output_start_us / 1_000_000 * 30)
                # Two fields say when the drawing starts: the graphic's own start_us and the word it starts
                # on. The renderer draws from the anchor when it has one, so a start_us that disagrees is a
                # field the direction states and the film ignores - and a 300 ms disagreement compiled
                # without complaint until this refusal existed. Neither wins silently now.
                if abs(graphic_anchor_frame - graphic_start_frame) > 1:
                    problems.append(
                        f"{beat.beat_id}: its graphic declares start_us {beat.graphic.start_us} "
                        f"(frame {graphic_start_frame}) and starts on word {beat.graphic.start_word_id} at "
                        f"frame {graphic_anchor_frame}. The drawing starts in one place; the declared start "
                        "and the word it is anchored to have to agree within a frame"
                    )
        nodes, edges = _drawn_graph(beat, content_edges)
        if beat.display_mode != "comparison" and len(nodes) > 1:
            # "Drawn alone" is a value, not an omission: the comparator is removed on purpose and the
            # props say so, so a missing node cannot be read as a node someone forgot.
            nodes, edges = nodes[:1], []
        beats.append(
            CompiledBeat(
                beat_id=beat.beat_id,
                start_us=start_us,
                end_us=end_us,
                start_frame=round(start_us / 1_000_000 * 30),
                end_frame_exclusive=round(end_us / 1_000_000 * 30),
                display_mode=beat.display_mode,
                display_text=display,
                display_values=values,
                graphic_id=beat.graphic.graphic_id if beat.graphic else None,
                graphic_start_us=beat.graphic.start_us if beat.graphic else None,
                graphic_end_us=beat.graphic.end_us if beat.graphic else None,
                comparison="pair" if beat.display_mode == "comparison" else "none",
                frame_mode=beat.frame_mode,
                graphic_kind=graphic_kind,
                graphic_start_frame=graphic_start_frame,
                graphic_end_frame=graphic_end_frame,
                graphic_anchor_frame=graphic_anchor_frame,
                node_ids=nodes,
                edge_ids=edges,
            )
        )
        for position, side in enumerate(values):
            derivation.append(
                {
                    "field": f"beats[{beat.beat_id}].display_values[{position}]",
                    "value": side.value,
                    "direction_element": f"{beat.beat_id}.display_values[{position}].value",
                    "rule_id": "display-policy-comparison",
                }
            )
        derivation.append(
            {
                "field": f"beats[{beat.beat_id}].display_text",
                "value": display,
                "direction_element": f"{beat.beat_id}.display_mode={beat.display_mode}",
                "rule_id": "display-policy",
            }
        )

    quiets = [
        CompiledQuiet(quiet_id=quiet.quiet_id, beat_id=quiet.beat_id, start_us=quiet.start_us,
                      end_us=quiet.end_us,
                      start_frame=round(quiet.start_us / 1_000_000 * 30),
                      end_frame=round(quiet.end_us / 1_000_000 * 30),
                      reason=quiet.reason)
        for quiet in direction.quiet_intervals
    ]
    for quiet in quiets:
        if any(beat.start_us < quiet.end_us and quiet.start_us < beat.end_us for beat in beats):
            problems.append(f"{quiet.quiet_id}: the quiet overlaps a beat's own words; the film cannot fall silent over speech")
            continue
        # A quiet is the gap between two beats, so it has to be bounded by one on each side: the beat
        # that ends before it and the beat that begins after it. A quiet at the very start or end of a
        # film is a different object and is refused here rather than silently absorbed.
        before = any(beat.end_us <= quiet.start_us for beat in beats)
        after = any(beat.start_us >= quiet.end_us for beat in beats)
        if not (before and after):
            problems.append(f"{quiet.quiet_id}: the quiet is not a gap between two beats in this film")
    if problems:
        return None, problems

    statements = [beat.display_text for beat in beats if beat.display_text]
    scene = dict(base_scene)
    scene["statements"] = statements
    scene["fixture_beats"] = [beat.beat_id for beat in beats]

    props = FixtureProps(
        props_id=f"props-{direction.direction_id}",
        language=direction.language,
        direction_id=direction.direction_id,
        alignment_id=alignment.alignment_id,
        fixture_id=direction.fixture_id,
        audio_sha256=alignment.audio_sha256,
        verification_sha256=alignment.verification_sha256,
        content_set_sha256=direction.content_set_sha256,
        duration_us=alignment.audio_duration_us,
        duration_frames=round(alignment.audio_duration_us / 1_000_000 * 30),
        beats=beats,
        quiet_intervals=quiets,
        quiets=[CompiledQuietFrames(beat_id=quiet.beat_id, start_frame=quiet.start_frame, end_frame=quiet.end_frame) for quiet in quiets],
        scene=scene,
        slate={
            "label": slate_label,
            "declaredAlignmentId": alignment.alignment_id,
            "audioSha256": alignment.audio_sha256,
            "verificationSha256": alignment.verification_sha256,
        },
        derivation=derivation,
    )
    return props, []
