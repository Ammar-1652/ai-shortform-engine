"""Render one visual-language film through the authorized production path.

    .venv/bin/python scripts/production_render_visual_language.py \
        --props /tmp/params/gps-swiss.json --scene apps/renderer/src/languages/demo-scene.generated.json \
        --direction /tmp/film-run2-gps-swiss/direction.json --language swiss-motion \
        --caption-report /tmp/caprep-gps-swiss.json --out-dir /tmp/prod-swiss

Order: plan the immutable inputs, authorize them, render with the authorization in hand, then verify
the encoded file against the execution record the renderer wrote. Nothing is authorized after the
fact, and the receipt names the hash of the bytes the renderer produced.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, ".")

from clipforge.editorial.knowledge import canonical_digest
from clipforge.editorial.motion_catalog import MotionCatalog
from clipforge.hero.render_checkpoint import renderer_dependency_files
from clipforge.hero.visual_language_production import authorize_render, plan_render, verify_output
from clipforge.hero.visual_language_render import load_scene_artifact, required_film_frames
from clipforge.schemas.advanced import advanced_fingerprint
from clipforge.schemas.direction import DirectionDocument
from clipforge.schemas.visual_language import (
    VisualLanguageFilmInput,
    VisualLanguageRenderExecution,
    VisualLanguageRenderPlan,
)

RECIPES = {
    "swiss-motion": "motion-visual-language-swiss-v1",
    "whiteboard": "motion-visual-language-whiteboard-v1",
    "iso-infographic": "motion-visual-language-iso-v1",
    "dark-keynote": "motion-visual-language-keynote-v1",
    "blueprint": "motion-visual-language-blueprint-v1",
    "pictogram-motion": "motion-visual-language-pictogram-v1",
}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--props", type=Path, required=True)
    parser.add_argument("--scene", type=Path, required=True)
    parser.add_argument("--direction", type=Path, required=True)
    parser.add_argument("--language", required=True, choices=sorted(RECIPES))
    parser.add_argument("--caption-report", type=Path, required=True)
    parser.add_argument("--out-dir", type=Path, required=True)
    parser.add_argument("--browser", default="/opt/google/chrome/google-chrome")
    parser.add_argument("--beat-frames", type=int, default=19)
    arguments = parser.parse_args()

    root = Path.cwd().resolve()
    out_dir = arguments.out_dir.resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    artifact = load_scene_artifact(arguments.scene)
    direction = DirectionDocument.model_validate_json(arguments.direction.read_text(encoding="utf-8"))
    catalog = MotionCatalog.load()
    recipe = catalog.find(RECIPES[arguments.language])
    dependencies = renderer_dependency_files()
    dependency_sha256 = advanced_fingerprint(dependencies)

    from clipforge.editorial.knowledge import KnowledgeLibrary

    release = KnowledgeLibrary.load().active_release()
    frames = required_film_frames(artifact["scene"], arguments.beat_frames)
    # A film whose captions follow the reading schedule is as long as its text needs, not as long as
    # its beats need, so the beat rule gives a floor and not the length. The length comes from the
    # preflight measurement of these exact props, which measured the composition frame by frame before
    # anything was authorized; the renderer then refuses any film whose own duration differs from it.
    props_document = json.loads(arguments.props.read_text(encoding="utf-8"))
    preflight = json.loads(arguments.caption_report.read_text(encoding="utf-8"))
    if props_document.get("captionSchedule") == "reading":
        measured = (preflight.get("composition") or {}).get("durationInFrames")
        if not isinstance(measured, int) or measured != preflight.get("frames_total") or measured != preflight.get("frames_measured"):
            raise SystemExit(
                "the preflight measurement does not cover its own composition frame by frame "
                f"(duration {measured}, total {preflight.get('frames_total')}, measured {preflight.get('frames_measured')}): "
                "a reading-schedule film cannot be authorized without one"
            )
        if measured < frames:
            raise SystemExit(f"the measured composition is {measured} frames, under the {frames} its beats need")
        frames = measured
    film_input = VisualLanguageFilmInput(
        film_id=f"film-{arguments.language}-production",
        language=arguments.language,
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
        source_sha256=direction.source_sha256,
        beat_frames=arguments.beat_frames,
        frame_count=frames,
        output_relative_path=f"{arguments.language}.mp4",
        renderer_dependency_sha256=dependency_sha256,
    )

    plan = plan_render(
        root=root, run_dir=out_dir, film_input=film_input, direction_path=arguments.direction,
        scene_path=arguments.scene, props_path=arguments.props, actor="clipforge-agent",
    )
    print("planned", plan.plan_id, plan.plan_digest[:12], "frames", plan.expected_frames)
    authorization = authorize_render(root=root, run_dir=out_dir, plan=plan, actor="clipforge-agent")
    print("authorized", authorization.authorization_id[:8], "token", authorization.render_token[:8],
          "at", authorization.created_at.isoformat())

    # Under the isolation wrapper: every chrome process this render spawns is killed and reaped when
    # it ends, so a crashed film cannot leave dead children holding slots until the machine can no
    # longer launch a browser. A PID namespace would be cleaner and is refused here.
    render = subprocess.run(
        [sys.executable, "scripts/run-render-isolated.py",
         "node", "apps/renderer/scripts/render-visual-language-video.mjs", str(arguments.props),
         str(out_dir), arguments.browser, str(out_dir / "render-authorization.json")],
        cwd=root, capture_output=True, text=True,
    )
    if render.returncode != 0:
        raise SystemExit(f"render failed: {render.stderr[-2000:]}")
    print(render.stdout.strip().splitlines()[-1] if render.stdout.strip() else "rendered")

    execution_path = out_dir / f"{arguments.language}.execution.json"
    execution = VisualLanguageRenderExecution.model_validate_json(execution_path.read_text(encoding="utf-8"))
    receipt = verify_output(
        root=root, run_dir=out_dir, authorization=authorization, execution=execution,
        output=out_dir / f"{arguments.language}.mp4",
        caption_report=json.loads(arguments.caption_report.read_text(encoding="utf-8")),
        caption_report_path=arguments.caption_report,
    )
    print(json.dumps({
        "authorization": receipt.authorization_id,
        "output_sha256": receipt.output_sha256,
        "frames": receipt.frames,
        "size": f"{receipt.width}x{receipt.height}",
        "authorized_at": receipt.authorized_at.isoformat(),
        "rendered_at": receipt.rendered_at.isoformat(),
    }, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
