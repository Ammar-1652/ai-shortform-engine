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


def _scene_beat_count(scene: dict) -> int:
    return len(scene.get("nodes") or []) + len(scene.get("statements") or [])


def required_film_frames(scene: dict, beat_frames: int) -> int:
    """Frames the composition needs: one beat per node and statement, plus the tail."""
    return max(150, beat_frames * max(1, _scene_beat_count(scene)) + 30)


def load_scene_artifact(path: Path) -> dict:
    """Read the generated scene artifact and verify it against its own digest."""
    import hashlib

    artifact = json.loads(path.read_text(encoding="utf-8"))
    scene = artifact.get("scene")
    if not isinstance(scene, dict):
        raise MediaError("visual language scene artifact has no scene")
    digest = hashlib.sha256(
        json.dumps(scene, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()
    if digest != artifact.get("scene_sha256"):
        raise MediaError("visual language scene artifact digest does not match its scene")
    return artifact


def require_complete_caption_evidence(report: dict, *, expected_frames: int | None = None) -> None:
    """A caption report is evidence only when it covers the film frame by frame.

    The measurement used to sample two frames (the middle and the last). A caption that left its
    region on every frame in between produced an empty violations array, and an empty array read as
    clean. Coverage is now part of the evidence: the report says how many frames it measured, and a
    report that does not cover all of them is refused rather than trusted.
    """
    total = report.get("frames_total")
    measured = report.get("frames_measured")
    if not isinstance(total, int) or not isinstance(measured, int):
        raise MediaError("caption evidence does not record which frames it measured")
    if report.get("complete") is not True or measured != total:
        raise MediaError(f"caption evidence covers {measured} of {total} frames")
    if expected_frames is not None and total != expected_frames:
        raise MediaError(f"caption evidence covers {total} frames but the film has {expected_frames}")
    captions = report.get("captions_measured")
    if not isinstance(captions, int) or captions < 1:
        raise MediaError("caption evidence measured no captions")


def authorize_visual_language_film(
    *,
    root: Path,
    run_dir: Path,
    film_input: VisualLanguageFilmInput,
    direction_path: Path,
    scene_path: Path,
    output: Path,
    dependency_sha256: str,
    actor: str,
    job_id: str | None = None,
    parent_artifact_id: str | None = None,
    caption_report: dict | None = None,
) -> AdvancedRenderAuthorization:
    """Issue the film's authorization after checking every binding it names.

    The caption report is the browser's measurement of where the film's captions were drawn
    against the regions their layouts declare. A film whose caption leaves its region is not
    authorized: the receipt is the place that decision belongs, because a frame count and a hash
    both pass while a caption is cut.
    """
    root = root.resolve()
    if caption_report is None:
        raise MediaError("visual language film has no caption fit report")
    else:
        if caption_report.get("language") != film_input.language:
            raise MediaError("caption fit report is for a different language")
        require_complete_caption_evidence(caption_report)
        violations = caption_report.get("violations") or []
        if violations:
            first = violations[0]
            raise MediaError(
                f"caption leaves its declared region: {first.get('id')} overflow {first.get('overflow')}"
            )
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
    artifact = load_scene_artifact(scene_path)
    if artifact.get("scene_sha256") != film_input.scene_sha256 or artifact.get("scene_id") != film_input.scene_id:
        raise MediaError("visual language scene does not match the film input")
    needed = required_film_frames(artifact["scene"], film_input.beat_frames)
    if film_input.frame_count < needed:
        raise MediaError(
            "visual language film is too short for its composition: "
            f"{film_input.frame_count} frames available, {needed} needed for "
            f"{_scene_beat_count(artifact['scene'])} beats at {film_input.beat_frames} frames per beat plus the 30-frame tail"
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
        "scene.json": sha256_file(scene_path),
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
