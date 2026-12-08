"""Build renderer props for one visual-language film from the generated scene artifact.

Props are read from apps/renderer/src/languages/demo-scene.generated.json, which the scene generator
writes in the same run as the TypeScript module. Nothing here parses TypeScript.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from clipforge.paths import find_repo_root

DATA = Path("apps/renderer/src/languages/demo-scene.generated.json")

# The rect each layout reserves for its caption, in frame pixels. This is the container the
# caption's drawn box is measured against: a layout that draws outside it is a plan-time failure,
# not a reviewer's judgement. Kept here rather than in the components so the declaration is data
# that a check can read without running the renderer's DOM.
FRAME_W, FRAME_H, SAFE = 1080, 1920, 72
SWISS_ROWS = {"margin": 72, "gutter": 20, "rows": 12}


def _swiss_row(index: int) -> dict:
    row_h = (FRAME_H - 2 * SWISS_ROWS["margin"] - (SWISS_ROWS["rows"] - 1) * SWISS_ROWS["gutter"]) / SWISS_ROWS["rows"]
    top = SWISS_ROWS["margin"] + (6 + index * 2) * (row_h + SWISS_ROWS["gutter"])
    return {"left": SWISS_ROWS["margin"], "top": round(top, 2),
            "width": FRAME_W - 2 * SWISS_ROWS["margin"], "height": round(2 * row_h + SWISS_ROWS["gutter"], 2)}


CAPTION_REGIONS = {
    "swiss-motion": [_swiss_row(i) for i in range(3)],
    "whiteboard": [{"left": 84, "top": 1544, "width": 912, "height": FRAME_H - SAFE - 1544}],
    "iso-infographic": [{"left": 84, "top": 1440, "width": 912, "height": FRAME_H - SAFE - 1440}],
    "dark-keynote": [{"left": 96, "top": 1440, "width": 888, "height": FRAME_H - SAFE - 1440}],
    "blueprint": [{"left": 124, "top": 1440, "width": 836, "height": FRAME_H - SAFE - 1440}],
    "pictogram-motion": [{"left": 96, "top": 1320, "width": 888, "height": FRAME_H - SAFE - 1320}],
}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("language")
    parser.add_argument("--beat-frames", type=int, default=19)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--scene-json", type=Path, default=DATA,
                        help="generated scene artifact to build from (default: the GPS demo scene)")
    args = parser.parse_args()
    root = find_repo_root()
    artifact = json.loads((root / args.scene_json).read_text(encoding="utf-8"))
    props = {
        "language": args.language,
        "captionRegions": [
            {"id": f"statement-{index}" if len(CAPTION_REGIONS.get(args.language, [])) > 1 else "statement", **region}
            for index, region in enumerate(CAPTION_REGIONS.get(args.language, []))
        ],
        "beatFrames": args.beat_frames,
        "showGrid": True,
        "scene": artifact["scene"],
        # The digest of the scene these props were built from, so a render can refuse stale props.
        "scene_sha256": artifact["scene_sha256"],
    }
    args.out.write_text(json.dumps(props, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    beats = len(artifact["scene"]["nodes"]) + len(artifact["scene"]["statements"])
    print(f"wrote {args.out}: language {args.language}, {beats} beats, {args.beat_frames} frames per beat, "
          f"{max(150, args.beat_frames * beats + 30)} frames")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
