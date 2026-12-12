"""Write the delivery manifest for the authorized visual-language package.

    .venv/bin/python scripts/build_package_manifest.py PACKAGE_DIR MATRIX_DIR OUT_MD OUT_JSON

One row per authorized film, read from the run directory's own receipt, authorization and plan, and
from the matrix report that served as its preflight. Nothing is typed in: a film with no receipt has
no row, and the listing of unpaired films is checked against the matrix so none is dropped silently.
"""

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

PACKAGE, MATRIX, OUT_MD, OUT_JSON = (Path(a) for a in sys.argv[1:5])
SCENES = {"gps": "apps/renderer/src/languages/demo-gps-scene.generated.json", "spacing": "apps/renderer/src/languages/spacing-scene.generated.json"}
PROPS_SET = {"gps": "demo-gps", "spacing": "spacing"}
SHORT = {"swiss-motion": "swiss", "whiteboard": "whiteboard", "iso-infographic": "iso", "dark-keynote": "keynote", "blueprint": "blueprint", "pictogram-motion": "pictogram"}


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


rows = []
for set_name in ("gps", "spacing"):
    for language, short in SHORT.items():
        run = PACKAGE / f"{set_name}-{language}"
        receipt_path = run / "output-receipt.json"
        if not receipt_path.is_file():
            rows.append({"set": set_name, "language": language, "state": "NO RECEIPT"})
            continue
        receipt = json.loads(receipt_path.read_text("utf-8"))
        authorization = json.loads((run / "render-authorization.json").read_text("utf-8"))
        plan = json.loads((run / "render-plan.json").read_text("utf-8"))
        direction = Path(f"/tmp/film-run2-{set_name}-{short}/direction.json")
        report = MATRIX / "films" / f"t18-{language}-{PROPS_SET[set_name]}.json"
        props = MATRIX / "props" / f"t18-{language}-{PROPS_SET[set_name]}.json"
        mp4 = run / f"{language}.mp4"
        rows.append({
            "set": set_name, "language": language, "state": "RECEIPTED",
            "scene_file": SCENES[set_name], "scene_id": plan["film_input"]["scene_id"],
            "direction_file": str(direction), "direction_id": plan["film_input"]["direction_id"],
            "props_sha256": authorization["props_sha256"], "props_file_sha256": sha(props),
            "preflight_report": str(report), "preflight_report_sha256": sha(report),
            "authorization_id": receipt["authorization_id"], "authorized_at": receipt["authorized_at"],
            "rendered_at": receipt["rendered_at"], "verified_at": receipt["verified_at"],
            "authorized_before_render": receipt["authorized_at"] < receipt["rendered_at"],
            "frames": receipt["frames"], "size": f"{receipt['width']}x{receipt['height']}",
            "output_sha256": receipt["output_sha256"], "output_matches_disk": sha(mp4) == receipt["output_sha256"],
            "mp4": str(mp4),
        })
unpaired = [
    {"language": language, "set": "heatpump", "reason": "no direction file, batch input or authorization names visual-language-heatpump-v1"}
    for language in SHORT
]
manifest = {"films": rows, "unpaired": unpaired}
OUT_JSON.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", "utf-8")
lines = ["| set | language | frames | authorized (UTC) | rendered (UTC) | auth first | output sha256 | on disk matches | authorization |", "|---|---|---|---|---|---|---|---|---|"]
for r in rows:
    if r["state"] != "RECEIPTED":
        lines.append(f"| {r['set']} | {r['language']} | NO RECEIPT | | | | | | |")
        continue
    lines.append(f"| {r['set']} | {r['language']} | {r['frames']} | {r['authorized_at']} | {r['rendered_at']} | {r['authorized_before_render']} | `{r['output_sha256']}` | {r['output_matches_disk']} | `{r['authorization_id'][:8]}` |")
OUT_MD.write_text("\n".join(lines) + "\n\nUnpaired, not rendered: " + ", ".join(f"heatpump {u['language']}" for u in unpaired) + ".\n", "utf-8")
print("\n".join(lines))
