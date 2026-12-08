"""Authorize one visual-language film through the shared render receipt.

The advanced hero path issues an authorization for a boxed illustration beside
captions. A visual language owns the frame, so it needs the same receipt with a
different treatment kind rather than a second authorization concept.
"""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime
from pathlib import Path

from clipforge import __version__
from clipforge.editorial.knowledge import KnowledgeLibrary, canonical_digest
from clipforge.editorial.motion_catalog import MotionCatalog
from clipforge.errors import MediaError
from clipforge.hero.render_checkpoint import renderer_dependency_files
from clipforge.media.hashing import sha256_file
from clipforge.schemas.advanced import advanced_fingerprint
from clipforge.schemas.direction import DirectionDocument
from clipforge.schemas.provenance import ArtifactProvenance
from clipforge.schemas.render_checkpoint import AdvancedRenderAuthorization, RenderAuthorizationItem
from clipforge.schemas.visual_language import VisualLanguageFilmInput
from clipforge.transcription.io import publish_json


def _scene_beat_count(content_set: dict) -> int:
    nodes = content_set.get("nodes") or []
    statements = list(content_set.get("statements_ar") or []) + list(content_set.get("statements_en") or [])
    return len(nodes) + len(statements)


def required_film_frames(content_set: dict, beat_frames: int) -> int:
    """Frames the composition needs: one beat per node and statement, plus the tail."""
    return max(150, beat_frames * max(1, _scene_beat_count(content_set)) + 30)


def authorize_visual_language_film(
    *,
    root: Path,
    run_dir: Path,
    film_input: VisualLanguageFilmInput,
    direction_path: Path,
    content_set_path: Path,
    output: Path,
    dependency_sha256: str,
    actor: str,
    job_id: str | None = None,
    parent_artifact_id: str | None = None,
) -> AdvancedRenderAuthorization:
    """Issue the film's authorization after checking every binding it names."""
    root = root.resolve()
    run_dir = run_dir.resolve()
    if not run_dir.is_dir():
        raise MediaError("visual language run directory is missing")
    try:
        direction = DirectionDocument.model_validate_json(direction_path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise MediaError(f"visual language direction could not be read: {exc}") from exc
    direction_digest = canonical_digest(direction)
    if direction.direction_id != film_input.direction_id or direction_digest != film_input.direction_sha256:
        raise MediaError("visual language direction digest does not match the film input")
    catalog = MotionCatalog.load()
    if catalog.fingerprint() != film_input.catalog_fingerprint:
        raise MediaError("visual language film is bound to a stale motion catalog")
    recipe = catalog.find(film_input.recipe_id)
    if (
        recipe.recipe_sha256 != film_input.recipe_sha256
        or recipe.component_id != film_input.component_id
        or recipe.recipe_version != film_input.recipe_version
    ):
        raise MediaError("visual language recipe binding is stale")
    language_parameter = next(
        (parameter for parameter in recipe.parameters if parameter.name == "visual_language"), None
    )
    if language_parameter is None or language_parameter.default_value != film_input.language:
        raise MediaError("visual language recipe does not render the declared language")
    release = KnowledgeLibrary.load().active_release()
    if (
        release.release_id != film_input.knowledge_release_id
        or release.manifest_sha256 != film_input.knowledge_release_manifest_sha256
    ):
        raise MediaError("visual language film is bound to a stale knowledge release")
    if film_input.recipe_id not in release.motion_recipe_ids:
        raise MediaError("the knowledge release does not admit this visual language recipe")
    if direction.source_sha256 != film_input.source_sha256:
        raise MediaError("visual language film source does not match its direction")
    if sha256_file(content_set_path) != film_input.content_set_sha256:
        raise MediaError("visual language content set bytes changed")
    content_set = json.loads(content_set_path.read_text(encoding="utf-8"))
    if content_set.get("scene_id") != film_input.content_set_id:
        raise MediaError("visual language content set id does not match the film input")
    needed = required_film_frames(content_set, film_input.beat_frames)
    if film_input.frame_count < needed:
        raise MediaError(
            "visual language film is too short for its composition: "
            f"{film_input.frame_count} frames available, {needed} needed for "
            f"{_scene_beat_count(content_set)} beats at {film_input.beat_frames} frames per beat plus the 30-frame tail"
        )
    dependencies = renderer_dependency_files()
    if advanced_fingerprint(dependencies) != dependency_sha256 or dependency_sha256 != film_input.renderer_dependency_sha256:
        raise MediaError("render authorization renderer dependencies changed since planning")
    output = output.resolve()
    if run_dir not in output.parents and output.parent != run_dir:
        raise MediaError("visual language output must live inside its run directory")
    input_digest = advanced_fingerprint(film_input.model_dump(mode="json"))
    batch = {
        "items": [
            {
                "input": film_input.model_dump(mode="json"),
                "input_sha256": input_digest,
                "outputPath": str(output),
            }
        ]
    }
    batch_path = run_dir / "batch-input.json"
    temporary = root / f".{batch_path.name}.{uuid.uuid4().hex}.partial"
    temporary.write_text(json.dumps(batch, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    temporary.replace(batch_path)
    staged = {
        "content-set.json": sha256_file(content_set_path),
        "direction.json": sha256_file(direction_path),
    }
    now = datetime.now(UTC)
    document = AdvancedRenderAuthorization(
        authorization_id=str(uuid.uuid4()),
        advanced_set_id=film_input.film_id,
        source_asset_id=film_input.source_asset_id,
        source_sha256=film_input.source_sha256,
        batch_sha256=sha256_file(batch_path),
        renderer_dependency_sha256=dependency_sha256,
        renderer_dependency_files=dependencies,
        treatment_kind="full_frame_visual_language",
        frame_coverage="full_frame",
        items=[
            RenderAuthorizationItem(
                candidate_id=film_input.film_id,
                input_sha256=input_digest,
                output_relative_path=output.relative_to(run_dir).as_posix(),
                staged_sha256=staged,
            )
        ],
        created_at=now,
        provenance=ArtifactProvenance(
            created_at=now,
            created_by=actor,
            tool="clipforge-visual-language-authorization",
            tool_version=__version__,
            source_asset_ids=[film_input.source_asset_id],
            parent_artifact_ids=[parent_artifact_id] if parent_artifact_id else [],
            job_id=job_id,
            inputs_sha256=input_digest,
        ),
    )
    destination = run_dir / "authorization.json"
    publish_json(destination, document, root, root / f".{destination.name}.{uuid.uuid4().hex}.partial")
    return document
