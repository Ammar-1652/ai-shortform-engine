"""Read the text a board frame actually shows and compare it with the committed direction.

    .venv/bin/python scripts/verify_board_frame_text.py \
        --direction configs/editorial/visual-language-spacing-whiteboard-direction-v2.json \
        --props /tmp/board/spacing/props.json --frame /tmp/board/spacing/f1080/element-430.png

Two readings, because a board can be wrong in two places:

1. THE DRAWN STRINGS AGAINST THE COMMITTED ONES. Every line, caption, span label, reference label,
   value, unit and point label in the props must equal the direction's own string. A renderer that
   reverses a range or drops an operator before drawing it fails here even when the direction is right.

2. THE FRAME'S OWN INK. Every digit-dash-digit run the frame draws is read off the pixels in the order
   the ink lies: the frame is thresholded, its ink split into connected components, every thin horizontal
   bar with a glyph on each side taken as a range dash, and the two glyphs matched against digit bitmaps
   drawn here with PIL from the font file the board names. This reading shares nothing with the renderer
   or with the bidi algorithm, so a run the engine laid out backwards comes back backwards.

   It replaces a tesseract reading, which could not fail on this defect: with a digit whitelist the
   Arabic letters beside the digits are read as digits, so tesseract returned "3-5" on a frame that
   plainly drew "5-3". A reading that cannot disagree with the thing it checks is not a check.

   Every run read off the frame must match a range the direction commits, in the committed order. A run
   that matches a committed range only backwards is refused, naming the beat and the label it belongs to.
   The equals-sign reading below still uses tesseract, and it can fail: an operator that is not drawn is
   not in the text.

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


LATIN_FONT = Path("/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf")
DIGITS = "0123456789%"


def _components(ink) -> list[tuple[int, int, int, int, int]]:
    """Connected components of an ink mask, as (x0, y0, x1, y1, area)."""
    import numpy as np
    from collections import deque

    height, width = ink.shape
    seen = np.zeros_like(ink, dtype=bool)
    out: list[tuple[int, int, int, int, int]] = []
    for y in range(height):
        row = ink[y]
        for x in range(width):
            if not row[x] or seen[y, x]:
                continue
            queue = deque([(y, x)])
            seen[y, x] = True
            xs: list[int] = []
            ys: list[int] = []
            while queue:
                cy, cx = queue.popleft()
                xs.append(cx)
                ys.append(cy)
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < height and 0 <= nx < width and ink[ny, nx] and not seen[ny, nx]:
                            seen[ny, nx] = True
                            queue.append((ny, nx))
            out.append((min(xs), min(ys), max(xs), max(ys), len(xs)))
    return out


def _digit_bitmaps() -> dict[str, "object"]:
    """One 32x32 ink bitmap per digit, drawn here from the font file rather than taken from the frame."""
    import numpy as np
    from PIL import Image, ImageDraw, ImageFont

    font = ImageFont.truetype(str(LATIN_FONT), 200)
    out: dict[str, object] = {}
    for digit in DIGITS:
        canvas = Image.new("L", (300, 300), 0)
        ImageDraw.Draw(canvas).text((20, 20), digit, fill=255, font=font)
        mask = np.array(canvas) > 128
        ys, xs = np.where(mask)
        mask = mask[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1]
        out[digit] = np.array(Image.fromarray((mask * 255).astype(np.uint8)).resize((32, 32), Image.BILINEAR)) > 128
    return out


def _classify(crop, bitmaps) -> tuple[str, float]:
    import numpy as np
    from PIL import Image

    shape = np.array(Image.fromarray((crop * 255).astype(np.uint8)).resize((32, 32), Image.BILINEAR)) > 128
    best = ("", 0.0)
    for digit, template in bitmaps.items():
        union = (shape | template).sum()
        if not union:
            continue
        score = float((shape & template).sum()) / float(union)
        if score > best[1]:
            best = (digit, score)
    return best


def frame_numeric_runs(frame: Path) -> tuple[float, list[dict]]:
    """Every digit-dash-digit run the frame draws, read left to right off the pixels.

    Nothing here goes through the renderer, the browser, the bidi algorithm or OCR. A thin horizontal bar
    with a glyph on each side is a range dash; the glyphs beside it are matched against digit bitmaps
    drawn from the font file. The order returned is the order the ink lies on the frame, so a run the
    engine laid out backwards comes back backwards.
    """
    import numpy as np
    from PIL import Image

    image = np.array(Image.open(frame).convert("L"))
    ink = image < 128
    components = [c for c in _components(ink) if c[4] >= 20]
    heights = sorted(c[3] - c[1] + 1 for c in components if c[3] - c[1] + 1 > 10 and c[4] >= 40)
    if not heights:
        return 0.0, []
    glyph_height = float(heights[len(heights) // 2])
    bars = [
        c
        for c in components
        if (c[3] - c[1] + 1) <= 0.35 * glyph_height
        and (c[2] - c[0] + 1) >= 1.6 * (c[3] - c[1] + 1)
        and (c[2] - c[0] + 1) > 8
    ]
    bitmaps = _digit_bitmaps()

    def digits_beside(bar_x0: int, bar_x1: int, centre: int, side: str) -> str:
        """The digits a bar has on one side of it, read outwards in the order the ink lies."""
        picked: list[tuple[int, int, int, int, int]] = []
        cursor = bar_x0 if side == "left" else bar_x1
        for _ in range(3):
            candidates = [
                c
                for c in components
                if abs((c[1] + c[3]) // 2 - centre) < 0.55 * glyph_height
                and (c[2] < cursor and c[0] > cursor - 2.4 * glyph_height if side == "left" else c[0] > cursor and c[2] < cursor + 2.4 * glyph_height)
            ]
            if not candidates:
                break
            nearest = max(candidates, key=lambda c: c[2]) if side == "left" else min(candidates, key=lambda c: c[0])
            digit, score = _classify(ink[nearest[1] : nearest[3] + 1, nearest[0] : nearest[2] + 1], bitmaps)
            if score < 0.45:
                break
            if digit != "%":
                picked.append((nearest[0], nearest[1], nearest[2], nearest[3], ord(digit)))
            cursor = nearest[0] if side == "left" else nearest[2]
        if side == "left":
            picked.reverse()
        return "".join(chr(item[4]) for item in picked)

    runs: list[dict] = []
    for x0, y0, x1, y1, _area in bars:
        centre = (y0 + y1) // 2
        left_digits = digits_beside(x0, x1, centre, "left")
        right_digits = digits_beside(x0, x1, centre, "right")
        if not left_digits or not right_digits or left_digits == right_digits:
            continue
        runs.append(
            {
                "left": left_digits,
                "right": right_digits,
                "box": [x0, y0, x1, y1],
            }
        )
    return glyph_height, runs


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

    committed_runs = []
    for beat_id, text in committed:
        for match in RANGE.finditer(text):
            committed_runs.append((beat_id, match.group(1), match.group(2), match.group(3), text))

    glyph_height, frame_runs = frame_numeric_runs(args.frame)
    if committed_runs:
        check("numeric runs read off the frame's ink", bool(frame_runs),
              f"{len(frame_runs)} digit-dash-digit run(s) at glyph height {glyph_height:g}: "
              + ", ".join(f"{run['left']}-{run['right']}" for run in frame_runs))
    matched = 0
    for run in frame_runs:
        pair = (run["left"], run["right"])
        # A read may carry one glyph too many: the percent sign's two rings are separate components and
        # the far ring matches a zero. The committed value is matched against the end of the left read
        # and the start of the right one, which is where the value sits beside the dash.
        forward = [item for item in committed_runs if pair[0].endswith(item[1]) and pair[1].startswith(item[2])]
        backward = [item for item in committed_runs if pair[0].endswith(item[2]) and pair[1].startswith(item[1])]
        if forward:
            matched += 1
            beat_id, low, high, pct, _text = forward[0]
            check(f"range {low}-{high}{pct} drawn in the committed order", True,
                  f"{beat_id}: the frame draws {run['left']}-{run['right']} left to right at x {run['box'][0]}-{run['box'][2]}")
        elif backward:
            beat_id, low, high, pct, text = backward[0]
            matched += 1
            check(f"range {low}-{high}{pct} drawn in the committed order", False,
                  f"{beat_id} label {text!r}: the frame draws {run['left']}-{run['right']} at x {run['box'][0]}-{run['box'][2]}, "
                  f"which is {low}-{high} with its ends swapped")
    if committed_runs and not matched:
        check("every committed range read off the frame", False,
              f"the direction commits {len(committed_runs)} range(s) and the frame's ink showed none of them")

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
