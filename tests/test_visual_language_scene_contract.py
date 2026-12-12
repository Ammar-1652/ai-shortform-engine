"""The typed scene contract: meaning, quantity and evidence, checked on the real content sets.

Round 39's scene was five ids, four edges and three statements plus one `value` column that the
isometric layout read as bar height. The contract below is what the brief asks for: a kind for each
node, a semantic role separate from how it is drawn, quantities that carry metric, unit, scope and
comparison, and a source for every factual claim.
"""

from __future__ import annotations

import importlib.util
import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from clipforge.paths import find_repo_root
from clipforge.schemas.visual_language_scene import (
    SceneEdge,
    SceneNode,
    SceneQuantity,
    VisualLanguageScene,
)

CONTENT_SETS = (
    "configs/editorial/visual-language-demo-gps-v1.json",
    "configs/editorial/visual-language-spacing-v1.json",
)


def _generator():
    root = find_repo_root()
    loader = importlib.util.spec_from_file_location("scene_generator", root / "scripts/generate_visual_language_scene.py")
    assert loader and loader.loader
    module = importlib.util.module_from_spec(loader)
    loader.loader.exec_module(module)
    return root, module


def _scene(root: Path, module, source: str) -> VisualLanguageScene:
    payload, _ = module.scene_document(root, Path(source))
    from clipforge.schemas.visual_language_scene import SceneNode as Node

    return VisualLanguageScene(
        scene_id=payload["scene_id"],
        title=payload["title_ar"],
        subtitle=payload["title_en"],
        nodes=[
            Node(
                id=node["id"],
                label=node["label_ar"],
                note=node.get("label_en"),
                kind=node["kind"],
                semantic_role=node["semantic_role"],
                style=node["style"],
                object=node["object"],
                quantity=SceneQuantity(**node["quantity"]) if node.get("quantity") else None,
                evidence=node["evidence"],
            )
            for node in payload["nodes"]
        ],
        edges=[
            SceneEdge(**{"from": edge["from"], "to": edge["to"], "relation": edge["relation"],
                         "label": edge.get("label_ar"), "evidence": edge["evidence"]})
            for edge in payload["edges"]
        ],
        statements=payload["statements_ar"],
        statement_evidence=payload["statement_evidence"],
        sources=payload["sources"],
        headline_quantity=payload.get("headline_quantity"),
    )


@pytest.mark.parametrize("source", CONTENT_SETS)
def test_real_content_sets_satisfy_the_contract(source: str) -> None:
    root, module = _generator()
    scene = _scene(root, module, source)
    assert scene.nodes and scene.statements
    for node in scene.nodes:
        assert node.evidence, f"{node.id} cites no source"
        assert node.semantic_role, f"{node.id} has no semantic role"
        if node.kind in {"quantity", "measurement"}:
            assert node.quantity is not None
            assert node.quantity.unit and node.quantity.scope and node.quantity.comparison
    for edge in scene.edges:
        assert edge.evidence
    # The generated module must carry the same typed fields the contract requires.
    _, emitted = module.scene_document(root, Path(source))
    assert all("kind" in node and "semantic_role" in node and "style" in node for node in emitted["nodes"])
    assert all("relation" in edge and "evidence" in edge for edge in emitted["edges"])


def test_a_quantity_without_its_meaning_is_refused() -> None:
    with pytest.raises(ValidationError, match="must carry its metric, unit, scope and comparison"):
        SceneNode(id="offset", label="38 microseconds", kind="quantity", semantic_role="measured error",
                  style="number", object="bar", evidence=[0])


def test_a_node_without_a_source_is_refused() -> None:
    with pytest.raises(ValidationError):
        SceneNode(id="fix", label="Your position", kind="state", semantic_role="outcome", style="label", object="receiver", evidence=[])


def test_a_metaphor_has_to_say_what_it_stands_for() -> None:
    with pytest.raises(ValidationError, match="what it stands for"):
        SceneNode(id="clock", label="a clock", kind="metaphor", semantic_role="time passing", style="icon", object="instrument",
                  evidence=[0])


def test_an_edge_cannot_name_a_node_the_scene_lacks() -> None:
    node = SceneNode(id="a", label="A", kind="entity", semantic_role="thing", style="label", object="unit", evidence=[0])
    with pytest.raises(ValidationError, match="names a node the scene does not have"):
        VisualLanguageScene(
            scene_id="s", title="t", nodes=[node],
            edges=[SceneEdge(**{"from": "a", "to": "b", "relation": "causes", "evidence": [0]})],
            statements=["s"], statement_evidence=[[0]], sources=["https://example.org/source"],
        )


def test_an_object_may_carry_a_measured_count() -> None:
    node = SceneNode(
        id="satellites", label="Four satellites", kind="object", semantic_role="infrastructure",
        style="icon", object="unit", evidence=[0],
        quantity=SceneQuantity(metric="satellites required", unit="satellites", value=4,
                               scope="minimum for a fix", comparison="minimum"),
    )
    assert node.quantity is not None and node.quantity.value == 4


def test_every_node_names_a_drawable_archetype() -> None:
    """A node says what to draw; the vocabulary says how each style draws it."""
    root, module = _generator()
    for source in CONTENT_SETS:
        payload, _ = module.scene_document(root, Path(source))
        for node in payload["nodes"]:
            assert node["object"], f"{node['id']} names no object archetype"


def test_python_and_typescript_agree_on_the_archetypes() -> None:
    """The renderer's registry and the schema's mirror cannot drift apart."""
    import re

    from clipforge.schemas.visual_language_scene import OBJECT_ARCHETYPES

    root = find_repo_root()
    source = (root / "apps/renderer/src/vocabulary/objects.ts").read_text(encoding="utf-8")
    registry = source.split("export const ARCHETYPES", 1)[1].split("\n};", 1)[0]
    declared = set(re.findall(r"^  ([a-z]+): \{$", registry, flags=re.MULTILINE))
    assert declared == set(OBJECT_ARCHETYPES), f"drifted: {declared ^ set(OBJECT_ARCHETYPES)}"


def test_a_label_that_repeats_a_word_is_refused() -> None:
    """A merge of two phrasings of one fact leaves the word they share twice.

    The heat-pump efficiency label read "3-5 efficiency times efficiency of the gas boiler" in a
    settled still, and every gate passed it: the number was right, the words were in the film's
    language, and nothing compared the label to itself.
    """
    with pytest.raises(ValidationError, match="repeats"):
        SceneNode(
            id="efficiency", label="\u20663-5\u2069 كفاءة أضعاف كفاءة غلاية الغاز", kind="quantity",
            semantic_role="efficiency against a natural gas boiler", style="number", object="interval",
            evidence=[0],
            quantity=SceneQuantity(metric="efficiency", unit="times", value=3, scope="s", comparison="c"),
        )


def test_a_label_with_one_number_twice_is_refused() -> None:
    """The other shape of a concatenation: two sentences about the same number, printed as one."""
    with pytest.raises(ValidationError, match="twice"):
        SceneNode(
            id="share", label="نحو \u206610\u2069% من التدفئة العالمية، و\u206610\u2069 بالمئة منها", kind="quantity",
            semantic_role="share of global space heating", style="number", object="share", evidence=[0],
            quantity=SceneQuantity(metric="share", unit="percent", value=10, scope="s", comparison="c"),
        )


def test_the_heat_pump_labels_say_each_fact_once() -> None:
    """The real content set, checked against the rule the still taught."""
    root, module = _generator()
    scene = _scene(root, module, "configs/editorial/visual-language-heatpump-v1.json")
    assert len(scene.nodes) == 4


def _quantified(node_id: str = "offset", **quantity) -> SceneNode:
    return SceneNode(
        id=node_id, label="38 microseconds a day", kind="quantity", semantic_role="drift",
        style="number", object="bar", evidence=[0],
        quantity=SceneQuantity(metric="clock offset", unit="microseconds per day", value=38,
                               scope="on orbit", comparison="approximate", **quantity),
    )


def _scene_with(nodes, headline):
    return VisualLanguageScene(
        scene_id="s", title="t", nodes=nodes, edges=[], statements=["s"], statement_evidence=[[0]],
        sources=["https://example.org/source"], headline_quantity=headline,
    )


def test_a_scene_that_carries_a_quantity_must_name_its_headline() -> None:
    """An optional headline is the original defect wearing a schema: the film would state no value
    and every gate would stay green."""
    with pytest.raises(ValidationError, match="declares no headline_quantity"):
        _scene_with([_quantified()], None)


def test_a_headline_must_be_a_quantified_node() -> None:
    plain = SceneNode(id="fix", label="Your position", kind="state", semantic_role="outcome", style="label",
                      object="receiver", evidence=[0])
    with pytest.raises(ValidationError, match="not a quantified node"):
        _scene_with([_quantified(), plain], "fix")


def test_a_scene_without_quantities_may_omit_the_headline_and_may_not_invent_one() -> None:
    plain = SceneNode(id="fix", label="Your position", kind="state", semantic_role="outcome", style="label",
                      object="receiver", evidence=[0])
    assert _scene_with([plain], None).headline_quantity is None
    with pytest.raises(ValidationError, match="carries no quantity"):
        _scene_with([plain], "fix")


def test_a_comparison_must_name_both_sides_in_the_films_language() -> None:
    with pytest.raises(ValidationError, match="name both sides"):
        SceneQuantity(metric="recall", unit="percent recall", value=47.3, value_second=36.7,
                      scope="839 assessments", comparison="spaced versus massed", unit_ar="بالمئة تذكر")


def test_two_sides_without_a_second_value_are_refused() -> None:
    with pytest.raises(ValidationError, match="states only one value"):
        SceneQuantity(metric="recall", unit="percent recall", value=47.3, scope="839 assessments",
                      comparison="spaced versus massed",
                      comparison_ar={"first": "التكرار المتباعد", "second": "الحشو"})


CONTENT_SETS_ALL = CONTENT_SETS + ("configs/editorial/visual-language-heatpump-v1.json",)
LRI, PDI = "\u2066", "\u2069"


def test_every_number_in_the_prose_is_isolated() -> None:
    """The value line copies the prose's treatment of a number, so the prose has to have one.

    A bare number beside Arabic can land on the wrong side of the words. Every number in every
    statement is wrapped in U+2066 ... U+2069 with the percent sign outside, and this holds the
    content to it so the renderer's copy cannot drift from a set that stopped doing it.
    """
    import re

    root = find_repo_root()
    bare: list[str] = []
    for source in CONTENT_SETS_ALL:
        payload = json.loads((root / source).read_text(encoding="utf-8"))
        for statement in payload["statements_ar"]:
            for match in re.finditer(r"[0-9][0-9.,\-]*", statement):
                before = statement[match.start() - 1] if match.start() else ""
                after = statement[match.end()] if match.end() < len(statement) else ""
                if before != LRI or after != PDI:
                    bare.append(f"{source}: {statement[max(0, match.start() - 12):match.end() + 4]!r}")
    assert not bare, "numbers in the prose are not isolated: " + "; ".join(bare[:4])


def test_a_source_without_a_locator_is_refused() -> None:
    """A citation a reader cannot follow is a name, not a source.

    The contract used to accept any non-empty string, so "NIST, atomic clocks and the GPS time
    offset" passed while leaving nothing to check. Both directions are asserted here: a bare name is
    refused, and the same name with a locator is accepted.
    """
    with pytest.raises(ValidationError, match="carries no locator"):
        VisualLanguageScene(
            scene_id="s", title="t", nodes=[_quantified()], edges=[], statements=["s"],
            statement_evidence=[[0]], sources=["NIST, atomic clocks and the GPS time offset"],
            headline_quantity="offset",
        )

    located = VisualLanguageScene(
        scene_id="s", title="t", nodes=[_quantified()], edges=[], statements=["s"],
        statement_evidence=[[0]],
        sources=[
            "NIST, How Do You Measure Your Location Using GPS? "
            "https://www.nist.gov/how-do-you-measure-it/how-do-you-measure-your-location-using-gps"
        ],
        headline_quantity="offset",
    )
    assert located.sources


def test_a_doi_is_a_locator() -> None:
    scene = VisualLanguageScene(
        scene_id="s", title="t", nodes=[_quantified()], edges=[], statements=["s"],
        statement_evidence=[[0]],
        sources=["Cepeda, N. J. et al. (2006). Psychological Bulletin 132(3), 354-380. doi:10.1037/0033-2909.132.3.354"],
        headline_quantity="offset",
    )
    assert scene.sources
