"""Generate the demo scene as data and as TypeScript from the shared content set.

The six languages render one content set so a comparison between them is controlled. That content
lives in configs/editorial/visual-language-demo-gps-v1.json; this script compiles it twice from the
same run: a JSON artifact that downstream tooling reads directly, and the TypeScript module the
renderer imports. The TypeScript carries the JSON's sha256, and `--check` refuses when either file
is missing, stale, or produced from a different generation, so the two cannot drift apart.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

from clipforge.paths import find_repo_root
from clipforge.schemas.visual_language_scene import (
    SceneAxis,
    SceneEdge,
    SceneNode,
    SceneQuantity,
    SceneRevealBeat,
    VisualLanguageScene,
)

SOURCE = Path("configs/editorial/visual-language-demo-gps-v1.json")
OUTPUT = Path("apps/renderer/src/languages/demo-scene.generated.ts")
DATA = Path("apps/renderer/src/languages/demo-scene.generated.json")
LANGUAGES = Path("apps/renderer/src/languages")


def paths_for(stem: str) -> tuple[Path, Path]:
    """The artifact pair for one content set: <stem>.generated.json and .ts side by side."""
    return LANGUAGES / f"{stem}.generated.ts", LANGUAGES / f"{stem}.generated.json"


# The renderer's older drawing fields, derived from the typed meaning rather than authored by hand.
# A language that only understands role/value/edges keeps working; a language that understands the
# typed contract draws what the content actually says.
ROLE_BY_KIND = {
    "entity": "concept",
    "object": "object",
    "process_step": "step",
    "relationship": "concept",
    "quantity": "quantity",
    "measurement": "quantity",
    "state": "label",
    "action": "step",
    "evidence_label": "label",
    "metaphor": "concept",
}

EDGE_KIND_BY_RELATION = {
    "causes": "flow",
    "produces": "flow",
    "enables": "flow",
    "carries": "flow",
    "sequence": "flow",
    "measures": "relation",
    "supports": "relation",
    "part_of": "relation",
    "contrast": "relation",
}


STRESS_SOURCE = Path("configs/editorial/visual-language-caption-stress-v1.json")

# The roles the layouts know, as the older content sets state them.
LEGACY_ROLES = {"concept", "step", "quantity", "object", "label"}


def stress_scene_document(root: Path, source: Path = STRESS_SOURCE) -> dict:
    """Compile a content set that predates the typed contract into the artifact shape.

    ``configs/editorial/visual-language-caption-stress-v1.json`` states nodes as
    id/label/role/value and edges as from/to/kind. It has no archetype, semantic role, style or
    evidence, so it cannot become a ``VisualLanguageScene`` without inventing the metadata the typed
    contract exists to require, and a builder that guessed an archetype per label would be making
    the content up. The caption fit test needs this set for its statements, which the older shape
    states in full (163, 180 and 159 characters), so it is compiled here into the shape the props
    builder reads and the typed path stays untouched.

    The older ``value`` is dropped rather than promoted: it runs 1 to 5 down the nodes, which
    sequences them, and a value a viewer could read needs a metric, unit, scope and comparison that
    this set never states. A quantity invented from an ordinal is exactly the decorative encoding
    this round is removing.
    """
    payload = json.loads((root / source).read_text(encoding="utf-8"))
    nodes = []
    for node in payload["nodes"]:
        role = node.get("role")
        if role not in LEGACY_ROLES:
            raise ValueError(f"node {node.get('id')} states role {role!r}, which no layout knows")
        entry = {"id": node["id"], "label": node["label_ar"], "role": role}
        if node.get("label_en"):
            entry["note"] = node["label_en"]
        nodes.append(entry)
    return {
        "scene_id": payload["scene_id"],
        "title": payload["title_ar"],
        "subtitle": payload.get("title_en"),
        "sources": payload.get("sources", []),
        "nodes": nodes,
        "edges": [
            {"from": edge["from"], "to": edge["to"], "kind": edge.get("kind", "flow")}
            for edge in payload.get("edges", [])
        ],
        "statements": payload["statements_ar"],
    }


def scene_document(root: Path, source: Path = SOURCE) -> tuple[dict, dict]:
    payload = json.loads((root / source).read_text(encoding="utf-8"))
    typed = VisualLanguageScene(
        scene_id=payload["scene_id"],
        title=payload["title_ar"],
        subtitle=payload["title_en"],
        nodes=[
            SceneNode(
                id=node["id"],
                label=node["label_ar"],
                note=node.get("label_en"),
                kind=node["kind"],
                semantic_role=node["semantic_role"],
                style=node["style"],
                object=node["object"],
                quantity=SceneQuantity(**node["quantity"]) if node.get("quantity") else None,
                time=SceneQuantity(**node["time"]) if node.get("time") else None,
                evidence=node["evidence"],
            )
            for node in payload["nodes"]
        ],
        edges=[
            SceneEdge(
                **{
                    "from": edge["from"],
                    "to": edge["to"],
                    "relation": edge["relation"],
                    "label": edge.get("label_ar"),
                    "evidence": edge["evidence"],
                }
            )
            for edge in payload["edges"]
        ],
        statements=payload["statements_ar"],
        statement_evidence=payload["statement_evidence"],
        sources=payload["sources"],
        headline_quantity=payload.get("headline_quantity"),
        stations=payload.get("stations"),
        axis=SceneAxis(**payload["axis"]) if payload.get("axis") else None,
        reveal_beats=[
            SceneRevealBeat(
                statement=beat["statement"],
                nodes=list(beat.get("nodes", [])),
                edges=[(edge[0], edge[1]) for edge in beat.get("edges", [])],
            )
            for beat in payload.get("reveal_beats", [])
        ],
    )
    nodes = []
    for node in typed.nodes:
        # Absent keys rather than nulls: the renderer's types say a quantity either exists with its
        # meaning or is not there at all.
        entry: dict[str, object] = {
            "id": node.id,
            "label": node.label,
            "kind": node.kind,
            "semantic_role": node.semantic_role,
            "style": node.style,
            "object": node.object,
            "role": ROLE_BY_KIND[node.kind],
            "evidence": node.evidence,
        }
        if node.note is not None:
            entry["note"] = node.note
        if node.quantity is not None:
            entry["quantity"] = node.quantity.model_dump(mode="json")
        if node.time is not None:
            entry["time"] = node.time.model_dump(mode="json")
        nodes.append(entry)
    edges = [
        {
            "from": edge.source,
            "to": edge.target,
            "relation": edge.relation,
            "kind": EDGE_KIND_BY_RELATION[edge.relation],
            "label": edge.label,
            "evidence": edge.evidence,
        }
        for edge in typed.edges
    ]
    scene = {
        "scene_id": typed.scene_id,
        "title": typed.title,
        "subtitle": typed.subtitle,
        "sources": typed.sources,
        "nodes": nodes,
        "edges": edges,
        "statements": typed.statements,
        "statement_evidence": typed.statement_evidence,
    }
    if typed.stations:
        scene["stations"] = typed.stations
    if typed.axis is not None:
        scene["axis"] = typed.axis.model_dump(mode="json")
    if typed.headline_quantity is not None:
        scene["headline_quantity"] = typed.headline_quantity
    if typed.reveal_beats:
        # When each part of the sheet arrives, so a drawing can spread its own construction across the
        # film instead of finishing it in the opening seconds.
        scene["reveal_beats"] = [
            {"statement": beat.statement, "nodes": beat.nodes, "edges": [list(edge) for edge in beat.edges]}
            for beat in typed.reveal_beats
        ]
    return payload, scene


def scene_sha256(scene: dict) -> str:
    return hashlib.sha256(
        json.dumps(scene, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()


def export_name(stem: str) -> str:
    """One module per content set, so two of them can be imported side by side without colliding."""
    if stem == "demo-scene":
        return "DEMO_SCENE"
    return stem.replace("-scene", "").upper().replace("-", "_") + "_SCENE"


def render(root: Path, source: Path = SOURCE, stem: str = "demo-scene") -> tuple[str, str]:
    payload, scene = scene_document(root, source)
    digest = scene_sha256(scene)
    name = export_name(stem)
    data = json.dumps({"scene_id": payload["scene_id"], "scene_sha256": digest, "scene": scene},
                      ensure_ascii=False, indent=2) + "\n"
    typescript = (
        "/** Generated by scripts/generate_visual_language_scene.py; do not edit. */\n"
        f"import type {{ Scene }} from \"./scene.js\";\n\n"
        f"export const {name}_ID = {json.dumps(payload['scene_id'])};\n\n"
        f"export const {name}_SHA256 = {json.dumps(digest)};\n\n"
        f"export const {name}: Scene = {json.dumps(scene, ensure_ascii=False, indent=2)} as Scene;\n"
    )
    return typescript, data


def check(root: Path, source: Path = SOURCE, stem: str = "demo-scene") -> list[str]:
    typescript, data = render(root, source, stem)
    output, data_path = paths_for(stem)
    problems = []
    for path, expected in ((output, typescript), (data_path, data)):
        target = root / path
        if not target.is_file():
            problems.append(f"{path} is missing")
        elif target.read_text(encoding="utf-8") != expected:
            problems.append(f"{path} is stale or came from a different generation")
    if problems:
        return problems
    artifact = json.loads((root / data_path).read_text(encoding="utf-8"))
    if artifact["scene_sha256"] != scene_sha256(artifact["scene"]):
        problems.append("scene json digest does not match its own scene")
    module = (root / output).read_text(encoding="utf-8")
    if f'"{artifact["scene_sha256"]}"' not in module:
        problems.append("typescript module does not carry the scene json digest")
    return problems


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true", help="fail when either generated file is stale")
    parser.add_argument("--content", type=Path, default=SOURCE, help="content set to compile")
    parser.add_argument("--stem", default="demo-scene", help="artifact stem, e.g. demo-scene or spacing-scene")
    args = parser.parse_args()
    root = find_repo_root()
    output, data_path = paths_for(args.stem)
    if args.check:
        problems = check(root, args.content, args.stem)
        for problem in problems:
            print(problem)
        return 1 if problems else 0
    typescript, data = render(root, args.content, args.stem)
    (root / output).write_text(typescript, encoding="utf-8")
    (root / data_path).write_text(data, encoding="utf-8")
    print(f"wrote {output} and {data_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
