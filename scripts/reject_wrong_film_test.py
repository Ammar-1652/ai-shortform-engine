"""Prove the output receipt refuses a valid-looking film that is not the one rendered.

    .venv/bin/python scripts/reject_wrong_film_test.py RUN_DIR IMPOSTOR_MP4 LANGUAGE CAPTION_REPORT WORK_DIR

RUN_DIR is a finished production run. It is copied, never touched. The impostor is a real encoded film
with the same dimensions and frame count. Three cases are run against the copy: the true file must
verify; the impostor placed under the true file's name must be refused; the true file with one byte
changed must be refused. Exit 0 only when all three behave.
"""

from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

sys.path.insert(0, ".")

from clipforge.errors import MediaError  # noqa: E402
from clipforge.hero.visual_language_production import verify_output  # noqa: E402
from clipforge.schemas.visual_language import (  # noqa: E402
    VisualLanguageRenderAuthorization,
    VisualLanguageRenderExecution,
)


def main() -> int:
    run, impostor, language = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
    report_path, work = Path(sys.argv[4]), Path(sys.argv[5])
    if work.exists():
        raise SystemExit(f"{work} exists: refusing to reuse a work directory")
    shutil.copytree(run, work)
    authorization = VisualLanguageRenderAuthorization.model_validate_json((work / "render-authorization.json").read_text("utf-8"))
    execution = VisualLanguageRenderExecution.model_validate_json((work / f"{language}.execution.json").read_text("utf-8"))
    report = json.loads(report_path.read_text("utf-8"))
    film = work / f"{language}.mp4"
    true_bytes = film.read_bytes()
    root = Path.cwd()

    def attempt(label: str) -> str:
        try:
            receipt = verify_output(
                root=root, run_dir=work, authorization=authorization, execution=execution,
                output=film, caption_report=report, caption_report_path=report_path,
            )
            return f"VERIFIED output_sha256={receipt.output_sha256[:16]} frames={receipt.frames}"
        except MediaError as error:
            return f"REFUSED: {error}"

    results = {}
    results["true file"] = attempt("true")
    film.write_bytes(impostor.read_bytes())
    results["impostor, same size and frame count"] = attempt("impostor")
    mutated = bytearray(true_bytes)
    mutated[len(mutated) // 2] ^= 0x01
    film.write_bytes(bytes(mutated))
    results["true file, one byte changed"] = attempt("mutated")
    film.write_bytes(true_bytes)
    for label, outcome in results.items():
        print(f"{label}: {outcome}")
    ok = (
        results["true file"].startswith("VERIFIED")
        and results["impostor, same size and frame count"].startswith("REFUSED")
        and results["true file, one byte changed"].startswith("REFUSED")
    )
    print("rejection test", "PASSED" if ok else "FAILED")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
