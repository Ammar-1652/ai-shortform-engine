"""Decode the frame-coded card videos out of a rendered sticky-grid frame.

Each card of the two-card fixture plays a source video whose own frames carry a six-bit
code, so the playback window, the source in-point and the loop wrap are measured from
pixels rather than inferred from the component.

The card's painted box is detected from its background colour, because the painted video
does not fill the declared card slot: a 320x200 source in a contain fit paints about
190x120 inside the slot. Sampling the slot geometry directly reads noise.
"""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from collections.abc import Callable
from pathlib import Path

from PIL import Image

SOURCE_WIDTH, SOURCE_HEIGHT = 320, 200
BLOCK = 40
REGION = (150, 880, 680, 1180)
CARDS = {
    # card id -> (background test, x origin of its six-bit code block in the source frame)
    "card-0": (lambda r, g, b: r > 110 and g < 80 and b < 80, 0),
    "card-1": (lambda r, g, b: b > 110 and r < 80 and g < 80, 80),
}


def painted_box(
    pixels: object, test: Callable[[int, int, int], bool]
) -> tuple[int, int, int, int] | None:
    xs: list[int] = []
    ys: list[int] = []
    left, top, right, bottom = REGION
    for y in range(top, bottom):
        for x in range(left, right):
            if test(*pixels[x, y]):  # type: ignore[index]
                xs.append(x)
                ys.append(y)
    if not xs:
        return None
    box = (min(xs), min(ys), max(xs) - min(xs) + 1, max(ys) - min(ys) + 1)
    # A card mid-entrance paints a sliver of a few pixels; that is not playback yet.
    return None if box[2] < 20 or box[3] < 20 else box


def decode(image: Image.Image, box: tuple[int, int, int, int], origin: int) -> int:
    left, top, width, height = box
    value = 0
    for index in range(6):
        centre_x = int(left + (origin + index * BLOCK + BLOCK / 2) / SOURCE_WIDTH * width)
        centre_y = int(top + (BLOCK / 2) / SOURCE_HEIGHT * height)
        patch = image.crop((centre_x - 2, centre_y - 2, centre_x + 3, centre_y + 3)).convert("L")
        mean = sum(patch.getdata()) / 25
        value = (value << 1) | (1 if mean > 128 else 0)
    return value


def main() -> int:
    video = Path(sys.argv[1])
    out = Path(sys.argv[2])
    rows = []
    with tempfile.TemporaryDirectory() as directory:
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-i", str(video), "-vsync", "0", f"{directory}/%03d.png"],
            check=True,
        )
        for path in sorted(Path(directory).glob("*.png")):
            image = Image.open(path).convert("RGB")
            pixels = image.load()
            row: dict[str, object] = {"frame": int(path.stem) - 1}
            for card, (test, origin) in CARDS.items():
                box = painted_box(pixels, test)
                row[card] = None if box is None else {"box": box, "code": decode(image, box, origin)}
            rows.append(row)
    out.write_text(json.dumps(rows, indent=2))
    for row in rows:
        print(row["frame"], {card: (row[card]["code"] if row[card] else None) for card in CARDS})
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
