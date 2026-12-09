"""Production path for a visual-language film: plan, authorize, render, verify.

Round 39 authorized a film after it had already been rendered, and its
``receipt_equals_film`` flag compared a frame count and a resolution. That proves the file is
playable, not that the authorization caused it. This module splits the path the way the brief asks:

    validated direction + scene + treatment -> plan
    plan -> authorization issued before any frame exists, carrying a render token
    renderer -> execution record quoting the token and the hash of the bytes it wrote
    execution + authorization + caption evidence -> output receipt

A substituted MP4 with the same dimensions and frame count fails, because the execution record
names the hash the renderer wrote and the token the authorization issued. An authorization issued
after the fact fails too, because its creation time must precede the execution's start.

The last step decodes the encoded file rather than repeating the renderer's record of it. A
renderer that wrote a correct execution record and an encoder that dropped frames still disagree
about the file, and only the decode says which one the artifact is.
"""

from __future__ import annotations

import hashlib
import json
import subprocess
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from fractions import Fraction
from pathlib import Path

from clipforge.editorial.knowledge import KnowledgeLibrary
from clipforge.editorial.motion_catalog import MotionCatalog
from clipforge.errors import MediaError
from clipforge.hero.render_checkpoint import renderer_dependency_files
from clipforge.paths import find_repo_root
from clipforge.hero.visual_language_render import (
    _scene_beat_count,
    load_scene_artifact,
    require_complete_caption_evidence,
    required_film_frames,
)
from clipforge.media.hashing import sha256_file
from clipforge.media.tools import resolve_ffprobe
from clipforge.schemas.advanced import advanced_fingerprint
from clipforge.schemas.direction import DirectionDocument
from clipforge.schemas.visual_language import (
    VisualLanguageFilmInput,
    VisualLanguageOutputReceipt,
    VisualLanguageRenderAuthorization,
    VisualLanguageRenderExecution,
    VisualLanguageRenderPlan,
)
from clipforge.transcription.io import publish_json


def _canonical_scene_digest(scene: dict) -> str:
    return hashlib.sha256(
        json.dumps(scene, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()


FONT_SUFFIXES = {".ttf", ".otf", ".woff", ".woff2"}


def staged_font_files() -> dict[str, str]:
    """Every font binary the renderer can load, hashed.

    ``renderer_dependency_files`` binds the code and the lockfile, and the type is what every film
    is actually drawn in. A font swapped under a film changes every glyph of every frame, and the
    authorization would still verify, so the fonts are bound here: the plan records their digest and
    the receipt refuses a film whose fonts changed after the plan was authorized.
    """
    repo = find_repo_root()
    fonts = repo / "apps" / "renderer" / "assets" / "fonts"
    files = [path for path in sorted(fonts.rglob("*")) if path.suffix.lower() in FONT_SUFFIXES]
    return {path.relative_to(repo).as_posix(): sha256_file(path) for path in files}


def _write(root: Path, destination: Path, document) -> None:
    publish_json(destination, document, root, root / f".{destination.name}.{uuid.uuid4().hex}.partial")


@dataclass(frozen=True)
class EncodedArtifact:
    """What the encoded file holds, read by decoding it rather than by asking the renderer."""

    frames: int
    width: int
    height: int
    fps: float
    codec: str
    duration_us: int | None


def probe_encoded_artifact(path: Path) -> EncodedArtifact:
    """Decode every frame of the encoded film and report what is actually in it.

    ``nb_read_frames`` comes from ``-count_frames``, which decodes the stream. A file whose header
    claims 182 frames and whose body holds 145 is reported as 145 here, which is the number the
    receipt needs: the renderer's execution record is a claim about a render, not a measurement of
    an encode.
    """
    result = subprocess.run(
        [
            resolve_ffprobe(),
            "-v",
            "error",
            "-count_frames",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=nb_read_frames,width,height,avg_frame_rate,codec_name:format=duration",
            "-of",
            "json",
            str(path),
        ],
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        raise MediaError(f"the encoded film could not be decoded: {result.stderr.strip()[-400:]}")
    try:
        payload = json.loads(result.stdout or "{}")
    except json.JSONDecodeError as exc:
        raise MediaError(f"the encoded film's probe returned malformed JSON: {exc}") from exc
    streams = payload.get("streams") or []
    if not streams:
        raise MediaError("the encoded film has no video stream")
    stream = streams[0]
    read = stream.get("nb_read_frames")
    if read in (None, "N/A"):
        raise MediaError("the encoded film did not report a decoded frame count")
    rate = stream.get("avg_frame_rate") or "0/0"
    try:
        fps = float(Fraction(rate))
    except (ValueError, ZeroDivisionError) as exc:
        raise MediaError(f"the encoded film reports an unreadable frame rate {rate!r}") from exc
    if fps <= 0:
        raise MediaError(f"the encoded film reports an unreadable frame rate {rate!r}")
    duration = (payload.get("format") or {}).get("duration")
    return EncodedArtifact(
        frames=int(read),
        width=int(stream.get("width") or 0),
        height=int(stream.get("height") or 0),
        fps=fps,
        codec=str(stream.get("codec_name") or "unknown"),
        duration_us=int(float(duration) * 1_000_000) if duration not in (None, "N/A") else None,
    )


def direction_interval_problem(
    direction: object, *, language: str, frames: int, fps: float
) -> str | None:
    """Say why a direction does not cover the film it would authorize, or None when it does.

    A visual-language direction is supposed to direct the film: its selected option must carry a
    graphic for this language, and that graphic must span the whole film. A direction that carries
    nothing for the language, or an interval that ends before the film does, binds a document that
    describes less than the artifact the authorization covers.
    """
    options = list(getattr(direction, "options", []) or [])
    selected = getattr(direction, "selected_option_id", None)
    option = next((item for item in options if getattr(item, "option_id", None) == selected), None)
    if option is None:
        return "the direction has no selected option to direct this film"
    graphics = [
        graphic
        for graphic in getattr(option, "motion_graphics", []) or []
        if getattr(graphic, "template", None) == "visual_language"
        and getattr(getattr(graphic, "parameters", None), "visual_language", None) == language
    ]
    if not graphics:
        return (
            f"the direction carries no visual_language graphic for {language}: "
            "it directs nothing this film renders"
        )
    film_us = int(round(frames / fps * 1_000_000))
    best = max(graphics, key=lambda graphic: getattr(graphic.interval, "output_end_us", None) or 0)
    end_us = getattr(best.interval, "output_end_us", None)
    start_us = getattr(best.interval, "output_start_us", None) or 0
    if end_us is None or start_us > 0 or end_us < film_us:
        return (
            f"the direction's {language} graphic covers {start_us}..{end_us} us of a film that runs "
            f"{film_us} us ({frames} frames at {fps:g} fps): the direction does not cover the film it "
            "authorizes"
        )
    return None


def plan_render(
    *,
    root: Path,
    run_dir: Path,
    film_input: VisualLanguageFilmInput,
    direction_path: Path,
    scene_path: Path,
    props_path: Path,
    actor: str,
    caption_evidence_required: bool = True,
) -> VisualLanguageRenderPlan:
    """Validate every binding the film names and hash the exact props the renderer will receive."""
    root = root.resolve()
    run_dir = run_dir.resolve()
    if not run_dir.is_dir():
        raise MediaError("visual language run directory is missing")

    direction = DirectionDocument.model_validate_json(Path(direction_path).read_text(encoding="utf-8"))
    from clipforge.editorial.knowledge import canonical_digest

    if direction.direction_id != film_input.direction_id or canonical_digest(direction) != film_input.direction_sha256:
        raise MediaError("visual language direction digest does not match the film input")

    problem = direction_interval_problem(
        direction, language=film_input.language, frames=film_input.frame_count, fps=film_input.fps
    )
    if problem is not None:
        raise MediaError(problem)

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

    artifact = load_scene_artifact(Path(scene_path))
    if artifact.get("scene_sha256") != film_input.scene_sha256 or artifact.get("scene_id") != film_input.scene_id:
        raise MediaError("visual language scene does not match the film input")

    props = json.loads(Path(props_path).read_text(encoding="utf-8"))
    if props.get("language") != film_input.language:
        raise MediaError("visual language props are for a different language")
    props_scene = props.get("scene")
    if not isinstance(props_scene, dict):
        raise MediaError("visual language props carry no scene")
    if _canonical_scene_digest(props_scene) != film_input.scene_sha256:
        raise MediaError("visual language props scene is not the authorized scene")

    needed = required_film_frames(artifact["scene"], film_input.beat_frames)
    if film_input.frame_count < needed:
        raise MediaError(
            "visual language film is too short for its composition: "
            f"{film_input.frame_count} frames available, {needed} needed for "
            f"{_scene_beat_count(artifact['scene'])} beats at {film_input.beat_frames} frames per beat plus the 30-frame tail"
        )

    dependencies = renderer_dependency_files()
    dependency_sha256 = advanced_fingerprint(dependencies)
    if dependency_sha256 != film_input.renderer_dependency_sha256:
        raise MediaError("renderer dependencies changed since the film input was written")

    fonts = staged_font_files()
    if not fonts:
        raise MediaError("no staged fonts found: a film cannot be authorized without the type it draws")

    plan = VisualLanguageRenderPlan(
        plan_id=f"plan-{film_input.film_id}",
        film_input=film_input,
        props_sha256=sha256_file(Path(props_path)),
        scene_path=str(Path(scene_path).resolve()),
        direction_path=str(Path(direction_path).resolve()),
        output_relative_path=film_input.output_relative_path,
        expected_frames=film_input.frame_count,
        expected_width=film_input.width,
        expected_height=film_input.height,
        expected_fps=film_input.fps,
        caption_evidence_required=caption_evidence_required,
        fonts_sha256=advanced_fingerprint(fonts),
        plan_digest="0" * 64,
    )
    digest = advanced_fingerprint(
        plan.model_dump(mode="json", exclude={"plan_digest", "film_input"})
        | {"film_input_sha256": advanced_fingerprint(film_input.model_dump(mode="json"))}
    )
    plan = plan.model_copy(update={"plan_digest": digest})
    _write(run_dir, run_dir / "render-plan.json", plan)
    return plan


def authorize_render(
    *, root: Path, run_dir: Path, plan: VisualLanguageRenderPlan, actor: str
) -> VisualLanguageRenderAuthorization:
    """Issue the authorization for a plan. Nothing has been rendered at this point."""
    root = root.resolve()
    run_dir = run_dir.resolve()
    stored = run_dir / "render-plan.json"
    if not stored.is_file():
        raise MediaError("no render plan on disk to authorize")
    on_disk = VisualLanguageRenderPlan.model_validate_json(stored.read_text(encoding="utf-8"))
    if on_disk.plan_digest != plan.plan_digest:
        raise MediaError("render plan changed after it was planned")
    authorization = VisualLanguageRenderAuthorization(
        authorization_id=str(uuid.uuid4()),
        plan_id=plan.plan_id,
        plan_digest=plan.plan_digest,
        render_token=uuid.uuid4().hex,
        props_sha256=plan.props_sha256,
        scene_sha256=plan.film_input.scene_sha256,
        direction_sha256=plan.film_input.direction_sha256,
        renderer_dependency_sha256=plan.film_input.renderer_dependency_sha256,
        fonts_sha256=plan.fonts_sha256,
        expected_frames=plan.expected_frames,
        output_relative_path=plan.output_relative_path,
        authorized_by=actor,
        created_at=datetime.now(UTC),
    )
    _write(run_dir, run_dir / "render-authorization.json", authorization)
    return authorization


def verify_output(
    *,
    root: Path,
    run_dir: Path,
    authorization: VisualLanguageRenderAuthorization,
    execution: VisualLanguageRenderExecution,
    output: Path,
    caption_report: dict | None,
    caption_report_path: Path | None,
    probe: Callable[[Path], EncodedArtifact] = probe_encoded_artifact,
) -> VisualLanguageOutputReceipt:
    """Bind the encoded artifact to the authorization that preceded it."""
    root = root.resolve()
    run_dir = run_dir.resolve()
    output = Path(output).resolve()
    if run_dir not in output.parents and output.parent != run_dir:
        raise MediaError("visual language output must live inside its run directory")
    if not output.is_file():
        raise MediaError("visual language output is missing")

    if execution.authorization_id != authorization.authorization_id:
        raise MediaError("render execution was not produced under this authorization")
    if execution.render_token != authorization.render_token:
        raise MediaError("render execution quotes a different render token")
    if execution.props_sha256 != authorization.props_sha256:
        raise MediaError("render execution rendered different props than the authorization names")
    if execution.started_at < authorization.created_at:
        raise MediaError("render started before the authorization existed: this is a retrospective receipt")
    if execution.finished_at < execution.started_at:
        raise MediaError("render execution finished before it started")
    if execution.frames != authorization.expected_frames:
        raise MediaError(
            f"render execution produced {execution.frames} frames, the authorization expected {authorization.expected_frames}"
        )

    actual = sha256_file(output)
    if actual != execution.output_sha256:
        raise MediaError(
            "the file on disk is not the file the renderer wrote: "
            f"execution recorded {execution.output_sha256[:12]}, disk holds {actual[:12]}"
        )

    plan_file = run_dir / "render-plan.json"
    if not plan_file.is_file():
        raise MediaError("no render plan on disk to verify against")
    plan = VisualLanguageRenderPlan.model_validate_json(plan_file.read_text(encoding="utf-8"))
    if plan.plan_digest != authorization.plan_digest:
        raise MediaError("the authorization was issued for a different plan")

    fonts = staged_font_files()
    if advanced_fingerprint(fonts) != authorization.fonts_sha256:
        raise MediaError(
            "the staged fonts changed after the plan was authorized: the film would be drawn in type "
            "the authorization never bound"
        )

    measured = probe(output)
    if measured.frames != authorization.expected_frames:
        raise MediaError(
            f"the encoded film decodes to {measured.frames} frames, the authorization expected "
            f"{authorization.expected_frames}"
        )
    if (measured.width, measured.height) != (plan.expected_width, plan.expected_height):
        raise MediaError(
            f"the encoded film decodes at {measured.width}x{measured.height}, the plan declared "
            f"{plan.expected_width}x{plan.expected_height}"
        )
    if abs(measured.fps - plan.expected_fps) > 0.01:
        raise MediaError(
            f"the encoded film decodes at {measured.fps:g} fps, the plan declared {plan.expected_fps}"
        )
    if (measured.frames, measured.width, measured.height) != (
        execution.frames,
        execution.width,
        execution.height,
    ):
        raise MediaError(
            "the renderer's execution record describes a different file: it claims "
            f"{execution.frames} frames at {execution.width}x{execution.height}, the encoded film "
            f"decodes to {measured.frames} at {measured.width}x{measured.height}"
        )

    if caption_report is None or caption_report_path is None:
        raise MediaError("visual language output has no caption evidence")
    if caption_report.get("language") != plan.film_input.language:
        raise MediaError("caption evidence is for a different language")
    require_complete_caption_evidence(caption_report, expected_frames=authorization.expected_frames)
    if (caption_report.get("violations") or []):
        raise MediaError("caption evidence reports a violation")
    if caption_report.get("scene_sha256") not in (None, authorization.scene_sha256):
        raise MediaError("caption evidence was measured on a different scene")
    if caption_report.get("props_sha256") not in (None, authorization.props_sha256):
        raise MediaError("caption evidence was measured on different props")

    receipt = VisualLanguageOutputReceipt(
        receipt_id=str(uuid.uuid4()),
        authorization_id=authorization.authorization_id,
        plan_digest=authorization.plan_digest,
        render_token=authorization.render_token,
        output_path=str(output),
        output_sha256=actual,
        frames=measured.frames,
        width=measured.width,
        height=measured.height,
        fps=round(measured.fps),
        encoded_codec=measured.codec,
        renderer_reported_frames=execution.frames,
        caption_report_sha256=sha256_file(Path(caption_report_path)),
        caption_report_scene_sha256=caption_report.get("scene_sha256") or authorization.scene_sha256,
        caption_report_props_sha256=caption_report.get("props_sha256") or authorization.props_sha256,
        authorized_at=authorization.created_at,
        rendered_at=execution.finished_at,
        verified_at=datetime.now(UTC),
    )
    _write(run_dir, run_dir / "output-receipt.json", receipt)
    return receipt
