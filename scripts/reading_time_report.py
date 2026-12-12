"""Trim a visual-language measure report to the reading-time evidence, one small file per film.

usage: PYTHONPATH=src python3 scripts/reading_time_report.py PROPS MEASURE_OUT OUT_JSON [--command TEXT]

The full measure report is 1 MB of per-frame geometry. The reading-time question needs four things:
which caption text was painted, from which frame to which, how long that is against the reading time
the text needs, and the command that produced the report so the full file can be rebuilt. This writes
only those, so the number stays reproducible without the archive.

Rule: a caption must stay fully on screen for at least cjk/4.5 + other/15 + 1.5 seconds
(core/render/readcheck.mjs at 439b98af08b04400f8fd8a8dd19cd773c0c96532, MIT).
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

CJK = re.compile(r"[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]")
FPS = 30.0


def reading_time(text: str) -> dict:
    cjk = len(CJK.findall(text))
    other = len([char for char in text if not char.isspace() and not CJK.match(char)])
    return {"cjk": cjk, "other": other, "required_s": round(cjk / 4.5 + other / 15 + 1.5, 2)}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("props", type=Path)
    parser.add_argument("measure", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--command", default="")
    args = parser.parse_args()

    props = json.loads(args.props.read_text(encoding="utf-8"))
    report = json.loads(args.measure.read_text(encoding="utf-8"))

    # Contiguous stretches of one painted caption text. A caption whose text changes is a new piece:
    # the reader starts again from the first frame the new sentence is on screen.
    stretches: dict[tuple[str, str], list[int]] = {}
    order: list[tuple[str, str]] = []
    for entry in report["measured"]:
        for caption in entry.get("captions", []):
            text = (caption.get("text") or "").strip()
            rect = caption.get("text_rect") or {}
            if not text or rect.get("width", 0) <= 0:
                continue
            key = (caption.get("id", ""), text)
            if key in stretches:
                stretches[key][1] = entry["frame"]
            else:
                stretches[key] = [entry["frame"], entry["frame"]]
                order.append(key)

    rows = []
    for key in order:
        caption_id, text = key
        first, last = stretches[key]
        frames = last - first + 1
        available = frames / FPS
        timing = reading_time(text)
        rows.append({
            "id": caption_id,
            "text": text,
            "first_frame": first,
            "last_frame": last,
            "frames": frames,
            "available_s": round(available, 2),
            "required_s": timing["required_s"],
            "cjk_chars": timing["cjk"],
            "other_chars": timing["other"],
            "verdict": "pass" if available + 1e-9 >= timing["required_s"] else "under",
        })

    out = {
        "language": report.get("language") or props.get("language"),
        "props": str(args.props),
        "measure_report": str(args.measure),
        "command": args.command,
        "frames_total": len(report.get("measured", [])),
        "duration_s": round(len(report.get("measured", [])) / FPS, 2),
        "rule": "continuous fully-visible seconds >= cjk/4.5 + other/15 + 1.5",
        "captions": rows,
        "under": sum(1 for row in rows if row["verdict"] == "under"),
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{args.out}: {len(rows)} caption pieces, {out['under']} under, {out['duration_s']} s film")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
