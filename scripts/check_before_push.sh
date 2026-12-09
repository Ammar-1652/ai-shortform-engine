#!/bin/sh
# The gate before every push.
#
# It no longer runs a hand-written sequence: it runs every check the registry knows about and accounts
# for each one in one of three states. That change is the point of the file. c8264b8 went up with three
# typecheck errors because a green test run was mistaken for a clean tree; tonight a check that measures
# every value line's advance sat one directory away, correct and biting, and nothing called it, while
# this gate reported "15 rows; 0 gates silent or wrong". A true statement about the gates it ran, and a
# false impression about the gates that exist.
#
# AND IT READS A RECORD RATHER THAN RE-RUNNING THE GATE. The gate takes about 196 s and this box ends a
# command at 120 s, so running it here meant the push script could never finish and never push: a guard
# that cannot complete is not a guard, and nobody noticed it was impossible. The checks are now run in
# parts, each appending to one record, and this refuses unless that record is complete, green, and about
# the exact tree HEAD carries with a clean working tree. The guarantee is the same - nothing reaches the
# remote that has not been checked - and only the length of a single command changed.
set -e
cd "$(dirname "$0")/.."
PYTHONPATH=src .venv/bin/python3 scripts/gate_record.py "${1:-/tmp/clipforge-gate-record.json}"
echo "== ok =="
