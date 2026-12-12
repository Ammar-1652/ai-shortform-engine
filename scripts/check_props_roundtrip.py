"""The builder's output must load back through the model that produced it.

The builder used to write `quiets` and `fingerprint` beside the compiled props, and FixtureProps forbids
unknown fields, so the builder's own document could not be loaded through its own model - the rebind
field's shape again, a writer producing documents its model rejects. `quiets` is a typed field now and the
fingerprint is not written beside the props at all, so the round trip is the check that keeps it that way.

Three readings, and the last two are plants: without them a green round trip says only that the two sides
agree today, not that the check would notice if they stopped.

usage: .venv/bin/python scripts/check_props_roundtrip.py
Exit 0 when the round trip holds and both plants are refused, 1 otherwise, 3 when an input is missing.
"""
from __future__ import annotations

import copy
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from clipforge.hero.declared_alignment import DeclaredAlignmentDocument  # noqa: E402
from clipforge.hero.fixture_compiler import FixtureProps, compile_fixture_props  # noqa: E402
from clipforge.hero.fixture_direction import FixtureDirection  # noqa: E402

DIRECTION = ROOT / "configs" / "fixtures" / "round41-heatpump-direction-v1.json"
SCENE = ROOT / "apps/renderer/src/languages/heatpump-scene.generated.json"
CONTENT = ROOT / "configs" / "editorial" / "visual-language-heatpump-v1.json"
ALIGNMENT = ROOT / "docs" / "operations" / "round41-hero-proof" / "round41-heatpump-synthetic-v1.declared-alignment.json"


def main() -> int:
    missing = [str(path) for path in (DIRECTION, SCENE, CONTENT, ALIGNMENT) if not path.is_file()]
    if missing:
        print(f"not run, these inputs are not on this box: {', '.join(missing)}")
        return 3

    direction = FixtureDirection.model_validate_json(DIRECTION.read_text(encoding="utf-8"))
    alignment = DeclaredAlignmentDocument.model_validate_json(ALIGNMENT.read_text(encoding="utf-8"))
    scene = json.loads(SCENE.read_text(encoding="utf-8"))["scene"]
    edges = json.loads(CONTENT.read_text(encoding="utf-8"))["edges"]

    compiled, problems = compile_fixture_props(direction, alignment, scene, edges)
    if compiled is None:
        print(json.dumps({"refused": True, "problems": problems}, ensure_ascii=False, indent=2))
        return 1

    document = compiled.model_dump(mode="json")
    loaded = FixtureProps.model_validate(json.loads(json.dumps(document)))
    round_trip = loaded.model_dump(mode="json") == document

    def refuses(payload: dict) -> tuple[bool, str]:
        try:
            FixtureProps.model_validate(payload)
        except Exception as error:  # pydantic's ValidationError, named in the detail
            return True, type(error).__name__
        return False, "accepted"

    extra = copy.deepcopy(document)
    extra["fingerprint"] = compiled.fingerprint()
    extra_refused, extra_detail = refuses(extra)

    missing_quiets = copy.deepcopy(document)
    missing_quiets.pop("quiets", None)
    missing_refused, missing_detail = refuses(missing_quiets)

    report = {
        "round_trip_equal": round_trip,
        "quiets_in_the_model": "quiets" in FixtureProps.model_fields,
        "plant_extra_key_refused": extra_refused,
        "plant_extra_key_detail": extra_detail,
        "plant_missing_quiets_refused": missing_refused,
        "plant_missing_quiets_detail": missing_detail,
        "verdict": "pass" if round_trip and extra_refused and missing_refused else "refused",
    }
    print(json.dumps(report, indent=2))
    return 0 if report["verdict"] == "pass" else 1


if __name__ == "__main__":
    raise SystemExit(main())
