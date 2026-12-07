"""Build or migrate the Lemo-Opuscar style inventory.

Round-39 section 7 draws a line this script used to blur: an automated inventory is
not an investigation. What files can establish (membership, hashes, capability
keywords, engine type) is recorded here. Every maturity dimension that needs a
person or a rendered output is written as unset, so a reader cannot mistake a
machine pass for research.

The script also verifies the upstream identity against the pinned commit instead of
writing that commit into the manifest unchecked. Without a checkout it refuses to
claim verification and says why.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
from pathlib import Path

PINNED_COMMIT = "439b98af08b04400f8fd8a8dd19cd773c0c96532"
PINNED_REPOSITORY = "https://github.com/lemomo-ai/lemo-opuscar"
PINNED_VERSION = "2.0.0"
EXPECTED_STYLES = 99
EXPECTED_CATEGORIES = 15
SCHEMA_VERSION = "2.0.0"

MATURITY_DEFINITIONS = {
    "inventory_captured": "style metadata and file inventory recorded from the checkout",
    "source_files_inspected": "engine source files opened and read; 0 means metadata only",
    "dependency_closure_reviewed": "every dependency the style's engine needs is enumerated and licensed",
    "visual_grammar_understood": "the style's STYLE.md turned into an executable description of its look",
    "technical_reuse_strategy_decided": "a decision recorded on reuse, adaptation or rebuild",
    "file_level_rights_cleared": "file-level licenses and CREDITS reconciled for runtime use",
    "shared_capability_implemented": "the shared mechanism the style needs exists in ClipForge",
    "production_route_implemented": "a typed production route reaches the style",
    "portrait_output_rendered": "a native 1080x1920 render of this style exists",
    "creative_fidelity_evaluated": "a person compared the render against the upstream style",
    "production_admitted": "approved for ordinary production use",
}

CAPABILITY_TERMS = (
    ("canvas", "canvas_drawing"),
    ("webgl", "gpu_or_shader"),
    ("glsl", "gpu_or_shader"),
    ("three", "three_spatial"),
    ("font", "font_asset"),
    ("data", "source_data"),
    ("footage", "source_media"),
    ("audio", "audio_asset"),
    ("tts", "voice_asset"),
    ("image", "image_asset"),
    ("svg", "svg_vector"),
    ("particle", "procedural_particles"),
    ("map", "geospatial_data"),
)

LICENSE_SCOPE = {
    "code": "MIT unless file-level REUSE/CREDITS overrides it",
    "documentation": "CC-BY-NC-4.0 under upstream LICENSE",
    "posters_and_stills": "CC-BY-4.0 unless third-party material is listed in CREDITS",
    "runtime_asset_reuse": "pending per-file CREDITS and source review",
}


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def tree_digest(root: Path) -> str:
    digest = hashlib.sha256()
    for path in sorted(item for item in root.rglob("*") if item.is_file() and ".git" not in item.parts):
        relative = path.relative_to(root).as_posix()
        digest.update(relative.encode())
        digest.update(b"\0")
        digest.update(path.read_bytes())
        digest.update(b"\0")
    return digest.hexdigest()


def classify(files: list[str]) -> str:
    names = " ".join(files).lower()
    if any(term in names for term in ("three", "webgl", "glsl", "shader")):
        return "webgl_or_three"
    scripted = [name for name in files if name.endswith((".py", ".mjs", ".js", ".ts", ".tsx"))]
    if not scripted:
        return "asset_or_reference"
    has_python = any(name.endswith(".py") for name in scripted)
    has_web = any(name.endswith((".js", ".mjs", ".ts", ".tsx")) for name in scripted)
    return "mixed_preparation_and_renderer" if has_python and has_web else "canvas_or_dom_renderer"


def required_capabilities(text: str, files: list[str]) -> list[str]:
    haystack = (text + " " + " ".join(files)).lower()
    found = {capability for term, capability in CAPABILITY_TERMS if term in haystack}
    return sorted(found)


def verify_identity(root: Path | None) -> dict[str, object]:
    """Report what the checkout actually is, rather than asserting the pinned commit."""
    if root is None:
        return {
            "verified": False,
            "method": "no checkout supplied",
            "observed_commit": None,
            "reason": "this environment has no upstream checkout, so the pinned commit is a claim",
        }
    try:
        observed = subprocess.run(
            ["git", "-C", str(root), "rev-parse", "HEAD"],
            check=True,
            capture_output=True,
            text=True,
        ).stdout.strip()
    except (OSError, subprocess.CalledProcessError) as error:
        return {
            "verified": False,
            "method": "git rev-parse HEAD failed",
            "observed_commit": None,
            "reason": str(error),
        }
    matches = observed == PINNED_COMMIT
    return {
        "verified": matches,
        "method": f"git -C {root} rev-parse HEAD",
        "observed_commit": observed,
        "reason": None if matches else "checkout is not the pinned commit",
    }


def unset_maturity(source_files_inspected: int = 0) -> dict[str, object]:
    """Only the mechanical dimension is true: the inventory itself exists."""
    maturity: dict[str, object] = {name: False for name in MATURITY_DEFINITIONS}
    maturity["inventory_captured"] = True
    maturity["source_files_inspected"] = source_files_inspected
    return maturity


def validate(styles: list[dict[str, object]]) -> None:
    if len(styles) != EXPECTED_STYLES:
        raise SystemExit(f"expected {EXPECTED_STYLES} styles, found {len(styles)}")
    categories = {str(style["category"]) for style in styles}
    if len(categories) != EXPECTED_CATEGORIES:
        raise SystemExit(f"expected {EXPECTED_CATEGORIES} categories, found {len(categories)}")
    identifiers = [str(style["upstream_id"]) for style in styles]
    if len(set(identifiers)) != len(identifiers):
        raise SystemExit("duplicate upstream_id in the inventory")
    numbers = [str(style["number"]) for style in styles]
    if len(set(numbers)) != len(numbers):
        raise SystemExit("duplicate style number in the inventory")


def build_style(root: Path, directory: Path) -> dict[str, object]:
    style_json = directory / "style.json"
    style_md = directory / "STYLE.md"
    demo_md = directory / "DEMO.md"
    metadata = json.loads(style_json.read_text()) if style_json.is_file() else {}
    files = sorted(item.relative_to(root).as_posix() for item in directory.rglob("*") if item.is_file())
    selected = [name for name in files if name.endswith(("style.json", "STYLE.md", "DEMO.md", "CREDITS"))]
    text = "\n".join((root / name).read_text(errors="ignore") for name in selected[:3])
    return {
        "upstream_id": directory.name,
        "display_name": metadata.get("en", directory.name),
        "category": metadata.get("category_en", "Unknown"),
        "number": metadata.get("num"),
        "upstream_revision": PINNED_COMMIT,
        "investigation": {
            "basis": "automated_inventory_only",
            "note": "membership, hashes and keyword capabilities are mechanical; no style has been studied",
        },
        "maturity": unset_maturity(),
        "source_inventory": {
            "style_json": str(style_json.relative_to(root)) if style_json.is_file() else None,
            "style_md": str(style_md.relative_to(root)) if style_md.is_file() else None,
            "demo_md": str(demo_md.relative_to(root)) if demo_md.is_file() else None,
            "file_count": len(files),
            "selected_hashes": {name: sha(root / name) for name in selected},
        },
        "license_scope": dict(LICENSE_SCOPE),
        "rights_review": "reference_scope_reviewed_runtime_assets_pending",
        "engine_type": classify(files),
        "required_capabilities": required_capabilities(text, files),
        "existing_clipforge_overlap": [],
        "missing_capabilities": required_capabilities(text, files),
        "visual_grammar": "recorded_in_STYLE.md_not_analyzed",
        "semantic_applicability": metadata.get("uses", []),
        "production_binding": "not_admitted",
        "portrait_render": "not_started",
        "language_status": "language_neutral_unverified",
        "technical_verification": "not_started",
        "creative_review": "not_started",
        "production_admission": "reference_only",
        "blockers": ["style-specific production adaptation and output proof pending"],
    }


def build(root: Path) -> dict[str, object]:
    styles_root = root / "styles"
    directories = sorted(item for item in styles_root.iterdir() if item.is_dir() and item.name != "_template")
    styles = [build_style(root, directory) for directory in directories]
    validate(styles)
    return {
        "schema_version": SCHEMA_VERSION,
        "upstream": {
            "repository": PINNED_REPOSITORY,
            "commit": PINNED_COMMIT,
            "version": PINNED_VERSION,
            "styles_root": "styles",
            "style_count": len(styles),
            "tree_sha256": tree_digest(styles_root),
            "license_files": ["LICENSE", "REUSE.toml", "LICENSES/"],
            "identity": verify_identity(root),
        },
        "maturity_definitions": MATURITY_DEFINITIONS,
        "styles": styles,
    }


def migrate(path: Path) -> dict[str, object]:
    """Upgrade an existing inventory without a checkout, keeping every recorded fact."""
    previous = json.loads(path.read_text())
    styles: list[dict[str, object]] = []
    for style in previous["styles"]:
        upgraded = dict(style)
        claimed = upgraded.pop("reference_studied", None)
        upgraded["investigation"] = {
            "basis": "automated_inventory_only",
            "note": "membership, hashes and keyword capabilities are mechanical; no style has been studied",
            "legacy_reference_studied": claimed,
        }
        upgraded["maturity"] = unset_maturity()
        upgraded["visual_grammar"] = "recorded_in_STYLE.md_not_analyzed"
        styles.append(upgraded)
    validate(styles)
    upstream = dict(previous["upstream"])
    upstream["identity"] = verify_identity(None)
    return {
        "schema_version": SCHEMA_VERSION,
        "upstream": upstream,
        "maturity_definitions": MATURITY_DEFINITIONS,
        "styles": styles,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", nargs="?", type=Path, help="upstream checkout root containing styles/")
    parser.add_argument("--output", type=Path, required=True, help="where to write the inventory")
    parser.add_argument(
        "--migrate",
        type=Path,
        help="upgrade an existing inventory file instead of reading a checkout",
    )
    arguments = parser.parse_args()
    if arguments.migrate is not None:
        payload = migrate(arguments.migrate)
    elif arguments.root is not None:
        payload = build(arguments.root)
    else:
        raise SystemExit("give a checkout root or --migrate <existing inventory>")
    arguments.output.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
    identity = payload["upstream"]["identity"]
    print(
        "styles",
        len(payload["styles"]),
        "tree_sha256",
        payload["upstream"].get("tree_sha256"),
        "identity_verified",
        identity["verified"],
    )


if __name__ == "__main__":
    main()
