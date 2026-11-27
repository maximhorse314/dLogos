#!/usr/bin/env bash
# Runs pgTAP tests against the local Supabase database.
# Usage:
#   ./scripts/run-pgtap.sh                                   # all tests
#   ./scripts/run-pgtap.sh path/to/single.test.sql           # one file
#   ./scripts/run-pgtap.sh path/to/dir                       # all *.test.sql under a dir
#   ./scripts/run-pgtap.sh 'supabase/tests/database/characterization/*.test.sql'
#
# Works without bash 4 (no globstar), no pipe-into-while subshell.
# Exits non-zero on SQL errors AND on pgTAP `not ok` assertions.

set -eu

PATH="$HOME/bin:$PATH"
export PATH

# PGTAP_DB_URL overrides the local resolution — used to run the suite against a
# Supabase PREVIEW BRANCH database. Preview branches only: the fixtures TRUNCATE
# the tables they load, so running this against a shared database destroys data.
DB_URL="${PGTAP_DB_URL:-$(supabase status -o env 2>/dev/null | awk -F= '/^DB_URL=/{print substr($0, index($0,"=")+1)}' | tr -d '"')}"

if [ -z "$DB_URL" ]; then
  echo "ERROR: could not resolve local supabase DB_URL. Run 'supabase start' first (or set PGTAP_DB_URL)." >&2
  exit 1
fi

# Hard refusal: never run against the staging or production projects. The
# fixtures TRUNCATE pledge tables; only local or disposable preview-branch
# databases are legal targets. (Staging ref nlwezarmekvpiyifvudk, prod ref
# dicjduxihmitmrniptqe — matched anywhere in the connection string, which
# covers both direct and pooler hostnames.)
case "$DB_URL" in
  *nlwezarmekvpiyifvudk*|*dicjduxihmitmrniptqe*)
    echo "REFUSED: PGTAP_DB_URL points at staging or production. pgTAP fixtures TRUNCATE tables." >&2
    exit 1
    ;;
esac

psql "$DB_URL" -q -c "CREATE EXTENSION IF NOT EXISTS pgtap;" >/dev/null

TARGET="${1:-supabase/tests/database}"

# Resolve TARGET to a newline-separated list of files
FILES=""
if [ -d "$TARGET" ]; then
  FILES="$(find "$TARGET" -type f -name '*.test.sql' | sort)"
elif [ -f "$TARGET" ]; then
  FILES="$TARGET"
else
  set +e
  EXPANDED=$(ls -1 $TARGET 2>/dev/null)
  set -e
  if [ -n "$EXPANDED" ]; then
    FILES="$EXPANDED"
  else
    DIR=$(dirname "$TARGET")
    PATTERN=$(basename "$TARGET")
    if [ -d "$DIR" ]; then
      FILES="$(find "$DIR" -maxdepth 1 -type f -name "$PATTERN" | sort)"
    fi
  fi
fi

if [ -z "$FILES" ]; then
  echo "No test files matched: $TARGET" >&2
  exit 1
fi

# Avoid the pipe-subshell trap from "echo $FILES | while ...":
# FAIL=1 set inside the while loop wouldn't propagate to the parent shell.
# Use process substitution via /dev/stdin and a here-string.
FAIL=0
TOTAL_NOT_OK=0
TOTAL_FILES=0
while IFS= read -r f; do
  [ -z "$f" ] && continue
  TOTAL_FILES=$((TOTAL_FILES + 1))
  echo "==> $f"

  # Capture full output. psql with ON_ERROR_STOP=1 returns non-zero on SQL
  # errors, but pgTAP `not ok` is reported via normal SELECT output — psql
  # itself returns 0 even when assertions fail. We must parse output for
  # `not ok` and `# Looks like you failed` lines.
  OUTPUT=$(psql "$DB_URL" -v ON_ERROR_STOP=1 -f "$f" 2>&1)
  PSQL_RC=$?

  echo "$OUTPUT"

  if [ "$PSQL_RC" -ne 0 ]; then
    echo "==> SQL ERROR in $f (psql exit $PSQL_RC)" >&2
    FAIL=1
    continue
  fi

  # Count "not ok" lines and the pgTAP summary line.
  NOT_OK=$(echo "$OUTPUT" | grep -cE '^[[:space:]]*not ok ' || true)
  if [ "$NOT_OK" -gt 0 ]; then
    echo "==> $f failed $NOT_OK pgTAP assertion(s)" >&2
    FAIL=1
    TOTAL_NOT_OK=$((TOTAL_NOT_OK + NOT_OK))
  fi
done <<EOF
$FILES
EOF

if [ "$FAIL" -ne 0 ]; then
  echo "" >&2
  echo "==> FAIL: $TOTAL_NOT_OK assertion(s) failed across $TOTAL_FILES file(s)" >&2
  exit 1
fi

echo ""
echo "==> OK: all assertions passed across $TOTAL_FILES file(s)"
exit 0
