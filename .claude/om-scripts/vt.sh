#!/bin/bash
# usage: vt.sh <wt> <regex>
cd "$1/apps/viewer" && TEST_PATTERN="$2" pnpm test > /tmp/vt-$(basename $1).log 2>&1; rc=$?
echo "test rc=$rc"; grep -E '^# (tests|pass|fail)' /tmp/vt-$(basename $1).log; grep -E '^not ok' /tmp/vt-$(basename $1).log | head
