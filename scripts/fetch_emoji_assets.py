"""Fetch and verify the pinned Noto Emoji SVG set.

Round-39 section 3.1 asks for a bounded, deterministic, rights-reviewed emoji
capability rather than platform font fallback. This script is the build-time half:
it downloads a fixed list of monochrome SVGs from a pinned upstream commit, records
a hash per file, and writes the manifest the runtime reads. It never runs at render
time, so a render makes no network request.

    python scripts/fetch_emoji_assets.py            # fetch and write manifest
    python scripts/fetch_emoji_assets.py --verify    # check files against manifest
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import urllib.request
from pathlib import Path

REPOSITORY = "https://github.com/googlefonts/noto-emoji"
COMMIT = "99701e07d3d1fe1bdbcdb14964547f0fd592966f"
SVG_ROOT = "2D/svg"
LICENSE_PATH = "2D/svg/LICENSE"
RAW = f"https://raw.githubusercontent.com/googlefonts/noto-emoji/{COMMIT}"

# Bounded by design: decorative caption emoji plus three sequences that exercise
# resolution (a skin-tone modifier, a regional-indicator flag, and a ZWJ join).
SEQUENCES = (
    "2728",
    "1f525",
    "26a1",
    "2705",
    "2b50",
    "1f4a1",
    "1f4cc",
    "1f3af",
    "2764",
    "1f44d_1f3fb",
    "2764_200d_1f525",
    "1f3c3_1f3fb_200d_2640",
    # The rest of the typography allowlist, so the schema and the asset set cannot drift:
    "1f4d6",
    "1f9e0",
    "1f50e",
    "1f54c",
    "1f602",
    "1f62e",
    "1f622",
    "1f929",
    "1f44f",
    "1f604",
)

ASSET_DIR = Path("assets/emoji/noto")
MANIFEST_PATH = Path("configs/emoji/noto-emoji.lock.json")
VIEW_BOX = re.compile(r'viewBox="([^"]+)"')


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def fetch(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=60) as response:
        return response.read()


def codepoints(sequence: str) -> list[str]:
    return [f"U+{part.upper()}" for part in sequence.split("_")]


def build_manifest() -> dict[str, object]:
    ASSET_DIR.mkdir(parents=True, exist_ok=True)
    license_bytes = fetch(f"{RAW}/{LICENSE_PATH}")
    (ASSET_DIR / "LICENSE").write_bytes(license_bytes)
    assets = []
    for sequence in SEQUENCES:
        source_path = f"{SVG_ROOT}/emoji_u{sequence}.svg"
        data = fetch(f"{RAW}/{source_path}")
        if b"<svg" not in data:
            raise SystemExit(f"not an SVG: {source_path}")
        match = VIEW_BOX.search(data.decode("utf-8", errors="ignore"))
        if match is None:
            raise SystemExit(f"no viewBox in {source_path}")
        name = f"{sequence}.svg"
        (ASSET_DIR / name).write_bytes(data)
        assets.append(
            {
                "sequence": sequence,
                "codepoints": codepoints(sequence),
                "file": name,
                "sha256": sha256_bytes(data),
                "bytes": len(data),
                "view_box": match.group(1),
                "source_path": source_path,
                "license": "Apache-2.0",
            }
        )
    return {
        "schema_version": "1.0.0",
        "upstream": {
            "repository": REPOSITORY,
            "commit": COMMIT,
            "svg_root": SVG_ROOT,
            "license_path": LICENSE_PATH,
            "license": "Apache-2.0",
            "license_sha256": sha256_bytes(license_bytes),
            "attribution": "Noto Emoji, Copyright 2013 Google Inc., Apache License 2.0",
        },
        "policy": {
            "unsupported_optional": "omit_with_recorded_reason",
            "unsupported_required": "actionable_validation_error",
            "resolution": "longest_match_on_codepoint_sequence",
            "rendering": "inline_svg_at_1em_baseline_aligned",
            "network_at_render_time": "none",
        },
        "assets": assets,
    }


def verify_manifest(manifest: dict[str, object]) -> int:
    failures = 0
    for asset in manifest["assets"]:
        path = ASSET_DIR / asset["file"]
        if not path.is_file():
            print(f"missing {path}")
            failures += 1
            continue
        digest = sha256_bytes(path.read_bytes())
        if digest != asset["sha256"]:
            print(f"hash mismatch {path}: {digest} != {asset['sha256']}")
            failures += 1
    license_path = ASSET_DIR / "LICENSE"
    expected_license = manifest["upstream"]["license_sha256"]
    observed_license = sha256_bytes(license_path.read_bytes()) if license_path.is_file() else None
    if observed_license != expected_license:
        print("license file missing or changed")
        failures += 1
    print(f"verified {len(manifest['assets'])} assets, {failures} failures")
    return failures


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--verify", action="store_true", help="check the committed assets against the manifest")
    arguments = parser.parse_args()
    if arguments.verify:
        manifest = json.loads(MANIFEST_PATH.read_text())
        return 1 if verify_manifest(manifest) else 0
    manifest = build_manifest()
    MANIFEST_PATH.parent.mkdir(parents=True, exist_ok=True)
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"wrote {len(manifest['assets'])} assets to {ASSET_DIR} and {MANIFEST_PATH}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
