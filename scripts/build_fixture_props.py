"""Build renderer props from a fixture direction, so the props are derived rather than hand-written.

The demo pair for the display-policy A/B was assembled by hand once, which is exactly the thing this
round exists to stop: a picture whose words came from an operator instead of from the direction. This
script is the only path from a direction document to props, and it prints the refusal list rather than
half a film when the compiler refuses.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from clipforge.hero.content_binding import ContentBindingError, require_current_binding  # noqa: E402
from clipforge.hero.declared_alignment import DeclaredAlignmentDocument  # noqa: E402
from clipforge.hero.fixture_compiler import compile_fixture_props  # noqa: E402
from clipforge.hero.fixture_direction import FixtureDirection  # noqa: E402
from clipforge.hero.language_capabilities import unhonoured  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--direction", required=True)
    parser.add_argument("--alignment", required=True)
    parser.add_argument("--scene", required=True)
    parser.add_argument("--content-set", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()

    try:
        direction = FixtureDirection.model_validate_json(Path(args.direction).read_text())
    except Exception as refusal:  # pydantic's message names the field and says what to use instead
        print(json.dumps({"refused": True, "problems": [str(refusal)]}, ensure_ascii=False, indent=2))
        return 1
    # A language honours a declared set of fields. Anything else the direction sets would be dropped in
    # silence, which is how `comparison` and `relation_ids` reached the props and never reached the film.
    ignored = unhonoured(direction)
    if ignored:
        print(json.dumps({"refused": True, "problems": ignored}, ensure_ascii=False, indent=2))
        return 1
    alignment = DeclaredAlignmentDocument.model_validate_json(Path(args.alignment).read_text())
    scene_document = json.loads(Path(args.scene).read_text())
    # The generated scene file wraps the scene with its own sha, so a scene passed straight in would
    # reach the renderer with no nodes on it. Unwrap the one level rather than trusting the caller.
    scene = scene_document.get("scene", scene_document)
    content = json.loads(Path(args.content_set).read_text())
    content_edges = content.get("edges", [])
    # The direction declares the content set it is built from. Nothing compared the two until now, and
    # three directions in the tree declared a digest the content no longer had: a direction bound to a
    # stale digest is source-adjacent, not source-bound, so the build refuses rather than carries it.
    try:
        require_current_binding(direction.model_dump(mode="json"), Path(args.content_set))
    except ContentBindingError as refusal:
        print(json.dumps({"refused": True, "problems": [str(refusal)]}, ensure_ascii=False, indent=2))
        return 1

    # A direction that cites a relation and a content set that carries no edges produce a beat that
    # draws no nodes, no relation and no complaint. That is how a rebuild of the fixture props came out
    # with empty node_ids on every beat and looked fine: the wrong content set was passed and nothing
    # said so. The compiler allows no edges; this path requires them, so the refusal belongs here.
    missing_edges = [
        f"{beat.beat_id}: cites {beat.relation_ids} and the content set carries no edges"
        for beat in direction.beats
        if beat.relation_ids and not content_edges
    ]
    if missing_edges:
        print(json.dumps({"refused": True, "problems": missing_edges}, ensure_ascii=False, indent=2))
        return 1

    props, problems = compile_fixture_props(direction, alignment, scene, content_edges)
    if props is None:
        print(json.dumps({"refused": True, "problems": problems}, ensure_ascii=False, indent=2))
        return 1
    document = props.model_dump(mode="json")
    # The renderer needs the silences as frames, and it needs them to hold the beat they belong to.
    document["quiets"] = [
        {"beat_id": quiet.beat_id, "start_frame": quiet.start_frame, "end_frame": quiet.end_frame}
        for quiet in props.quiet_intervals
    ]
    document["fingerprint"] = props.fingerprint()
    Path(args.out).write_text(json.dumps(document, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps({"out": args.out, "fingerprint": document["fingerprint"],
                      "beats": [{b["beat_id"]: b["display_mode"]} for b in document["beats"]]},
                     ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
