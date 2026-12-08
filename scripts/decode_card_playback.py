"""Decode the frame-coded card videos out of a rendered sticky-grid frame.

Each card of the two-card fixture plays a source video whose own frames carry a six-bit
code. This reads the code out of the rendered frame, so the playback window, the source
in-point and the loop behaviour are measured from pixels rather than inferred from code.
"""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

CARDS = {
    # card id -> (left, top, width, height) of the card box in the 1080x1920 render
    "card-0": (180, 900, 201, 260),
    "card-1": (399, 900, 201, 260),
}
SOURCE_WIDTH, SOURCE_HEIGHT = 320, 200
BLOCK = 40


def bit_centres(box: tuple[int, int, int, int]) -> list[tuple[int, int]]:
    left, top, width, height = box
    scale = min(width / SOURCE_WIDTH, height / SOURCE_HEIGHT)
    drawn_height = SOURCE_HEIGHT * scale
    offset_y = top + (height - drawn_height) / 2
    centres = []
    for index in range(6):
        centres.append(
            (
                int(left + (index * BLOCK + BLOCK / 2) * scale),
                int(offset_y + (BLOCK / 2) * scale),
            )
        )
    return centres


def decode(image: Image.Image, box: tuple[int, int, int, int]) -> int | None:
    value = 0
    for x, y in bit_centres(box):
        patch = image.crop((x - 3, y - 3, x + 4, y + 4)).convert("L")
        mean = sum(patch.getdata()) / 49
        value = (value << 1) | (1 if mean > 128 else 0)
    return value


def mean_rgb(image: Image.Image, box: tuple[int, int, int, int]) -> tuple[int, int, int]:
    left, top, width, height = box
    crop = image.crop((left, top + height // 3, left + width, top + height)).convert("RGB")
    pixels = list(crop.getdata())
    return tuple(round(sum(pixel[channel] for pixel in pixels) / len(pixels)) for channel in range(3))


def main() -> int:
    video = Path(sys.argv[1])
    out = Path(sys.argv[2])
    with tempfile.TemporaryDirectory() as directory:
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-i", str(video), "-vsync", "0", f"{directory}/%03d.png"],
            check=True,
        )
        frames = sorted(Path(directory).glob("*.png"))
        rows = []
        for frame in frames:
            image = Image.open(frame).convert("RGB")
            row = {"frame": int(frame.stem) - 1}
            for card, box in CARDS.items():
                row[card] = {"code": decode(image, box), "rgb": mean_rgb(image, box)}
            rows.append(row)
    out.write_text(json.dumps(rows, indent=2))
    for row in rows:
        print(
            row["frame"],
            {card: (row[card]["code"], row[card]["rgb"]) for card in CARDS},
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
