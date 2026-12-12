"""Generate two frame-coded videos for the sticky-grid card playback proof.

Each frame carries a six-bit white/black block that encodes its own frame index, so a
rendered frame can be decoded back to the exact source frame it is showing. Video A is red
with the code block on the left, video B is blue with the block on the right.
"""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw

FRAMES = 60
WIDTH, HEIGHT = 320, 200
BLOCK = 40


def code_bits(index: int) -> list[int]:
    return [(index >> shift) & 1 for shift in range(5, -1, -1)]


def draw_frame(index: int, background: tuple[int, int, int], right: bool) -> Image.Image:
    image = Image.new("RGB", (WIDTH, HEIGHT), background)
    draw = ImageDraw.Draw(image)
    bits = code_bits(index)
    origin = WIDTH - BLOCK * 6 if right else 0
    for position, bit in enumerate(bits):
        left = origin + position * BLOCK
        draw.rectangle(
            [left, 0, left + BLOCK - 1, BLOCK - 1],
            fill=(255, 255, 255) if bit else (0, 0, 0),
        )
    # A moving bar makes a mis-decoded frame obvious even by eye.
    bar_x = int((WIDTH - 24) * index / max(1, FRAMES - 1))
    draw.rectangle([bar_x, HEIGHT - 30, bar_x + 24, HEIGHT - 1], fill=(255, 255, 255))
    return image


def build(directory: Path, name: str, background: tuple[int, int, int], right: bool) -> Path:
    frames = directory / f"{name}-frames"
    if frames.exists():
        shutil.rmtree(frames)
    frames.mkdir(parents=True)
    for index in range(FRAMES):
        draw_frame(index, background, right).save(frames / f"{index:04d}.png")
    output = directory / f"{name}.mp4"
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-loglevel",
            "error",
            "-framerate",
            "30",
            "-i",
            str(frames / "%04d.png"),
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-crf",
            "12",
            str(output),
        ],
        check=True,
    )
    return output


def main() -> int:
    directory = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/card-media")
    directory.mkdir(parents=True, exist_ok=True)
    for name, background, right in (("card-a", (170, 20, 20), False), ("card-b", (20, 40, 170), True)):
        print(build(directory, name, background, right))
    return 0


if __name__ == "__main__":
    sys.exit(main())
