"""Report content coverage for one scene (and optionally one direction).

Usage:
  PYTHONPATH=src python3 scripts/report_claim_coverage.py --scene SCENE.json [--direction DIRECTION.json]
                                                          [--claims CLAIMS.json] [--json]

The claims file is the declared coverage contract: {"claims": [{"claim_id", "fact", "evidence_id",
"numbers"}], "order": [...], "repetitions": [{"claim_id", "purpose", "reason"}]}. Without one the report
still runs the duplicate detector, which is the part that needs no declaration: two rows asserting the
same fact is a defect whether or not anybody wrote down what the film was supposed to say.

Exit status is 1 when an unintended duplicate, a contradictory attribution or a missing required claim is
found, so this can sit in a gate; a declared repetition is not a failure, and a possible duplicate is
reported with its reasoning without failing the run.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from clipforge.hero.claim_coverage import (
    Claim,
    Repetition,
    RequiredClaims,
    Statement,
    coverage,
    summary,
)


def _scene_statements(scene: dict, props: dict | None = None) -> list[Statement]:
    # The id a statement is drawn under comes from the compiled props' caption regions, not from a
    # numbering this script invents: statement-0 is the region the renderer actually places the row in.
    region_ids = [region.get("id") for region in (props or {}).get("captionRegions", [])]
    return [
        Statement(
            source="scene",
            index=index,
            text=text,
            beat_id=region_ids[index] if index < len(region_ids) else None,
        )
        for index, text in enumerate(scene.get("statements") or [])
    ]


def _beat_statements(direction: dict) -> list[Statement]:
    selected = direction.get("selected_option_id")
    option = next((item for item in direction.get("options", []) if item.get("option_id") == selected), None)
    if option is None:
        return []
    return [
        Statement(source="beat", index=index, text=beat.get("display_text") or "", beat_id=beat.get("beat_id"))
        for index, beat in enumerate(option.get("beats") or [])
    ]


def _required(path: Path | None) -> RequiredClaims:
    if path is None:
        return RequiredClaims(claims=(), order=(), repetitions=())
    payload = json.loads(path.read_text(encoding="utf-8"))
    claims = tuple(
        Claim(
            claim_id=item["claim_id"],
            fact=item.get("fact", ""),
            evidence_id=item.get("evidence_id", ""),
            numbers=frozenset(str(number) for number in item.get("numbers", [])),
        )
        for item in payload.get("claims", [])
    )
    repetitions = tuple(
        Repetition(claim_id=item["claim_id"], purpose=item.get("purpose", "other"), reason=item.get("reason", ""))
        for item in payload.get("repetitions", [])
    )
    return RequiredClaims(claims=claims, order=tuple(payload.get("order", [])), repetitions=repetitions)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--scene", type=Path, required=True)
    parser.add_argument("--direction", type=Path)
    parser.add_argument("--claims", type=Path)
    parser.add_argument("--props", type=Path, help="compiled props, for the caption region id each statement is drawn under")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()

    scene_payload = json.loads(args.scene.read_text(encoding="utf-8"))
    scene = scene_payload.get("scene", scene_payload)
    props = json.loads(args.props.read_text(encoding="utf-8")) if args.props else None
    statements = _scene_statements(scene, props)
    if args.direction:
        statements += _beat_statements(json.loads(args.direction.read_text(encoding="utf-8")))

    findings = coverage(_required(args.claims), statements)
    counts = summary(findings)
    payload = {
        "scene_id": scene.get("scene_id"),
        "statements": [statement.label for statement in statements],
        "counts": counts,
        "findings": [
            {"kind": finding.kind, "detail": finding.detail, "statements": list(finding.statements), "numbers": list(finding.numbers)}
            for finding in findings
        ],
    }
    if args.json:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    else:
        print(f"{payload['scene_id']}: {len(statements)} statement(s) read")
        for statement in statements:
            print(f"  {statement.label:22} [{statement.kind}] {statement.text}")
        for finding in findings:
            print(f"  {finding.kind:24} {finding.detail}")
        print(f"  counts: {counts}")
    failing = (
        counts.get("unintended_duplicate", 0)
        + counts.get("missing_required_claim", 0)
        + counts.get("contradictory_attribution", 0)
    )
    return 1 if failing else 0


if __name__ == "__main__":
    sys.exit(main())
