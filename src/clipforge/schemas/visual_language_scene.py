"""The typed semantic scene a visual language renders.

Round 39 carried five nodes, four edges and three statements as untyped strings and a single
``value`` column. That column was an ordinal position used as bar height, so a node labelled
"38 microseconds" drew taller than one labelled "atomic clocks" for no reason the content could
defend. This module keeps the same scene (nodes, edges, statements) and gives each part the meaning
the brief asks for: what kind of thing it is, what role it plays, how it should be drawn, which
quantity it carries, and which source supports it.

The rule the validators enforce: a fact that a viewer could check must name its source, and a number
must carry its metric, unit, scope and comparison rather than a bare magnitude.
"""

from __future__ import annotations

from typing import Literal, Self

import re

from pydantic import Field, model_validator

from clipforge.schemas.common import Versioned

# A citation is a pointer, not a name. Anything a reader can follow: an http(s) URL or a DOI.
_LOCATOR = re.compile(r"https?://|doi:\s*10\.|\b10\.\d{4,9}/", re.IGNORECASE)

ConceptKind = Literal[
    "entity",
    "object",
    "process_step",
    "relationship",
    "quantity",
    "measurement",
    "state",
    "action",
    "evidence_label",
    "metaphor",
]

Relation = Literal[
    "causes",
    "produces",
    "enables",
    "carries",
    "measures",
    "supports",
    "part_of",
    "contrast",
    "sequence",
]

QUANTIFIED: frozenset[str] = frozenset({"quantity", "measurement"})

# The drawable archetypes the renderer's vocabulary defines. Kept in step with
# apps/renderer/src/vocabulary/objects.ts by tests/test_visual_language_scene_contract.py.
OBJECT_ARCHETYPES: frozenset[str] = frozenset(
    {"unit", "instrument", "signal", "receiver", "curve", "interval", "bar", "tally", "link", "plate", "share", "transfer", "position", "rate", "comparison"}
)


class ComparisonSides(Versioned):
    """The two sides of a comparison, named in the film's language.

    ``comparison`` states the comparison in English ("spaced versus massed"), which is the right
    place for the meaning and the wrong place for the value line: a film in Arabic that prints two
    numbers has to say which is which in Arabic, and taking those words out of the statement prose
    would be a second rendering of the same fact. One field, two sides, so the line can be read.
    """

    first: str = Field(min_length=1, max_length=60)
    second: str = Field(min_length=1, max_length=60)


class SceneQuantity(Versioned):
    """A number with the meaning that makes it comparable."""

    metric: str = Field(min_length=1, max_length=200)
    unit: str = Field(min_length=1, max_length=60)
    value: float
    scope: str = Field(min_length=1, max_length=400)
    comparison: str = Field(min_length=1, max_length=200)
    # A film in Arabic must not print an English unit beside an Arabic label: that is the same fact
    # rendered twice in two languages, and the rule is that both renderings come from one value.
    unit_ar: str | None = Field(default=None, max_length=60)
    # A source that states a range ("three-to-five times") is flattened if the quantity carries only
    # its lower bound, and then the label and the annotation disagree inside one frame.
    value_max: float | None = None
    # A comparison states two values of the same metric against the same whole, and neither is the
    # range's upper end: 47.3% spaced against 36.7% massed is a comparison, not a span from 36.7 to
    # 47.3, so it cannot ride on value_max.
    value_second: float | None = None
    # The two sides named in the film's language, required with value_second and refused without it.
    comparison_ar: ComparisonSides | None = None

    @model_validator(mode="after")
    def a_range_has_two_ends(self) -> Self:
        if self.value_max is not None and self.value_max < self.value:
            raise ValueError(f"quantity {self.metric!r}: value_max {self.value_max} is below value {self.value}")
        if self.value_second is not None and self.comparison_ar is None:
            raise ValueError(
                f"quantity {self.metric!r} states two values and must name both sides in the film's "
                "language: a value line printing two numbers without saying which is which is not readable"
            )
        if self.value_second is None and self.comparison_ar is not None:
            raise ValueError(f"quantity {self.metric!r} names two sides but states only one value")
        return self


class SceneAxis(Versioned):
    """The scale a chain's axis is drawn on.

    A forgetting curve is logarithmic in time - half at an hour, a fifth at a month - and a linear
    axis stacks the first two facts on top of each other. The scale is declared here rather than
    inferred by the drawing, because it is a statement about the content: what a distance on the axis
    means. On a log axis the distance between two stations is the ratio of their times.
    """

    scale: Literal["linear", "log"] = "linear"


class SceneNode(Versioned):
    id: str = Field(min_length=1, max_length=60, pattern=r"^[a-z0-9][a-z0-9-]*$")
    label: str = Field(min_length=1, max_length=120)
    note: str | None = Field(default=None, max_length=200)
    kind: ConceptKind
    semantic_role: str = Field(min_length=1, max_length=120)
    style: str = Field(min_length=1, max_length=40)
    # Which drawable archetype presents this node. A language renders the archetype in its own
    # presentation style, so the same fact is defined once and drawn six ways.
    object: str = Field(min_length=1, max_length=40)
    quantity: SceneQuantity | None = None
    # When this fact happens, on the timeline a language may draw it along. The same shape quantity
    # uses, because a moment is a measurement: it has a metric, a unit, a scope and a comparison. A
    # language that draws a chain (iso-infographic) lays its stations out by this value and refuses a
    # station without one.
    time: SceneQuantity | None = None
    evidence: list[int] = Field(min_length=1)

    @model_validator(mode="after")
    def names_a_known_archetype(self) -> Self:
        if self.object not in OBJECT_ARCHETYPES:
            raise ValueError(f"node {self.id} names unknown object archetype {self.object}")
        return self

    @model_validator(mode="after")
    def the_label_says_it_once(self) -> Self:
        """One sentence, and no word in it left over from a merge.

        Joining two phrasings of the same fact leaves the word they share twice: the heat-pump
        efficiency label read "3-5 efficiency times efficiency of the gas boiler" after a merge, and
        every gate passed it because the number was right and the words were in the film's language.
        The same number twice is the other shape of that mistake, a label built by concatenation.
        """
        words = [w for w in re.split(r"[\s\u2066\u2069\u200f]+", self.label) if len(w) > 2]
        for word in words:
            if words.count(word) > 1:
                raise ValueError(f"node {self.id} repeats {word!r} in its label: {self.label}")
        numbers = re.findall(r"\d+(?:[.,]\d+)?", self.label)
        for number in set(numbers):
            if numbers.count(number) > 1:
                raise ValueError(f"node {self.id} prints {number} twice in one label: {self.label}")
        return self

    @model_validator(mode="after")
    def quantities_carry_their_meaning(self) -> Self:
        if self.kind in QUANTIFIED and self.quantity is None:
            raise ValueError(f"{self.kind} node {self.id} must carry its metric, unit, scope and comparison")
        if self.kind in {"metaphor", "relationship"} and self.quantity is not None:
            # A metaphor stands for something else and a relationship is not a thing that has a size;
            # a number attached to either would be a magnitude nothing in the content supports.
            raise ValueError(f"{self.kind} node {self.id} cannot carry a quantity")
        if self.kind == "metaphor" and not self.note:
            raise ValueError(f"metaphor node {self.id} must say in its note what it stands for")
        return self


class SceneEdge(Versioned):
    source: str = Field(alias="from", min_length=1, max_length=60)
    target: str = Field(alias="to", min_length=1, max_length=60)
    relation: Relation
    label: str | None = Field(default=None, max_length=120)
    evidence: list[int] = Field(min_length=1)

    @model_validator(mode="after")
    def an_edge_joins_two_things(self) -> Self:
        if self.source == self.target:
            raise ValueError(f"edge {self.source} cannot point at itself")
        return self


class SceneRevealBeat(Versioned):
    """What the sheet draws while one statement is being read.

    A scene states what is on the sheet; it does not say when each part arrives. The first GPS
    blueprint film therefore drew all five plates and all four relations in the first 120 frames of
    904, and the rest of the film was a finished drawing with a changing caption: 19 percent of
    frame pairs differed against a 40 percent floor, because the drawing had no schedule to follow.
    This is that schedule, declared per statement, so the sheet is still being built while the
    sentence that needs it is on screen.

    The binding is editorial, not derivable: which plate a sentence brings is a reading of the
    sentence, and a builder that guessed it from the edge walk would be inventing the edit.
    """

    statement: int = Field(ge=0, le=7, description="Index into the scene's statements")
    nodes: list[str] = Field(default_factory=list, max_length=24, description="Node ids that arrive with this statement")
    edges: list[tuple[str, str]] = Field(
        default_factory=list, max_length=24, description="Edges that arrive with it, as (from, to) node ids"
    )


class VisualLanguageScene(Versioned):
    scene_id: str = Field(min_length=1, max_length=120)
    title: str = Field(min_length=1, max_length=200)
    subtitle: str | None = Field(default=None, max_length=200)
    nodes: list[SceneNode] = Field(min_length=1, max_length=24)
    # Which nodes are stations on a chain, in order, when a language draws this scene as one. Absent
    # means every node is a station. A station carries a time; a fact that is not a station (a
    # comparison, a range, a caveat) is not on the timeline and is not drawn along it.
    stations: list[str] | None = None
    axis: SceneAxis | None = None
    edges: list[SceneEdge] = Field(default_factory=list, max_length=48)
    statements: list[str] = Field(min_length=1, max_length=8)
    statement_evidence: list[list[int]] = Field(min_length=1, max_length=8)
    sources: list[str] = Field(min_length=1, max_length=12)
    # Which quantity the film's claim turns on, and therefore which one the value line states.
    # Required whenever the scene carries a quantity: an optional field here is the original defect
    # wearing a schema, because the films would keep not stating their value and every gate would
    # stay green. Absent is legal only for a scene that carries no quantity at all.
    headline_quantity: str | None = None
    # When each part of the sheet arrives, per statement. Absent means the language keeps its own
    # fixed entrance, which is what every scene written before this field did.
    reveal_beats: list[SceneRevealBeat] = Field(default_factory=list, max_length=8)

    @model_validator(mode="after")
    def every_source_can_be_followed(self) -> Self:
        """A source has to be a pointer a reader can open, not a name.

        The list accepted any non-empty string, so "NIST, atomic clocks and the GPS time offset"
        satisfied the evidence contract while leaving a reader with nothing to check. Every entry
        now carries a locator: an http(s) URL or a DOI. A citation nobody can follow is a claim
        wearing the word source, which is the defect this contract exists to prevent.
        """
        for index, source in enumerate(self.sources):
            if not _LOCATOR.search(source):
                raise ValueError(
                    f"scene {self.scene_id} source {index} carries no locator a reader can follow: "
                    f"{source[:120]!r} needs an http(s) URL or a DOI"
                )
        return self

    @model_validator(mode="after")
    def a_scene_with_a_quantity_names_its_headline(self) -> Self:
        quantified = [node.id for node in self.nodes if node.quantity is not None]
        if not quantified:
            if self.headline_quantity is not None:
                raise ValueError(
                    f"scene {self.scene_id} declares headline_quantity {self.headline_quantity!r} but carries no quantity"
                )
            return self
        if self.headline_quantity is None:
            raise ValueError(
                f"scene {self.scene_id} carries {len(quantified)} quantities and declares no headline_quantity: "
                f"one of {', '.join(quantified)} is the quantity the film's claim turns on"
            )
        if self.headline_quantity not in quantified:
            raise ValueError(
                f"scene {self.scene_id} declares headline_quantity {self.headline_quantity!r}, which is not a "
                f"quantified node; quantified nodes are {', '.join(quantified)}"
            )
        return self

    @model_validator(mode="after")
    def every_element_arrives_once_and_in_order(self) -> Self:
        """The reveal schedule has to account for the whole sheet, exactly once, in reading order.

        Three failures this refuses, each of which renders as a plausible drawing:
        an element nobody draws (the sheet is missing a plate and every still looks finished), an
        element drawn twice (it arrives twice, or a later beat redraws what is already there), and a
        relation arriving before either of the plates it joins (an arrow out of nothing).
        """
        if not self.reveal_beats:
            return self
        node_ids = [node.id for node in self.nodes]
        edge_pairs = [(edge.source, edge.target) for edge in self.edges]
        seen_nodes: list[str] = []
        seen_edges: list[tuple[str, str]] = []
        revealed: set[str] = set()
        last_statement = -1
        for beat in self.reveal_beats:
            if beat.statement <= last_statement:
                raise ValueError(
                    f"scene {self.scene_id}: reveal beats must be in reading order and each statement once; "
                    f"statement {beat.statement} follows {last_statement}"
                )
            last_statement = beat.statement
            if beat.statement >= len(self.statements):
                raise ValueError(
                    f"scene {self.scene_id}: reveal beat names statement {beat.statement} but the scene has "
                    f"{len(self.statements)}"
                )
            if not beat.nodes and not beat.edges:
                raise ValueError(
                    f"scene {self.scene_id}: the beat for statement {beat.statement} brings nothing, so that "
                    "sentence is read over a still sheet"
                )
            for node_id in beat.nodes:
                if node_id not in node_ids:
                    raise ValueError(f"scene {self.scene_id}: reveal beat draws unknown node {node_id!r}")
                seen_nodes.append(node_id)
            for pair in beat.edges:
                if pair not in edge_pairs:
                    raise ValueError(f"scene {self.scene_id}: reveal beat draws unknown edge {pair[0]} -> {pair[1]}")
                if pair[0] not in revealed and pair[0] not in beat.nodes:
                    raise ValueError(
                        f"scene {self.scene_id}: the relation {pair[0]} -> {pair[1]} arrives with statement "
                        f"{beat.statement} but {pair[0]} is not on the sheet yet"
                    )
                if pair[1] not in revealed and pair[1] not in beat.nodes:
                    raise ValueError(
                        f"scene {self.scene_id}: the relation {pair[0]} -> {pair[1]} arrives with statement "
                        f"{beat.statement} but {pair[1]} is not on the sheet yet"
                    )
                seen_edges.append(pair)
            revealed.update(beat.nodes)
        missing_nodes = [node_id for node_id in node_ids if node_id not in seen_nodes]
        if missing_nodes:
            raise ValueError(
                f"scene {self.scene_id}: no reveal beat draws {', '.join(missing_nodes)}; the schedule has to "
                "account for every node on the sheet"
            )
        twice = [node_id for node_id in set(seen_nodes) if seen_nodes.count(node_id) > 1]
        if twice:
            raise ValueError(f"scene {self.scene_id}: {', '.join(sorted(twice))} arrives in more than one beat")
        missing_edges = [pair for pair in edge_pairs if pair not in seen_edges]
        if missing_edges:
            raise ValueError(
                f"scene {self.scene_id}: no reveal beat draws "
                + ", ".join(f"{pair[0]} -> {pair[1]}" for pair in missing_edges)
            )
        twice_edges = [pair for pair in set(seen_edges) if seen_edges.count(pair) > 1]
        if twice_edges:
            raise ValueError(
                f"scene {self.scene_id}: "
                + ", ".join(f"{pair[0]} -> {pair[1]}" for pair in sorted(twice_edges))
                + " arrives in more than one beat"
            )
        return self

    @model_validator(mode="after")
    def the_scene_is_internally_grounded(self) -> Self:
        ids = [node.id for node in self.nodes]
        if len(set(ids)) != len(ids):
            raise ValueError("scene node ids must be unique")
        known = set(ids)
        for edge in self.edges:
            if edge.source not in known or edge.target not in known:
                raise ValueError(f"edge {edge.source} -> {edge.target} names a node the scene does not have")
        if len(self.statement_evidence) != len(self.statements):
            raise ValueError("every statement needs its own evidence list")
        limit = len(self.sources)
        for node in self.nodes:
            if any(index < 0 or index >= limit for index in node.evidence):
                raise ValueError(f"node {node.id} cites a source the scene does not list")
        for edge in self.edges:
            if any(index < 0 or index >= limit for index in edge.evidence):
                raise ValueError(f"edge {edge.source} -> {edge.target} cites a source the scene does not list")
        for index, evidence in enumerate(self.statement_evidence):
            if not evidence or any(item < 0 or item >= limit for item in evidence):
                raise ValueError(f"statement {index} cites no listed source")
        return self
