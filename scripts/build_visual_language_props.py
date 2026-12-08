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
        "beatFrames": args.beat_frames,
        "showGrid": True,
        "scene": artifact["scene"],
    }
    args.out.write_text(json.dumps(props, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    beats = len(artifact["scene"]["nodes"]) + len(artifact["scene"]["statements"])
    print(f"wrote {args.out}: language {args.language}, {beats} beats, {args.beat_frames} frames per beat, "
          f"{max(150, args.beat_frames * beats + 30)} frames")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
