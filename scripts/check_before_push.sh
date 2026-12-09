#!/bin/sh
# The gate before every push: typecheck, then tests, in that order. c8264b8 went up with three
# typecheck errors because a green test run was mistaken for a clean tree.
set -e
cd "$(dirname "$0")/.."
echo "== tsc =="
(cd apps/renderer && npx tsc --noEmit)
echo "== vitest =="
(cd apps/renderer && npx vitest run src/languages/tokens.test.ts)
echo "== pytest =="
PYTHONPATH=src .venv/bin/python3 -m pytest tests/test_visual_language_render_guard.py tests/test_visual_language_scene_contract.py -q
echo "== ok =="
