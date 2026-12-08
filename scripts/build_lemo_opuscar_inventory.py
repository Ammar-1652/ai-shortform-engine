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
PINNED_TREE_SHA256 = "fbb9390fb03dd8e4de049cd762efcd5112191b6f03fbde0ca424ea58c45f8586"
PINNED_ARCHIVE_SHA256 = "7ba429d3008b484534d50399e152ce58b8196980eccae075676af77fc68eca8f"
PINNED_ARCHIVE_URL = (
    "https://codeload.github.com/lemomo-ai/lemo-opuscar/tar.gz/439b98af08b04400f8fd8a8dd19cd773c0c96532"
)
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

# Styles this repository has implemented, with what the rendered output actually proves. Applied by
# both build and migrate so a regeneration cannot silently drop it. Everything not listed here keeps
# the mechanical defaults above: the inventory records membership, not implementation.
#
# The evidence pointers are deliberate. Hashes and frame counts for the films live in the section 10
# receipt tables (`docs/operations/creative-motion-v3-round39-section10-consolidated.md`), which are
# rebuilt from the receipts and the files on disk; copying them here would give the inventory a second
# copy that goes stale. What is recorded here is the shape of the proof, not a duplicate of it.
IMPLEMENTED: dict[str, dict[str, object]] = {
    upstream_id: {
        "maturity": {
            "inventory_captured": True,
            "source_files_inspected": 0,
            "dependency_closure_reviewed": False,
            "visual_grammar_understood": True,
            "technical_reuse_strategy_decided": True,
            "file_level_rights_cleared": False,
            "shared_capability_implemented": False,
            "production_route_implemented": True,
            "portrait_output_rendered": True,
            "creative_fidelity_evaluated": False,
            "production_admitted": False,
        },
        "portrait_render": "rendered_1080x1920_182_frames_30fps_two_content_sets",
        "language_status": "arabic_rtl_rendered_no_native_review",
        "production_binding": "bound_in_synthetic_fixture_stack",
        "production_admission": "admitted_in_synthetic_fixture_stack",
        "blockers": [
            "synthetic fixture source and aligner only; no production transcript",
            "no native-speaker review of the Arabic",
            "capabilities this style declares remain absent (see missing_capabilities)",
        ],
        "implementation_evidence": {
            "component": component,
            "ledger": "docs/operations/creative-motion-v3-round38-ledger.md sections 9 and 10",
            "receipts": "docs/operations/creative-motion-v3-round39-section10-consolidated.md",
            "caption_fit": "measured clean on both content sets; tests/test_visual_language_caption_fit.py",
            "determinism": "re-rendering an unchanged layout reproduced the identical MP4 sha256",
            "content_sets": [
                "configs/editorial/visual-language-demo-gps-v1.json",
                "configs/editorial/visual-language-spacing-v1.json",
            ],
        },
    }
    for upstream_id, component in {
        "swiss-motion": "apps/renderer/src/languages/SwissMotion.tsx",
        "whiteboard": "apps/renderer/src/languages/Whiteboard.tsx",
        "iso-infographic": "apps/renderer/src/languages/Isometric.tsx",
        "dark-keynote": "apps/renderer/src/languages/Keynote.tsx",
        "blueprint": "apps/renderer/src/languages/Blueprint.tsx",
        "pictogram-motion": "apps/renderer/src/languages/Pictogram.tsx",
    }.items()
}


def apply_implementation(style: dict[str, object]) -> dict[str, object]:
    """Overlay what a rendered implementation proves onto a mechanical inventory record."""
    proven = IMPLEMENTED.get(str(style["upstream_id"]))
    if proven is None:
        return style
    merged = dict(style)
    merged.update({key: value for key, value in proven.items() if key != "maturity"})
    maturity = dict(proven["maturity"])
    maturity["source_files_inspected"] = 0
    merged["maturity"] = maturity
    return merged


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


def verify_identity(root: Path | None, styles_digest: str | None) -> dict[str, object]:
    """Report what the checkout actually is, rather than asserting the pinned commit.

    Content identity is the styles tree digest, which is what the manifest pins. A git
    checkout can also name its commit; an extracted archive cannot, and says so.
    """
    if root is None or styles_digest is None:
        return {
            "verified": False,
            "method": "no checkout supplied",
            "observed_commit": None,
            "observed_tree_sha256": None,
            "expected_tree_sha256": PINNED_TREE_SHA256,
            "reason": "no upstream checkout, so the pinned commit and tree are unverified claims",
        }
    observed_commit: str | None = None
    try:
        observed_commit = subprocess.run(
            ["git", "-C", str(root), "rev-parse", "HEAD"],
            check=True,
            capture_output=True,
            text=True,
        ).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        observed_commit = None
    matches = styles_digest == PINNED_TREE_SHA256
    commit_agrees = observed_commit is None or observed_commit == PINNED_COMMIT
    return {
        "verified": matches and commit_agrees,
        "method": "styles tree sha256 compared with the pinned digest"
        + ("" if observed_commit is None else " and git rev-parse HEAD compared with the pinned commit"),
        "observed_commit": observed_commit,
        "observed_tree_sha256": styles_digest,
        "expected_tree_sha256": PINNED_TREE_SHA256,
        "reason": None
        if matches and commit_agrees
        else "content does not match the pinned tree or the checkout is not the pinned commit",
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
    styles = [apply_implementation(style) for style in styles]
    validate(styles)
    digest = tree_digest(styles_root)
    return {
        "schema_version": SCHEMA_VERSION,
        "upstream": {
            "repository": PINNED_REPOSITORY,
            "commit": PINNED_COMMIT,
            "version": PINNED_VERSION,
            "styles_root": "styles",
            "style_count": len(styles),
            "tree_sha256": digest,
            "license_files": ["LICENSE", "REUSE.toml", "LICENSES/"],
            "identity": verify_identity(root, digest),
            "provenance": {
                "source": "pinned commit tarball from codeload",
                "url": PINNED_ARCHIVE_URL,
                "archive_sha256": PINNED_ARCHIVE_SHA256,
                "acquired_at": "2026-12-07",
            },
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
        styles.append(apply_implementation(upgraded))
    validate(styles)
    upstream = dict(previous["upstream"])
    upstream["identity"] = verify_identity(None, None)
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
