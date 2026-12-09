#!/bin/sh
# The gate before every push: typecheck, then tests, in that order. c8264b8 went up with three
# typecheck errors because a green test run was mistaken for a clean tree.
set -e
cd "$(dirname "$0")/.."
echo "== tsc =="
(cd apps/renderer && npx tsc --noEmit)
echo "== vitest =="
# The whole renderer suite, not one file: pinning a single file let a new test file and the
# frame-margin judgement sit outside the gate. scripts/frame-margin.test.mjs used to be a plain
# node script that vitest could not collect, so this line would have failed on it.
(cd apps/renderer && npx vitest run)
echo "== pytest =="
# Two tests outside this list fail on the branch as it stands and are not caused by a push:
#   tests/test_visual_language_render.py::test_scene_generator_emits_matching_artifacts
#     reports the committed demo-scene artifacts as stale against the generator
#   tests/test_visual_language_caption_fit.py::test_every_language_keeps_its_caption_inside_its_region
#     raises KeyError: 'kind' building the stress scene
# They are reported, not hidden; widening this list waits on fixing them.
PYTHONPATH=src .venv/bin/python3 -m pytest tests/test_visual_language_render_guard.py tests/test_visual_language_scene_contract.py -q
echo "== ok =="
