"""Build the unified capability overlap map (Round 39, section 6).

The amendment asks, for every Lemo-Opuscar style, which shared technical mechanism it needs and
whether that mechanism already exists in ClipForge, MotionForge, the Lemo-Opuscar source, the Opus
Motion Library, or an established library, recording fourteen fields per candidate.

Only some of those fourteen fields can be established by a machine: the source and its revision, the
path, the license, the dependency closure of a named file, and the parameter surface a schema
declares. Semantic compatibility, timing semantics, portrait and language behaviour, determinism,
resource cost, adaptation cost and the selection reason are judgements about how a mechanism behaves
in a candidate, and this script writes them as unset with the reason. That is the same line the style
inventory draws: a generated map is not a review, and a reader must be able to see which cells are
empty on purpose.

The mechanism axis is the capability vocabulary the pinned Lemo inventory already records, so the map
and the inventory cannot drift apart. Candidates are matched by explicit keyword rules over file
names and identifiers, which is a search, not a claim that the match is reusable.
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LEMO_LOCK = ROOT / "docs/third_party/lemo-opuscar.lock.json"
MOTIONFORGE_LOCK = ROOT / "docs/third_party/motionforge.lock.json"
OPUS_REVIEW = ROOT / "docs/third_party/opus-motion-library-review.md"
OUTPUT = ROOT / "docs/third_party/capability-overlap.json"

OPUS_PINNED_COMMIT = "7bde15aa904671fb0a1a06c2d88e7012dbab2069"
CLIPFORGE_RENDERER = ROOT / "apps/renderer/src/hero"
CLIPFORGE_HERO = ROOT / "src/clipforge/hero"
RENDERER_PACKAGE = ROOT / "apps/renderer/package.json"

# The mechanism axis: the capability buckets the pinned Lemo inventory records, with the keyword rule
# used to search each source. A bucket with no rule would be a mechanism nobody can look for.
MECHANISMS: dict[str, tuple[str, ...]] = {
    # "type" is left out on purpose: in code it names type declarations far more often than typography, and
    # with plural tolerance it matched `types.ts`.
    "font_asset": ("font", "glyph", "text", "typography"),
    "three_spatial": ("3d", "three", "camera", "spatial", "depth", "perspective", "isometric"),
    "image_asset": ("image", "img", "photo", "picture", "asset"),
    "audio_asset": ("audio", "sound", "sfx", "music", "mix", "gain", "loudness"),
    "voice_asset": ("voice", "speech", "narration", "tts"),
    # "geo" alone would match "geometry" and "geometric", which are caption and layout modules here, so
    # the rule names the forms that actually describe geospatial work.
    "geospatial_data": ("map", "geospatial", "geography", "terrain", "satellite", "globe", "lidar", "elevation"),
    "canvas_drawing": ("canvas", "draw", "paint", "brush", "sketch", "whiteboard", "ink"),
    "source_data": ("data", "chart", "graph", "stats", "counter", "number"),
    "source_media": ("video", "footage", "clip", "media", "film", "broll"),
    "gpu_or_shader": ("shader", "glsl", "webgl", "gpu", "blur", "halftone", "filter"),
    "procedural_particles": ("particle", "spark", "dust", "smoke", "fire", "star", "snow", "ember"),
    "svg_vector": ("svg", "vector", "path", "shape", "stroke", "line"),
}

UNSET_REASON = "not established by a machine: needs a per-candidate read of the source and a rendered check"

# Mechanisms whose judgement fields a person has recorded, and where. The map stays generated; the review lives in
# prose so the two cannot overwrite each other.
REVIEWS = {
    "three_spatial": "docs/third_party/capability-overlap-shortlist.md#three_spatial",
    "geospatial_data": "docs/third_party/capability-overlap-shortlist.md#geospatial_data",
    "canvas_drawing": "docs/third_party/capability-overlap-shortlist.md#canvas_drawing",
    "voice_asset": "docs/third_party/capability-overlap-shortlist.md#voice_asset",
    "source_media": "docs/third_party/capability-overlap-shortlist.md#source_media",
    "gpu_or_shader": "docs/third_party/capability-overlap-shortlist.md#gpu_or_shader",
    "procedural_particles": "docs/third_party/capability-overlap-shortlist.md#procedural_particles",
    "svg_vector": "docs/third_party/capability-overlap-shortlist.md#svg_vector",
    "font_asset": "docs/third_party/capability-overlap-shortlist.md#font_asset",
    "image_asset": "docs/third_party/capability-overlap-shortlist.md#image_asset",
    "audio_asset": "docs/third_party/capability-overlap-shortlist.md#audio_asset",
    "source_data": "docs/third_party/capability-overlap-shortlist.md#source_data",
}


def unset() -> dict[str, object]:
    return {"value": None, "reason": UNSET_REASON}


def matched_keywords(text: str, keywords: tuple[str, ...]) -> list[str]:
    lowered = text.lower()
    return [keyword for keyword in keywords if keyword in lowered]


def name_tokens(name: str) -> list[str]:
    """Split a module name into words, so a keyword cannot match inside a longer word.

    Without this, "type" matches `types.ts` and "graph" matches `MotionGraphic.tsx`, which would put a
    type-declaration file and the motion-graphic type module forward as font and data-viz candidates.
    """
    stem = re.sub(r"\.[A-Za-z]+$", "", name)
    spaced = re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", stem)
    return [token for token in re.split(r"[^A-Za-z0-9]+", spaced.lower()) if token]


def name_matches(name: str, keywords: tuple[str, ...]) -> list[str]:
    tokens = set(name_tokens(name))
    return [keyword for keyword in keywords if keyword in tokens or f"{keyword}s" in tokens]


def matches(text: str, keywords: tuple[str, ...]) -> bool:
    return bool(matched_keywords(text, keywords))


def clipforge_candidates(keywords: tuple[str, ...]) -> tuple[list[dict[str, object]], list[dict[str, object]]]:
    """ClipForge modules named for the mechanism; body-only mentions are reported separately.

    A file that merely contains the word is not a candidate: the name is the module's own claim about
    what it provides, and the body-only list keeps those mentions visible without promoting them.
    """
    found: list[dict[str, object]] = []
    weak_mentions: list[dict[str, object]] = []
    for base in (CLIPFORGE_RENDERER, CLIPFORGE_HERO):
        if not base.is_dir():
            continue
        for path in sorted(base.iterdir()):
            if not path.is_file() or path.suffix not in {".ts", ".tsx", ".py"}:
                continue
            if path.name.endswith((".test.ts", ".test.tsx")):
                continue
            body = path.read_text(encoding="utf-8", errors="ignore")
            name_hits = name_matches(path.name, keywords)
            body_hits = matched_keywords(body[:8000], keywords)
            if body_hits and not name_hits:
                weak_mentions.append({"source_path": str(path.relative_to(ROOT)), "keywords": body_hits})
                continue
            if name_hits:
                found.append(
                    {
                        "source": "ClipForge",
                        "match_evidence": {"file_name": name_hits, "strength": "file name"},
                        "revision": subprocess.run(
                            ["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True
                        ).stdout.strip(),
                        "source_path": str(path.relative_to(ROOT)),
                        "license": "proprietary (this repository)",
                        "dependency_closure": unset(),
                        "actual_parameterization": unset(),
                        "semantic_input_compatibility": unset(),
                        "timing_semantics": unset(),
                        "portrait_behavior": unset(),
                        "language_behavior": unset(),
                        "determinism": unset(),
                        "resource_requirements": unset(),
                        "existing_clipforge_overlap": str(path.relative_to(ROOT)),
                        "adaptation_cost": unset(),
                        "reason": "keyword match on file name or identifiers only; the module has not been read for this mechanism",
                    }
                )
    return found[:6], weak_mentions[:12]


def lemo_candidates(mechanism: str, styles: list[dict[str, object]]) -> list[dict[str, object]]:
    holders = [style for style in styles if mechanism in (style.get("required_capabilities") or [])]
    if not holders:
        return []
    return [
        {
            "source": "Lemo-Opuscar",
            "match_evidence": {"inventory_field": "required_capabilities"},
            "revision": "439b98af08b04400f8fd8a8dd19cd773c0c96532",
            "source_path": f"styles/<style>/ (engine files; {len(holders)} styles declare this capability)",
            "license": "file-specific: code MIT, Markdown and image-generation prompts CC BY-NC 4.0, stills CC BY 4.0 (REUSE.toml at the pinned revision)",
            "dependency_closure": unset(),
            "actual_parameterization": unset(),
            "semantic_input_compatibility": unset(),
            "timing_semantics": unset(),
            "portrait_behavior": unset(),
            "language_behavior": unset(),
            "determinism": unset(),
            "resource_requirements": unset(),
            "existing_clipforge_overlap": unset(),
            "adaptation_cost": unset(),
            "reason": f"declared by {len(holders)} style(s): " + ", ".join(str(style.get("number")) for style in holders[:8]),
        }
    ]


def opus_candidates(mechanism: str, keywords: tuple[str, ...], catalog: list[dict[str, object]] | None) -> list[dict[str, object]]:
    if not catalog:
        return []
    hits = []
    for entry in catalog:
        haystack = " ".join(str(entry.get(key, "")) for key in ("id", "title", "category", "tags", "mood"))
        if matched_keywords(haystack, keywords):
            hits.append(entry)
    if not hits:
        return []
    return [
        {
            "source": "Opus Motion Library",
            "match_evidence": {
                "catalog_fields": ["id", "title", "category", "tags", "mood"],
                "examples": [str(entry.get("id")) for entry in hits[:5]],
            },
            "revision": OPUS_PINNED_COMMIT,
            "source_path": f"src/motions/<category>/ (motions matching the mechanism; {len(hits)} of {len(catalog)} catalog entries)",
            "license": "library root MIT; per-file header may cite third-party code, and anything adapted from Lemo docs or prompts is CC BY-NC 4.0 (see opus-motion-library-review.md)",
            "dependency_closure": unset(),
            "actual_parameterization": unset(),
            "semantic_input_compatibility": unset(),
            "timing_semantics": unset(),
            "portrait_behavior": unset(),
            "language_behavior": unset(),
            "determinism": unset(),
            "resource_requirements": unset(),
            "existing_clipforge_overlap": unset(),
            "adaptation_cost": unset(),
            "reason": "examples: " + ", ".join(str(entry.get("id")) for entry in hits[:5]),
        }
    ]


def motionforge_candidates(keywords: tuple[str, ...], lock: dict[str, object]) -> list[dict[str, object]]:
    paths = [path for path in lock.get("selected_paths") or [] if matches(path, keywords)]
    if not paths:
        return []
    return [
        {
            "source": "MotionForge",
            "match_evidence": {"selected_path": paths[:5]},
            "revision": lock.get("commit"),
            "source_path": ", ".join(paths[:5]),
            "license": lock.get("license"),
            "dependency_closure": unset(),
            "actual_parameterization": unset(),
            "semantic_input_compatibility": unset(),
            "timing_semantics": unset(),
            "portrait_behavior": unset(),
            "language_behavior": unset(),
            "determinism": unset(),
            "resource_requirements": unset(),
            "existing_clipforge_overlap": unset(),
            "adaptation_cost": unset(),
            "reason": "keyword match on the selected path list in motionforge.lock.json",
        }
    ]


def library_candidates(keywords: tuple[str, ...]) -> list[dict[str, object]]:
    if not RENDERER_PACKAGE.is_file():
        return []
    package = json.loads(RENDERER_PACKAGE.read_text(encoding="utf-8"))
    names = sorted((package.get("dependencies") or {}) | (package.get("devDependencies") or {}))
    hits = [name for name in names if matches(name, keywords)]
    if not hits:
        return []
    return [
        {
            "source": "established library (declared dependency of apps/renderer)",
            "match_evidence": {"dependency_name": hits},
            "revision": "pinned in apps/renderer/pnpm-lock.yaml",
            "source_path": ", ".join(hits),
            "license": unset(),
            "dependency_closure": unset(),
            "actual_parameterization": unset(),
            "semantic_input_compatibility": unset(),
            "timing_semantics": unset(),
            "portrait_behavior": unset(),
            "language_behavior": unset(),
            "determinism": unset(),
            "resource_requirements": unset(),
            "existing_clipforge_overlap": unset(),
            "adaptation_cost": unset(),
            "reason": "declared dependency whose name matches the mechanism",
        }
    ]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--opus-catalog", type=Path, default=None, help="catalog.json from the pinned Opus Motion Library checkout")
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()

    lemo_lock = json.loads(LEMO_LOCK.read_text(encoding="utf-8"))
    styles = lemo_lock.get("styles") or []
    motionforge_lock = json.loads(MOTIONFORGE_LOCK.read_text(encoding="utf-8"))
    catalog = None
    if args.opus_catalog and args.opus_catalog.is_file():
        catalog = json.loads(args.opus_catalog.read_text(encoding="utf-8"))

    declared = sorted({cap for style in styles for cap in (style.get("required_capabilities") or [])})
    unmapped = [cap for cap in declared if cap not in MECHANISMS]

    mechanisms = []
    for mechanism, keywords in MECHANISMS.items():
        users = [style for style in styles if mechanism in (style.get("required_capabilities") or [])]
        clipforge_found, weak_mentions = clipforge_candidates(keywords)
        candidates = [
            *clipforge_found,
            *lemo_candidates(mechanism, styles),
            *opus_candidates(mechanism, keywords, catalog),
            *motionforge_candidates(keywords, motionforge_lock),
            *library_candidates(keywords),
        ]
        mechanisms.append(
            {
                "mechanism": mechanism,
                "declared_by_styles": len(users),
                "style_numbers": [style.get("number") for style in users],
                "candidates": candidates,
                "candidate_count": len(candidates),
                "body_only_mentions": weak_mentions,
                "reviewed": mechanism in REVIEWS,
                "review_ref": REVIEWS.get(mechanism),
                "review_note": (
                    "a first read of named candidates is recorded at review_ref; nothing has been rendered and no "
                    "candidate has been measured for determinism"
                    if mechanism in REVIEWS
                    else "candidates are keyword matches; none has been read or rendered for this mechanism"
                ),
            }
        )

    payload = {
        "schema_version": "1.0.0",
        "generated_by": "scripts/build_capability_overlap.py",
        "sources": {
            "clipforge_revision": subprocess.run(
                ["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True
            ).stdout.strip(),
            "lemo_opuscar": {
                "revision": lemo_lock.get("upstream", {}).get("commit") or "439b98af08b04400f8fd8a8dd19cd773c0c96532",
                "styles": len(styles),
                "inventory": "docs/third_party/lemo-opuscar.lock.json",
            },
            "motionforge": {
                "revision": motionforge_lock.get("commit"),
                "license": motionforge_lock.get("license"),
                "lock": "docs/third_party/motionforge.lock.json",
            },
            "opus_motion_library": {
                "revision": OPUS_PINNED_COMMIT,
                "catalog_loaded": catalog is not None,
                "review": str(OPUS_REVIEW.relative_to(ROOT)),
            },
        },
        "mechanisms": mechanisms,
        "unmapped_capabilities": unmapped,
        "fields_never_filled_by_this_script": [
            "dependency_closure",
            "actual_parameterization",
            "semantic_input_compatibility",
            "timing_semantics",
            "portrait_behavior",
            "language_behavior",
            "determinism",
            "resource_requirements",
            "adaptation_cost",
        ],
        "note": "A generated map is not a review. Every unset field carries its reason; a mechanism is reviewed only when a person has read the candidate and recorded the judgement fields.",
    }
    args.output.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {args.output.relative_to(ROOT)}: {len(mechanisms)} mechanisms")
    for mechanism in mechanisms:
        print(f"  {mechanism['mechanism']:22s} styles={mechanism['declared_by_styles']:3d} candidates={mechanism['candidate_count']:2d}")
    if unmapped:
        print(f"  capabilities declared by the inventory but absent from the axis: {', '.join(unmapped)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
