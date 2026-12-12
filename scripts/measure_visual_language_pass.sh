#!/bin/bash
# The eighteen-film pass: six languages by three scenes, measured in full, then summarised so that a
# film that did not measure cannot be read as a film that passed.
#
# Two harness facts this script exists to settle:
#
#  - The per-film cap is a harness limit, not a finding. A cap one film exceeds is raised here
#    (PASS_FILM_TIMEOUT, 240 s by default, against the 95 s the ad-hoc driver used) rather than the
#    measurement being shortened: the film that takes longest is not less correct than the others.
#
#  - A summary that says "eighteen films" while one timed out is the same defect as a film that
#    stopped rendering. The missing one is invisible exactly where it matters, and the table is the
#    thing a report quotes. So the summary counts the films it actually holds, names every one it
#    does not, prints "N of 18", and exits non-zero when the count is short. A film that measured
#    and found violations is a finding, not a shortfall: it appears in the table and does not by
#    itself fail this script.
#
# Usage: scripts/measure_visual_language_pass.sh [out-dir]
#   PASS_FILM_TIMEOUT            seconds per film (default 240)
#   PASS_OUT_DIR                 where props, films and logs go (default /tmp/probe/pass-<head>)
#   CLIPFORGE_CAPTION_FONT_DIR   staged fonts for the measurement (default /home/sandbox/fonts-staged)
#
# Each film writes its props, its JSON and its own log; a finished film is not re-measured, so an
# interrupted pass resumes where it stopped and no measurement is thrown away.
set -u
cd "$(dirname "$0")/.." || exit 2

LANGUAGES=(swiss-motion iso-infographic dark-keynote blueprint pictogram-motion whiteboard)
SCENES=(spacing heatpump demo-gps)
HEAD=$(git rev-parse --short HEAD)
OUT=${1:-${PASS_OUT_DIR:-/tmp/probe/pass-$HEAD}}
FILM_TIMEOUT=${PASS_FILM_TIMEOUT:-240}
FONTS=${CLIPFORGE_CAPTION_FONT_DIR:-/home/sandbox/fonts-staged}
# Preflight: the machine, not the film. On 2026-12-09 three whiteboard films "failed" at frame 503
# with a closed page target; the box had 669 leftover chrome processes and 0 MB available of 2 GB, so
# the harness lost the page and the only symptom was a film that did not measure. A measurement
# harness that can lose a film to memory pressure is one refactor away from reporting a film clean
# without measuring it, so this refuses to start in that state and names the environment.
AVAIL_MB=$(awk '/MemAvailable/ {print int($2/1024)}' /proc/meminfo)
LIVE_RENDERERS=$(ps -eo stat=,comm= | awk '$2 ~ /chrome|headless_shell/ && $1 !~ /^Z/ {count++} END {print count+0}')
if [ "${AVAIL_MB:-0}" -lt 700 ] || [ "${LIVE_RENDERERS:-0}" -gt 40 ]; then
  echo "refusing to start: this box is not in a state to measure films" >&2
  echo "  available memory ${AVAIL_MB} MB (floor 700), ${LIVE_RENDERERS} live renderer processes (ceiling 40)" >&2
  echo "  a film that failed here would be a fact about the machine, not about the film" >&2
  echo "  close the stray browsers and re-run; a finished film is never re-measured" >&2
  exit 3
fi

mkdir -p "$OUT/props" "$OUT/films" || exit 2
echo "visual-language pass at $HEAD, out $OUT, per-film cap ${FILM_TIMEOUT}s, fonts $FONTS"

for language in "${LANGUAGES[@]}"; do
  for scene in "${SCENES[@]}"; do
    key="$language-$scene"
    props="$OUT/props/t18-$key.json"
    film="$OUT/films/t18-$key.json"
    if [ ! -s "$props" ]; then
      PYTHONPATH=src python3 scripts/build_visual_language_props.py "$language" \
        --out "$props" --caption-schedule reading \
        --scene-json "apps/renderer/src/languages/$scene-scene.generated.json" \
        >"$OUT/props/t18-$key.log" 2>&1 \
        || echo "MISSING $key: props build failed (see $OUT/props/t18-$key.log)"
    fi
    [ -s "$props" ] || continue
    if [ ! -s "$film" ]; then
      CLIPFORGE_CAPTION_FONT_DIR="$FONTS" timeout "$FILM_TIMEOUT" \
        node apps/renderer/scripts/measure-visual-language-captions.mjs "$props" "$film" \
        >"$OUT/films/t18-$key.log" 2>&1
      status=$?
      if [ "$status" -ne 0 ]; then
        # The half-written file, if any, must not be mistaken for a measurement on the next run.
        rm -f "$film"
        if [ "$status" -eq 124 ]; then
          echo "MISSING $key: exceeded the ${FILM_TIMEOUT}s per-film cap (see $OUT/films/t18-$key.log)"
        else
          echo "MISSING $key: measure exited $status (see $OUT/films/t18-$key.log)"
        fi
      fi
    fi
  done
done

python3 - "$OUT" "$(IFS=,; echo "${LANGUAGES[*]}")" "$(IFS=,; echo "${SCENES[*]}")" <<'PY'
import json, os, sys

out, languages, scenes = sys.argv[1], sys.argv[2].split(","), sys.argv[3].split(",")
# The classes kept apart: a film that is clean in three of them and carries one violation in the
# fourth is not "one violation", it is a composition with one named defect.
CLASSES = ["obstacle_clearance", "abutment", "containment", "block_fit", "value_anchor", "void_band"]
rows, missing, measured = [], [], 0
for language in languages:
    for scene in scenes:
        key = f"{language}-{scene}"
        path = os.path.join(out, "films", f"t18-{key}.json")
        if not os.path.exists(path):
            missing.append(f"{key}: no measurement file")
            continue
        try:
            with open(path, encoding="utf-8") as handle:
                film = json.load(handle)
        except (OSError, ValueError) as error:
            missing.append(f"{key}: unreadable measurement ({error})")
            continue
        if not film.get("complete"):
            missing.append(f"{key}: measurement did not finish")
            continue
        measured += 1
        kinds = {}
        for violation in film.get("violations", []):
            kinds[violation.get("kind", "?")] = kinds.get(violation.get("kind", "?"), 0) + 1
        rows.append((language, scene, film.get("frames_measured"), film.get("captions_measured"), kinds, bool(film.get("clean"))))

expected = len(languages) * len(scenes)
extra = sorted({kind for row in rows for kind in row[4]} - set(CLASSES))
header = f"{'language':<18}{'scene':<10}{'frames':>7}{'captions':>10}" + "".join(f"{name:>19}" for name in CLASSES + extra) + "   clean"
print(header)
print("-" * len(header))
for language, scene, frames, captions, kinds, clean in rows:
    line = f"{language:<18}{scene:<10}{frames or 0:>7}{captions or 0:>10}"
    line += "".join(f"{kinds.get(name, 0):>19}" for name in CLASSES + extra)
    print(line + ("   yes" if clean else "   NO"))
print()
print(f"{measured} of {expected} films measured")
if missing:
    print(f"{len(missing)} film(s) missing, so this pass is not complete:")
    for item in missing:
        print(f"  {item}")
    sys.exit(1)
PY
exit $?
