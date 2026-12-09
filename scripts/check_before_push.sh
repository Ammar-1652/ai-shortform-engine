#!/bin/sh
# The gate before every push.
#
# It no longer runs a hand-written sequence: it runs every check the registry knows about and accounts
# for each one in one of three states. That change is the point of the file. c8264b8 went up with three
# typecheck errors because a green test run was mistaken for a clean tree; tonight a check that measures
# every value line's advance sat one directory away, correct and biting, and nothing called it, while
# this gate reported "15 rows; 0 gates silent or wrong". A true statement about the gates it ran, and a
# false impression about the gates that exist.
set -e
cd "$(dirname "$0")/.."
PYTHONPATH=src .venv/bin/python3 scripts/run_checks.py
echo "== ok =="
