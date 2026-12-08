import argparse, json, shutil, subprocess, sys
from pathlib import Path
sys.path.insert(0, '.')

ARGS = None
RUN = None
from clipforge.storage import Database
from clipforge.hero.advanced_service import _context
from clipforge.hero.direction_service import save_direction_brief
from clipforge.hero.visual_language_render import authorize_visual_language_film, required_film_frames
from clipforge.hero.render_checkpoint import renderer_dependency_files
from clipforge.schemas.advanced import advanced_fingerprint
from clipforge.editorial.motion_catalog import MotionCatalog
from clipforge.schemas.visual_language import VisualLanguageFilmInput
from clipforge.editorial.knowledge import KnowledgeLibrary, canonical_digest
from tests.test_direction import _document


SETS = {
    'gps': Path('apps/renderer/src/languages/demo-scene.generated.json'),
    'spacing': Path('apps/renderer/src/languages/spacing-scene.generated.json'),
}
RECIPES = {
    'swiss': ('swiss-motion', 'motion-visual-language-swiss-v1'),
    'whiteboard': ('whiteboard', 'motion-visual-language-whiteboard-v1'),
    'iso': ('iso-infographic', 'motion-visual-language-iso-v1'),
    'keynote': ('dark-keynote', 'motion-visual-language-keynote-v1'),
    'blueprint': ('blueprint', 'motion-visual-language-blueprint-v1'),
    'pictogram': ('pictogram-motion', 'motion-visual-language-pictogram-v1'),
}

def run() -> int:
    info = json.load(open('/tmp/film-stack.json'))
    db = Database(Path(info['db'])); work = Path(info['work']); cid = info['candidate']
    ctx = _context(db, 'source-1', cid, work.resolve())
    catalog = MotionCatalog.load(); release = KnowledgeLibrary.load().active_release()
    words = ctx.alignment.words
    tm = [seg.segment_id for seg in ctx.hero_plan.edit_plan.time_map.segments]
    deps = advanced_fingerprint(renderer_dependency_files())

    def slice_words(i):
        chunk = words[(i % 8) * 5:(i % 8) * 5 + 5]
        return "".join(w.text for w in chunk).strip(), [w.word_id for w in chunk]

    rows = []
    for setname, config in [(ARGS.setname, {'scene': SETS[ARGS.setname], 'suffix': ARGS.suffix})]:
      SCENE = config['scene']
      artifact = json.loads(SCENE.read_text())
      frames = required_film_frames(artifact['scene'], 19)
      suffix = ARGS.suffix
      for short, (language, recipe_id, mp4_path, report_path) in [(ARGS.short, RUN)]:
          recipe = catalog.find(recipe_id)
          graphic = {'graphic_id': f'visual-language-{short}-1','template': 'visual_language',
              'interval': {'clock': 'output', 'output_start_us': 0, 'output_end_us': 8_000_000},
              'source_evidence_ids': ['x'], 'purpose': 'concept', 'display_text': 'x',
              'x': 72, 'y': 900, 'width': 840, 'height': 400, 'recipe_id': recipe.recipe_id,
              'recipe_version': recipe.recipe_version, 'recipe_sha256': recipe.recipe_sha256,
              'component_id': recipe.component_id,
              'parameters': {'parameter_set': 'visual_language', 'visual_language': language, 'beat_frames': 19}}
          doc = _document(); options = []
          for option in doc.options:
              evs, texts = [], {}
              for i, ev in enumerate(option.evidence):
                  t, ids = slice_words(i); texts[ev.evidence_id] = t
                  evs.append(ev.model_copy(update={'source_text': t, 'source_word_ids': ids, 'source_segment_ids': tm}))
              beats = [b.model_copy(update={'display_text': " ".join(texts[e] for e in b.evidence_ids if e in texts).strip() or evs[0].source_text, 'source_segment_ids': tm}) for b in option.beats]
              own = {**graphic, 'source_evidence_ids': [evs[0].evidence_id], 'display_text': evs[0].source_text}
              graphics = [own] if option.option_id == doc.selected_option_id else []
              update = {'evidence': evs, 'beats': beats, 'motion_graphics': graphics, 'segment_order': tm,
                        'context_line': {'context_id': f'context-{short}-{option.option_id}', 'text': evs[0].source_text[:60],
                                         'emoji': '💡', 'evidence_ids': [evs[0].evidence_id],
                                         'interval': {'clock': 'output', 'output_start_us': 0, 'output_end_us': ctx.duration_us}}}
              if graphics:
                  update['motion_recipe_ids'] = sorted({*(option.motion_recipe_ids or []), recipe.recipe_id})
              options.append(option.model_copy(update=update))
          doc = doc.model_copy(update={'direction_id': f'direction-film-{short}-{suffix}', 'project_id': ctx.project_id,
              'source_asset_id': 'source-1', 'candidate_id': cid, 'source_sha256': ctx.source_sha256,
              'hero_plan_sha256': ctx.hero_plan_sha256, 'time_map_sha256': ctx.hero_plan.edit_plan.time_map_sha256,
              'alignment_sha256': ctx.alignment_sha256, 'visual_analysis_sha256': ctx.visual_sha256,
              'motion_catalog_sha256': catalog.fingerprint(), 'options': options})
          brief = Path(f'/tmp/film-brief-{setname}-{short}.json'); brief.write_text(doc.model_dump_json(indent=1), encoding='utf-8')
          saved, destination, digest = save_direction_brief(database=db, source_asset_id='source-1', candidate_id=cid, work_root=work, brief_path=brief)
          run_dir = Path(f'/tmp/film-run2-{setname}-{short}'); run_dir.mkdir(exist_ok=True)
          source_mp4 = Path(mp4_path)
          target_mp4 = run_dir / f'{language}.mp4'
          if source_mp4.exists() and source_mp4 != target_mp4:
              shutil.copyfile(source_mp4, target_mp4)
          shutil.copyfile(destination, run_dir / 'direction.json')
          film = VisualLanguageFilmInput(film_id=f'film-{short}-1', language=language, recipe_id=recipe.recipe_id,
              recipe_version=recipe.recipe_version, recipe_sha256=recipe.recipe_sha256, component_id=recipe.component_id,
              direction_id=saved.direction_id, direction_sha256=canonical_digest(saved), catalog_fingerprint=catalog.fingerprint(),
              knowledge_release_id=release.release_id, knowledge_release_manifest_sha256=release.manifest_sha256,
              scene_id=artifact['scene_id'], scene_sha256=artifact['scene_sha256'], source_asset_id='source-1',
              source_sha256=ctx.source_sha256, beat_frames=19, frame_count=frames,
              output_relative_path=f'{language}.mp4', renderer_dependency_sha256=deps)
          receipt = authorize_visual_language_film(root=run_dir, run_dir=run_dir, film_input=film,
              direction_path=run_dir / 'direction.json', scene_path=SCENE, output=target_mp4,
              dependency_sha256=deps, actor='clipforge-agent',
            caption_report=json.loads(Path(report_path).read_text()))
          probe = json.loads(subprocess.run(['ffprobe','-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=nb_read_frames,width,height','-of','json',str(target_mp4)], capture_output=True, text=True).stdout)
          stream = probe['streams'][0]
          mp4_sha = subprocess.run(['sha256sum', str(target_mp4)], capture_output=True, text=True).stdout.split()[0]
          matches = int(stream['nb_read_frames']) == frames and stream['width'] == 1080 and stream['height'] == 1920
          rows.append({'language': language, 'authorization_id': receipt.authorization_id, 'direction_id': saved.direction_id,
                       'frames_authorized': frames, 'frames_measured': int(stream['nb_read_frames']),
                       'mp4_sha256': mp4_sha, 'receipt_equals_film': 'yes' if matches else 'no',
                       'batch_sha256': receipt.batch_sha256, 'catalog_fingerprint': catalog.fingerprint(),
                       'release': release.release_id, 'source_sha256': receipt.source_sha256,
                       'renderer_dependency_sha256': receipt.renderer_dependency_sha256, 'run_dir': str(run_dir)})
          print(language, receipt.authorization_id[:8], 'frames', stream['nb_read_frames'], '/', frames, 'sha', mp4_sha[:12], 'match', matches)
    Path('/tmp/film-final-table-final2.json').write_text(json.dumps(rows, indent=1), encoding='utf-8')
    print('rows:', len(rows))
    return 0


def main() -> int:
    global ARGS, RUN
    parser = argparse.ArgumentParser(description="Re-issue one visual-language film receipt with its caption report.")
    parser.add_argument("--set", dest="setname", choices=sorted(SETS), required=True)
    parser.add_argument("--short", choices=sorted(RECIPES), required=True)
    parser.add_argument("--mp4", type=Path, required=True)
    parser.add_argument("--caption-report", type=Path, required=True)
    parser.add_argument("--suffix", required=True, help="direction id suffix, e.g. final10 or spacing-7")
    ARGS = parser.parse_args()
    RUN = (*RECIPES[ARGS.short], str(ARGS.mp4), str(ARGS.caption_report))
    return run()


if __name__ == "__main__":
    raise SystemExit(main())
