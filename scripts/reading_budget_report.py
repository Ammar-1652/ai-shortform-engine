"""What each published film holds against one reading rule, at three rates.

usage: PYTHONPATH=src .venv/bin/python3 scripts/reading_budget_report.py

THE RULE IS ONE, AND IT IS NOT EITHER FILM'S OWN BUDGET. The rate comes from
src/clipforge/hero/reading_rate.py; nothing here reads a builder's constant to decide what a film
needs. Each film keeps the draw it already spends - entrance, plate reveals, curves, wipes - because
the question is what its words cost, not how it draws - and the reading time is charged again at each
rate. Held frames are the film's own length today: the statement films' schedule from captionSchedule.ts
(read through node, so this is the same number the composition uses), the board films' beats from
build_board_props.py.

A film whose required frames exceed what it holds is too fast at that rate. Nothing here re-times a
film or writes to one.
"""
from __future__ import annotations

import json
import math
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from reading_time_report import reading_time  # the caption schedule's per-character allowance

from clipforge.hero import reading_rate

FPS = 30
RATES = (300, 230, 180)
SCENES = ROOT / "apps/renderer/src/languages"
STATEMENT_FILMS = ("demo-scene", "demo-gps-scene", "gps-blueprint-scene")
BOARD_FILMS = {
    "spacing": ROOT / "configs/editorial/visual-language-spacing-whiteboard-direction-v2.json",
    "heatpump": ROOT / "configs/editorial/visual-language-heatpump-whiteboard-direction-v1.json",
}


def scene_statements(stem: str) -> list[str]:
    artifact = json.loads((SCENES / f"{stem}.generated.json").read_text(encoding="utf-8"))
    return artifact.get("scene", artifact)["statements"]


def statement_schedule(stems: list[str]) -> dict[str, int]:
    """The length captionSchedule.ts gives each statement film, read from the TypeScript itself."""
    script = (
        "import('./src/languages/captionSchedule.ts').then(async (m) => {"
        "const fs = await import('node:fs');const out={};"
        f"for (const stem of {json.dumps(stems)}) {{"
        "const j=JSON.parse(fs.readFileSync('src/languages/'+stem+'.generated.json','utf8'));"
        "const s=j.scene??j;out[stem]=m.scheduleFor('blueprint',s.statements,s.nodes.length,19).durationInFrames;}"
        "console.log(JSON.stringify(out));});"
    )
    result = subprocess.run(["node", "-e", script], cwd=ROOT / "apps/renderer", capture_output=True, text=True)
    if result.returncode != 0:
        raise SystemExit(f"could not read the schedule: {result.stderr[-600:]}")
    return json.loads(result.stdout.strip().splitlines()[-1])


def board_beats(name: str) -> dict:
    out = Path(f"/tmp/reading-budget-{name}.json")
    subprocess.run(
        [sys.executable, str(ROOT / "scripts/build_board_props.py"), "--direction", str(BOARD_FILMS[name]), "--out", str(out)],
        check=True, capture_output=True, text=True, cwd=ROOT,
    )
    return json.loads(out.read_text(encoding="utf-8"))


def caption_reading(text: str) -> int:
    return math.ceil(reading_time(text)["required_s"] * FPS)


def main() -> int:
    held = statement_schedule(list(STATEMENT_FILMS))
    rows = []
    for stem in STATEMENT_FILMS:
        statements = scene_statements(stem)
        current = sum(caption_reading(text) for text in statements)
        draw = held[stem] - current
        rows.append((stem.replace("-scene", ""), held[stem], draw, current,
                     [draw + sum(reading_rate.reading_frames(t, FPS, rate) for t in statements) for rate in RATES]))
    for name in BOARD_FILMS:
        board = board_beats(name)["board"]
        total = sum(beat["frames"] for beat in board)
        units = [(beat.get("text") or "").strip() or (beat.get("caption") or "").strip() for beat in board]
        current = sum(reading_rate.reading_frames(u, FPS) for u in units if u)
        draw = total - current
        rows.append((name, total, draw, current,
                     [draw + sum(reading_rate.reading_frames(u, FPS, rate) for u in units if u) for rate in RATES]))

    print(f"{'film':14s} {'held':>5s} {'draw':>5s} {'reads@char':>10s} " + " ".join(f"{'@' + str(r):>6s}" for r in RATES))
    for name, total, draw, current, required in rows:
        print(f"{name:14s} {total:5d} {draw:5d} {current:10d} " + " ".join(f"{r:6d}" for r in required))
        print(f"{'':14s} {'':5s} {'':5s} {'':10s} " + " ".join(f"{r - total:+6d}" for r in required))
    totals = [sum(row[4][i] for row in rows) for i in range(len(RATES))]
    held_total = sum(row[1] for row in rows)
    print(f"{'TOTAL':14s} {held_total:5d} {sum(r[2] for r in rows):5d} {sum(r[3] for r in rows):10d} "
          + " ".join(f"{t:6d}" for t in totals) + f"   ({held_total / FPS:.1f} s held; "
          + ", ".join(f"{t / FPS:.1f} s at {r}" for t, r in zip(totals, RATES)) + ")")
    return 0


if __name__ == "__main__":
    sys.exit(main())
