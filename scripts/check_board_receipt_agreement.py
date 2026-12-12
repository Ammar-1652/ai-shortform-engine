"""Do a film's receipt and its authorization agree, field by field?

WHY THIS EXISTS. The two documents agreed on the direction and content digests only inside the receipt's
`artifact_integrity_verified` evidence - a sentence. A reader could see that they agreed; nothing could
check it. The props fingerprint and the frame count agreed as fields, the direction digest agreed as
prose, and the receipt's `authorization_id` was the props fingerprint because the authorization had no id
of its own. Agreement that lives in a sentence is readable and not checkable, which is the difference
this round is about.

WHAT IS COMPARED, all of them fields now:

    authorization.authorization_id      receipt.authorization_id
    authorization.direction_id          receipt.direction_id
    authorization.direction_sha256      receipt.direction_sha256
    authorization.content_set_sha256    receipt.content_set_sha256
    authorization.props_fingerprint     receipt.props_fingerprint
    authorization.expected_frames       receipt.frames

A receipt that names a superseded authorization fails here, which is the point: a pair on disk has to be
one pair, not two documents that were once about the same film.

    PYTHONPATH=src .venv/bin/python3 scripts/check_board_receipt_agreement.py --plant

--plant changes one character of the receipt's direction_sha256 and requires the rule to name that field.

Exit 0 when every pair agrees, 1 when one does not, 3 when a pair is not on this box.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from clipforge.hero.board_film import BoardFilmAuthorization, BoardFilmReceipt  # noqa: E402

DIRECTORY = Path("docs/operations/round41-board-films")
CELLS = ("gps", "spacing", "heatpump")

PAIRS = (
    ("authorization_id", "authorization_id"),
    ("direction_id", "direction_id"),
    ("direction_sha256", "direction_sha256"),
    ("content_set_sha256", "content_set_sha256"),
    ("props_fingerprint", "props_fingerprint"),
    ("expected_frames", "frames"),
)


def disagreements(authorization: dict, receipt: dict) -> list[str]:
    """Every field on which the receipt disagrees with the authorization that governs it."""
    found = []
    for field_in_authorization, field_in_receipt in PAIRS:
        left = authorization.get(field_in_authorization)
        right = receipt.get(field_in_receipt)
        if left != right:
            found.append(
                f"{field_in_authorization}: the authorization says {left!r}, the receipt says {right!r} "
                f"(as {field_in_receipt})"
            )
    return found


def main() -> int:
    parser = argparse.ArgumentParser(description="Compare each receipt with the authorization it names.")
    parser.add_argument("--plant", action="store_true", help="require the rule to name a one-character change")
    parser.add_argument("--report", help="write the result here")
    args = parser.parse_args()

    missing = [
        f"{cell}-{kind}.json" for cell in CELLS for kind in ("authorization", "receipt")
        if not (ROOT / DIRECTORY / f"{cell}-{kind}.json").is_file()
    ]
    if missing:
        print(f"not run, these documents are not on this box: {', '.join(missing)}")
        return 3

    violations = []
    measured = []
    for cell in CELLS:
        authorization = json.loads((ROOT / DIRECTORY / f"{cell}-authorization.json").read_text(encoding="utf-8"))
        receipt = json.loads((ROOT / DIRECTORY / f"{cell}-receipt.json").read_text(encoding="utf-8"))
        # Loaded through the models as well as compared as dictionaries: a field the model does not carry
        # is a field the check cannot compare, and the model is where that would go wrong silently.
        BoardFilmAuthorization.from_dict(authorization)
        receipt_model = BoardFilmReceipt(
            **{key: receipt[key] for key in BoardFilmReceipt.__dataclass_fields__ if key in receipt}
        )
        if receipt_model.film_sha256 is None:
            violations.append(f"{cell}: the receipt carries no film hash, so its pair cannot be checked")
        found = disagreements(authorization, receipt)
        measured.append({"cell": cell, "fields": len(PAIRS), "disagreements": found})
        violations.extend(f"{cell}: {item}" for item in found)

    plant_note = "not asked"
    if args.plant:
        cell = CELLS[0]
        authorization = json.loads((ROOT / DIRECTORY / f"{cell}-authorization.json").read_text(encoding="utf-8"))
        receipt = json.loads((ROOT / DIRECTORY / f"{cell}-receipt.json").read_text(encoding="utf-8"))
        original = receipt["direction_sha256"]
        changed = ("0" if original[0] != "0" else "1") + original[1:]
        receipt["direction_sha256"] = changed
        found = disagreements(authorization, receipt)
        if not any(item.startswith("direction_sha256:") for item in found):
            violations.append("plant: a receipt whose direction_sha256 changed by one character was not refused")
            plant_note = "the rule accepted a receipt one character away from its authorization"
        else:
            plant_note = f"one character in the receipt's direction_sha256 is refused: {found[0]}"

    result = {"pairs": measured, "plant": plant_note, "violations": violations}
    if args.report:
        Path(args.report).write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    for entry in measured:
        print(f"{entry['cell']}: {entry['fields']} field(s) compared")
    if args.plant:
        print(f"plant: {plant_note}")
    if violations:
        print(f"\n{len(violations)} violation(s):")
        for violation in violations:
            print(f"  - {violation}")
        return 1
    print("\nok: every receipt agrees with the authorization it names, field by field")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
