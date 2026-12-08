import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from clipforge.editorial.knowledge import KnowledgeLibrary, canonical_digest
from clipforge.editorial.motion_catalog import MotionCatalog
from clipforge.errors import MediaError
from clipforge.hero.render_checkpoint import renderer_dependency_files
from clipforge.hero.visual_language_render import authorize_visual_language_film, required_film_frames
from clipforge.media.hashing import sha256_file
from clipforge.schemas.advanced import advanced_fingerprint
from clipforge.schemas.visual_language import VisualLanguageFilmInput
from tests.test_direction import _document

SCENE_ARTIFACT = Path("apps/renderer/src/languages/demo-scene.generated.json")


def _direction():
    document = _document()
    return document.model_copy(
        update={
            "direction_id": "direction-film-1",
            "source_sha256": "a" * 64,
            "motion_catalog_sha256": MotionCatalog.load().fingerprint(),
        }
    )


def _film(tmp_path: Path, frames: int) -> tuple[VisualLanguageFilmInput, Path, Path]:
    run_dir = tmp_path / "work" / "run"
    run_dir.mkdir(parents=True)
    direction = _direction()
    direction_path = run_dir / "direction.json"
    direction_path.write_text(direction.model_dump_json(), encoding="utf-8")
    catalog = MotionCatalog.load()
    recipe = catalog.find("motion-visual-language-swiss-v1")
    release = KnowledgeLibrary.load().active_release()
    artifact = json.loads(SCENE_ARTIFACT.read_text(encoding="utf-8"))
    film = VisualLanguageFilmInput(
        film_id="film-swiss-1",
        language="swiss-motion",
        recipe_id=recipe.recipe_id,
        recipe_version=recipe.recipe_version,
        recipe_sha256=recipe.recipe_sha256,
        component_id=recipe.component_id,
        direction_id=direction.direction_id,
        direction_sha256=canonical_digest(direction),
        catalog_fingerprint=catalog.fingerprint(),
        knowledge_release_id=release.release_id,
        knowledge_release_manifest_sha256=release.manifest_sha256,
        scene_id=artifact["scene_id"],
        scene_sha256=artifact["scene_sha256"],
        source_asset_id="source-1",
        source_sha256="a" * 64,
        beat_frames=24,
        frame_count=frames,
        output_relative_path="film.mp4",
        renderer_dependency_sha256=advanced_fingerprint(renderer_dependency_files()),
    )
    return film, direction_path, run_dir



def _clean_report(language: str, frames: int) -> dict:
    """A caption report that covers every frame, which is what the receipt path now requires."""
    return {
        "language": language,
        "frame_stride": 1,
        "frames_total": frames,
        "frames_measured": frames,
        "captions_measured": frames * 3,
        "complete": True,
        "violations": [],
        "clean": True,
    }

def test_visual_language_film_receipt_binds_every_hash_and_covers_the_frame(tmp_path: Path) -> None:
    frames = required_film_frames(json.loads(SCENE_ARTIFACT.read_text(encoding="utf-8"))["scene"], 24)
    film, direction_path, run_dir = _film(tmp_path, frames)
    receipt = authorize_visual_language_film(
        root=tmp_path / "work",
        run_dir=run_dir,
        film_input=film,
        direction_path=direction_path,
        scene_path=SCENE_ARTIFACT,
        output=run_dir / "film.mp4",
        dependency_sha256=film.renderer_dependency_sha256,
        actor="test",
        caption_report=_clean_report(film.language, 182),
    )
    assert receipt.treatment_kind == "full_frame_visual_language"
    assert receipt.frame_coverage == "full_frame"
    assert receipt.batch_sha256 == sha256_file(run_dir / "batch-input.json")
    assert receipt.items[0].staged_sha256["direction.json"] == sha256_file(direction_path)
    assert (run_dir / "authorization.json").is_file()


def test_visual_language_film_is_refused_when_the_clip_cannot_carry_the_composition(tmp_path: Path) -> None:
    film, direction_path, run_dir = _film(tmp_path, 120)
    with pytest.raises(MediaError, match="too short for its composition"):
        authorize_visual_language_film(
            root=tmp_path / "work",
            run_dir=run_dir,
            film_input=film,
            direction_path=direction_path,
            scene_path=SCENE_ARTIFACT,
            output=run_dir / "film.mp4",
            dependency_sha256=film.renderer_dependency_sha256,
            actor="test",
            caption_report=_clean_report(film.language, 182),
        )


def test_the_shared_receipt_defaults_to_a_boxed_graphic(tmp_path: Path) -> None:
    from datetime import UTC, datetime

    from clipforge.schemas.provenance import ArtifactProvenance
    from clipforge.schemas.render_checkpoint import AdvancedRenderAuthorization, RenderAuthorizationItem

    receipt = AdvancedRenderAuthorization(
        authorization_id="auth-1",
        advanced_set_id="set-1",
        source_asset_id="source-1",
        source_sha256="b" * 64,
        batch_sha256="c" * 64,
        renderer_dependency_sha256="d" * 64,
        renderer_dependency_files={"bundle.js": "e" * 64},
        items=[
            RenderAuthorizationItem(
                candidate_id="candidate-1",
                input_sha256="f" * 64,
                output_relative_path="out.mp4",
                staged_sha256={"input.json": "0" * 64},
            )
        ],
        created_at=datetime.now(UTC),
        provenance=ArtifactProvenance(
            created_at=datetime.now(UTC),
            created_by="test",
            tool="clipforge-advanced-authorization",
            tool_version="0.0.0",
            source_asset_ids=["source-1"],
        ),
    )
    assert receipt.treatment_kind == "boxed_graphic"
    assert receipt.frame_coverage == "graphic_region"
    with pytest.raises(ValidationError, match="frame coverage must match"):
        AdvancedRenderAuthorization.model_validate(
            {**receipt.model_dump(mode="json"), "treatment_kind": "full_frame_visual_language"}
        )


def test_scene_generator_emits_matching_artifacts() -> None:
    from clipforge.paths import find_repo_root
    from scripts.generate_visual_language_scene import DATA, OUTPUT, check

    root = find_repo_root()
    assert check(root) == []
    artifact = json.loads((root / DATA).read_text(encoding="utf-8"))
    module = (root / OUTPUT).read_text(encoding="utf-8")
    assert artifact["scene_sha256"] in module
    assert len(artifact["scene"]["nodes"]) + len(artifact["scene"]["statements"]) == 8


def test_visual_language_film_is_refused_when_a_caption_leaves_its_region(tmp_path: Path) -> None:
    frames = required_film_frames(json.loads(SCENE_ARTIFACT.read_text(encoding="utf-8"))["scene"], 24)
    film, direction_path, run_dir = _film(tmp_path, frames)
    with pytest.raises(MediaError, match="caption leaves its declared region"):
        authorize_visual_language_film(
            root=tmp_path / "work",
            run_dir=run_dir,
            film_input=film,
            direction_path=direction_path,
            scene_path=SCENE_ARTIFACT,
            output=run_dir / "film.mp4",
            dependency_sha256=film.renderer_dependency_sha256,
            actor="test",
            caption_report={**_clean_report(film.language, 182),
                            "violations": [{"id": "statement", "frame": 181, "overflow": {"bottom": 17}}]},
        )


def test_visual_language_film_is_refused_without_a_caption_report(tmp_path: Path) -> None:
    frames = required_film_frames(json.loads(SCENE_ARTIFACT.read_text(encoding="utf-8"))["scene"], 24)
    film, direction_path, run_dir = _film(tmp_path, frames)
    with pytest.raises(MediaError, match="no caption fit report"):
        authorize_visual_language_film(
            root=tmp_path / "work",
            run_dir=run_dir,
            film_input=film,
            direction_path=direction_path,
            scene_path=SCENE_ARTIFACT,
            output=run_dir / "film.mp4",
            dependency_sha256=film.renderer_dependency_sha256,
            actor="test",
        )


def test_caption_evidence_has_to_cover_every_frame(tmp_path: Path) -> None:
    """Two sampled frames with an empty violations array used to read as clean evidence."""
    from clipforge.hero.visual_language_render import require_complete_caption_evidence

    sampled = {
        "language": "swiss-motion",
        "frames_total": 182,
        "frames_measured": 2,
        "captions_measured": 6,
        "complete": False,
        "violations": [],
    }
    with pytest.raises(MediaError, match="covers 2 of 182 frames"):
        require_complete_caption_evidence(sampled)


def test_caption_evidence_with_no_captions_is_not_evidence() -> None:
    from clipforge.hero.visual_language_render import require_complete_caption_evidence

    empty = {
        "language": "swiss-motion",
        "frames_total": 182,
        "frames_measured": 182,
        "captions_measured": 0,
        "complete": True,
        "violations": [],
    }
    with pytest.raises(MediaError, match="measured no captions"):
        require_complete_caption_evidence(empty)
