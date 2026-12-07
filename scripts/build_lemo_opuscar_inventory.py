from __future__ import annotations
import argparse, hashlib, json, re
from pathlib import Path

def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()

def tree_digest(root: Path) -> str:
    h=hashlib.sha256()
    for p in sorted(x for x in root.rglob('*') if x.is_file() and '.git' not in x.parts):
        rel=p.relative_to(root).as_posix(); h.update(rel.encode()); h.update(b'\0'); h.update(p.read_bytes()); h.update(b'\0')
    return h.hexdigest()

def classify(files):
    names=' '.join(files).lower()
    if any(x in names for x in ('three','webgl','glsl','shader')): return 'webgl_or_three'
    if any(x.endswith(('.py','.mjs','.js','.ts','.tsx')) for x in files):
        if any(x.endswith('.py') for x in files) and any(x.endswith(('.js','.mjs','.ts','.tsx')) for x in files): return 'mixed_preparation_and_renderer'
        return 'canvas_or_dom_renderer'
    return 'asset_or_reference'

def main():
    ap=argparse.ArgumentParser(); ap.add_argument('root',type=Path); ap.add_argument('--output',type=Path,required=True); args=ap.parse_args(); root=args.root
    styles=root/'styles'; rows=[]
    dirs=sorted(p for p in styles.iterdir() if p.is_dir() and p.name!='_template')
    assert len(dirs)==99, len(dirs)
    for p in dirs:
        sj=p/'style.json'; sm=p/'STYLE.md'; dm=p/'DEMO.md'; demo=p/'demo'
        meta=json.loads(sj.read_text()) if sj.is_file() else {}
        files=sorted(x.relative_to(root).as_posix() for x in p.rglob('*') if x.is_file())
        selected=[x for x in files if x.endswith(('style.json','STYLE.md','DEMO.md','CREDITS','CREDITS.md'))]
        source_hashes={x:sha(root/x) for x in selected}
        text='\n'.join((root/x).read_text(errors='ignore') for x in (selected[:3]))
        required=[]
        for term,cap in [('canvas','canvas_drawing'),('webgl','gpu_or_shader'),('glsl','gpu_or_shader'),('three','three_spatial'),('font','font_asset'),('data','source_data'),('footage','source_media'),('audio','audio_asset'),('tts','voice_asset'),('image','image_asset'),('svg','svg_vector'),('particle','procedural_particles'),('map','geospatial_data')]:
            if term in text.lower() or term in ' '.join(files).lower(): required.append(cap)
        required=sorted(set(required))
        rows.append({
          'upstream_id':p.name,'display_name':meta.get('en',p.name),'category':meta.get('category_en','Unknown'),'number':meta.get('num'),
          'upstream_revision':'439b98af08b04400f8fd8a8dd19cd773c0c96532','reference_studied':True,
          'source_inventory':{'style_json':str((p/'style.json').relative_to(root)) if sj.exists() else None,'style_md':str((p/'STYLE.md').relative_to(root)) if sm.exists() else None,'demo_md':str((p/'DEMO.md').relative_to(root)) if dm.exists() else None,'file_count':len(files),'selected_hashes':source_hashes},
          'license_scope':{'code':'MIT unless file-level REUSE/CREDITS overrides it','documentation':'CC-BY-NC-4.0 under upstream LICENSE','posters_and_stills':'CC-BY-4.0 unless third-party material is listed in CREDITS','runtime_asset_reuse':'pending per-file CREDITS and source review'},
          'rights_review':'reference_scope_reviewed_runtime_assets_pending','engine_type':classify(files),'required_capabilities':required,
          'existing_clipforge_overlap':[],'missing_capabilities':required,'visual_grammar':'documented_in_STYLE.md','semantic_applicability':meta.get('uses',[]),
          'production_binding':'not_admitted','portrait_render':'not_started','language_status':'language_neutral_unverified','technical_verification':'not_started','creative_review':'not_started','production_admission':'reference_only','blockers':['style-specific production adaptation and output proof pending']
        })
    payload={'schema_version':'1.0.0','upstream':{'repository':'https://github.com/lemomo-ai/lemo-opuscar','commit':'439b98af08b04400f8fd8a8dd19cd773c0c96532','version':'2.0.0','styles_root':'styles','style_count':len(rows),'tree_sha256':tree_digest(styles),'license_files':['LICENSE','REUSE.toml','LICENSES/']},'maturity_definitions':{'reference_research':'style metadata and source inventory captured','rights_review':'file-level license and restrictions reconciled','visual_grammar':'STYLE.md analyzed into executable grammar','technical_capability':'shared or adapted engine exists','production_binding':'typed capability route exists','portrait_render':'native 1080x1920 output exists','language_status':'language-specific render evidence','technical_verification':'determinism/geometry/QA proof','creative_review':'operator or human output inspection','production_admission':'approved for ordinary production'},'styles':rows}
    args.output.write_text(json.dumps(payload,ensure_ascii=False,indent=2)+'\n')
    print('styles',len(rows),'tree_sha256',payload['upstream']['tree_sha256'])
if __name__=='__main__': main()
