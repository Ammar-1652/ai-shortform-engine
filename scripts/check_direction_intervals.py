"""Report whether each film's direction covers the film it authorized.

    .venv/bin/python scripts/check_direction_intervals.py RUN_DIR [RUN_DIR ...]

Each run directory is read for its render plan (the film's language, frame count and fps) and the
direction the plan bound. The rule is the one plan_render enforces: the direction's selected option
must carry a visual-language graphic for this language whose interval spans the whole film. Exit 1
when any film's direction fails it.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, ".")

from clipforge.hero.visual_language_production import direction_interval_problem  # noqa: E402
from clipforge.schemas.direction import DirectionDocument  # noqa: E402


def main() -> int:
    failures = 0
    for argument in sys.argv[1:]:
        run = Path(argument)
        plan = json.loads((run / "render-plan.json").read_text(encoding="utf-8"))
        film = plan["film_input"]
        direction = DirectionDocument.model_validate_json(
            Path(plan["direction_path"]).read_text(encoding="utf-8")
        )
        problem = direction_interval_problem(
            direction,
            language=film["language"],
            frames=film["frame_count"],
            fps=film["fps"],
        )
        state = "COVERS" if problem is None else "REFUSED"
        failures += problem is not None
        print(f"{run.name:28s} {film['language']:16s} {film['frame_count']:5d} frames  {state}  {problem or ''}")
    print(f"{failures} of {len(sys.argv) - 1} directions fail the coverage rule")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
