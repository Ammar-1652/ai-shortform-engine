#!/bin/bash
# Commit and push in one place, so a failing gate stops the push in the machinery rather than in the
# operator's chaining. A semicolon once ran a push past a failing gate on this branch (c728b6e), and
# a control that depends on getting the punctuation right will fail again on a tired night.
#
# Usage: scripts/push_round40.sh -m <message-file>
set -euo pipefail
cd "$(dirname "$0")/.."
MESSAGE_FILE=""
while [ $# -gt 0 ]; do
  case "$1" in
    -m) MESSAGE_FILE="$2"; shift 2 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done
[ -n "$MESSAGE_FILE" ] || { echo "usage: $0 -m <message-file>" >&2; exit 2; }
BRANCH="$(git rev-parse --abbrev-ref HEAD)"
[ "$BRANCH" = "round40-reconcile" ] || { echo "refusing: on $BRANCH, not round40-reconcile" >&2; exit 1; }
REMOTE="git@github.com:Ammar-1652/ai-shortform-engine.git"
TARGET="round-38-v3-lemo-handoff"
echo "== gate =="
./scripts/check_before_push.sh
echo "== commit =="
git add -A
git commit -F "$MESSAGE_FILE"
LOCAL="$(git rev-parse HEAD)"
echo "== remote before =="
BEFORE="$(git ls-remote "$REMOTE" "refs/heads/$TARGET" | cut -f1)"
echo "$TARGET was $BEFORE"
PARENT_OF_LOCAL="$(git rev-parse HEAD^)"
if [ "$BEFORE" != "$PARENT_OF_LOCAL" ]; then
  echo "refusing: the remote tip moved ($BEFORE is not $PARENT_OF_LOCAL); not pushing" >&2
  exit 1
fi
git push "$REMOTE" "HEAD:refs/heads/$TARGET"
echo "== remote after =="
git ls-remote "$REMOTE" "refs/heads/$TARGET"
echo "pushed $LOCAL"
