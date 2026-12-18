#!/bin/bash
# usage: gates.sh <wt>   (run after committing)
cd "$1" || exit 1
echo "dropped-lines:"; comm -13 <(git diff --name-only origin/main...HEAD | sort) <(git diff --name-only origin/main HEAD | sort); echo "(end dropped)"
for g in check-module-size check-source-text-assertions check-jsx-a11y check-i18n-literals check-ro-coverage; do node scripts/$g.mjs >/tmp/g-$$.log 2>&1; echo "$g=$? $(tail -1 /tmp/g-$$.log | cut -c1-160)"; done
node scripts/check-changeset-required.mjs --base origin/main > /tmp/g-$$.log 2>&1; echo "changeset=$? $(tail -1 /tmp/g-$$.log)"
node --test scripts/check-unused-locals-baseline.test.mjs 2>&1 | grep -E '^# (pass|fail)' | tr '\n' ' '; echo
(cd apps/viewer && pnpm typecheck > /tmp/tc-$$.log 2>&1; echo "typecheck=$?"; grep -E 'error TS' /tmp/tc-$$.log | head)
