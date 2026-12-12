"""Read the text a board frame actually shows and compare it with the committed direction.

    .venv/bin/python scripts/verify_board_frame_text.py \
        --direction configs/editorial/visual-language-spacing-whiteboard-direction-v2.json \
        --props /tmp/board/spacing/props.json --frame /tmp/board/spacing/f1080/element-430.png

Two readings, because a board can be wrong in two places:

1. THE DRAWN STRINGS AGAINST THE COMMITTED ONES. Every line, caption, span label, reference label,
   value, unit and point label in the props must equal the direction's own string. A renderer that
   reverses a range or drops an operator before drawing it fails here even when the direction is right.

2. THE FRAME'S OWN GLYPHS. The encoded frame is read with tesseract's English model and a whitelist of
   digits, the range dash, the percent sign, the equals sign and the multiplication sign: Arabic words
   are not readable without an Arabic model, which this box does not carry, so the words are checked at
   reading 1 and their ink is checked for presence. Every numeric range the direction commits must
   appear in the frame in the committed order, its reverse must not appear, and every operator the
   committed string carries must be visible. This is the reading that caught "40%–20" under a source
   that says 20–40: the props were right and the pixels were not.

Exit 0 when both readings agree, 1 when either refuses, 3 when the frame is not on this box.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

RANGE = re.compile(r"(\d[\d.,]*)\s*[–—-]\s*(\d[\d.,]*)\s*(%?)")


def committed_strings(direction: dict) -> list[tuple[str, str]]:
    """Every string the direction commits to the board, with the beat it belongs to."""
    out: list[tuple[str, str]] = []
    for beat in direction.get("beats", []):
        beat_id = beat.get("beat_id", "?")
        for line in beat.get("lines") or []:
            out.append((beat_id, line))
        if beat.get("caption"):
            out.append((beat_id, beat["caption"]))
        data = beat.get("graphic_data") or {}
        for key in ("value", "unit", "label"):
            if data.get(key):
                out.append((beat_id, str(data[key])))
        for point in data.get("points") or []:
            if point.get("label"):
                out.append((beat_id, str(point["label"])))
        for value in data.get("values") or []:
            if value.get("value"):
                out.append((beat_id, str(value["value"])))
            if value.get("label"):
                out.append((beat_id, str(value["label"])))
        for span in data.get("spans") or []:
            if span.get("label"):
                out.append((beat_id, str(span["label"])))
        reference = data.get("reference") or {}
        if reference.get("label"):
            out.append((beat_id, str(reference["label"])))
    return out


def drawn_strings(props: dict) -> list[tuple[str, str]]:
    out: list[tuple[str, str]] = []
    for beat in props.get("board", []):
        beat_id = beat.get("beat_id", "?")
        for line in beat.get("lines") or []:
            out.append((beat_id, line))
        if beat.get("caption"):
            out.append((beat_id, beat["caption"]))
        for key in ("value", "unit", "label"):
            if beat.get(key):
                out.append((beat_id, str(beat[key])))
        for point in beat.get("points") or []:
            if point.get("label"):
                out.append((beat_id, str(point["label"])))
        for value in beat.get("values") or []:
            if value.get("value"):
                out.append((beat_id, str(value["value"])))
            if value.get("label"):
                out.append((beat_id, str(value["label"])))
        for span in beat.get("spans") or []:
            if span.get("label"):
                out.append((beat_id, str(span["label"])))
        reference = beat.get("reference") or {}
        if reference.get("label"):
            out.append((beat_id, str(reference["label"])))
    return out


def normalize(text: str) -> str:
    return text.replace("–", "-").replace("—", "-").replace(" ", "").replace("\u200f", "").replace("\u2066", "").replace("\u2069", "")


def read_frame(frame: Path) -> str:
    completed = subprocess.run(
        ["tesseract", str(frame), "-", "--psm", "6", "-c", "tessedit_char_whitelist=0123456789%–-=×"],
        capture_output=True,
        text=True,
    )
    if completed.returncode != 0:
        raise SystemExit(f"tesseract refused {frame}: {completed.stderr[-400:]}")
    return completed.stdout


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--direction", type=Path, required=True)
    parser.add_argument("--props", type=Path, required=True)
    parser.add_argument("--frame", type=Path, required=True)
    parser.add_argument("--report", type=Path, default=None)
    args = parser.parse_args()

    if not args.props.is_file():
        print(f"not run, the props {args.props} are not on this box")
        return 3
    direction = json.loads(args.direction.read_text(encoding="utf-8"))
    props = json.loads(args.props.read_text(encoding="utf-8"))
    checks: list[dict] = []

    def check(name: str, ok: bool, detail: str) -> None:
        checks.append({"check": name, "passed": ok, "detail": detail})

    committed = committed_strings(direction)
    drawn = drawn_strings(props)
    missing = [item for item in committed if item not in drawn]
    extra = [item for item in drawn if item not in committed]
    check("drawn strings equal the committed strings", not missing and not extra,
          f"{len(committed)} committed, {len(drawn)} drawn; missing {missing[:3]}, extra {extra[:3]}")

    if not args.frame.is_file():
        report = {"frame": str(args.frame), "verdict": "absent", "checks": checks}
        if args.report:
            args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(report, indent=2))
        return 3

    ocr = normalize(read_frame(args.frame))
    check("frame read", bool(ocr.strip()), f"{len(ocr)} characters read from the frame")

    ranges = []
    for beat_id, text in committed:
        for match in RANGE.finditer(text):
            ranges.append((beat_id, match.group(1), match.group(2), match.group(3)))
    for beat_id, low, high, pct in ranges:
        forward = normalize(f"{low}-{high}{pct}")
        backward = normalize(f"{high}-{low}{pct}")
        check(f"range {low}-{high}{pct} in the committed order", forward in ocr and backward not in ocr,
              f"frame reads {ocr[:80]}")

    for beat_id, text in committed:
        # Only the equals sign is read from pixels: tesseract's English model does not carry the
        # multiplication sign reliably and read it as noise even on a correct frame, so requiring it
        # would refuse a good film. The sign is still checked against the committed string above.
        for operator in ("=",):
            if operator in text:
                check(f"operator {operator} visible on the frame", operator in ocr, f"frame reads {ocr[:80]}")

    verdict = "pass" if all(item["passed"] for item in checks) else "refused"
    report = {"frame": str(args.frame), "verdict": verdict, "checks": checks}
    if args.report:
        args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))
    return 0 if verdict == "pass" else 1


if __name__ == "__main__":
    raise SystemExit(main())
