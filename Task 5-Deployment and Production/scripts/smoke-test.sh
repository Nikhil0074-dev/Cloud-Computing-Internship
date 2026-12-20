#!/usr/bin/env bash
# Smoke test: quick checks that a deployed instance is really working.
# Usage: scripts/smoke-test.sh <base-url> [expected-environment] [expected-version]
set -uo pipefail

BASE="${1:?usage: smoke-test.sh <base-url> [expected-env] [expected-version]}"
EXPECT_ENV="${2:-}"
EXPECT_VERSION="${3:-}"
FAILS=0

pass() { echo "  PASS  $1"; }
fail() { echo "  FAIL  $1"; FAILS=$((FAILS + 1)); }

echo "Smoke test against $BASE"

# 1. Liveness
code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/health")
[ "$code" = "200" ] && pass "GET /health -> 200" || fail "GET /health -> $code"

# 2. Readiness (data directory writable)
code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/ready")
[ "$code" = "200" ] && pass "GET /ready -> 200" || fail "GET /ready -> $code"

# 3. Correct environment and version were deployed
info=$(curl -s "$BASE/version")
if [ -n "$EXPECT_ENV" ]; then
  echo "$info" | grep -q "\"environment\":\"$EXPECT_ENV\"" && pass "environment is $EXPECT_ENV" || fail "environment is not $EXPECT_ENV ($info)"
fi
if [ -n "$EXPECT_VERSION" ]; then
  echo "$info" | grep -q "\"version\":\"$EXPECT_VERSION\"" && pass "version is $EXPECT_VERSION" || fail "version is not $EXPECT_VERSION ($info)"
fi

# 4. Front end is served
code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/")
[ "$code" = "200" ] && pass "GET / (front end) -> 200" || fail "GET / -> $code"

# 5. Full API round trip: create -> read -> delete
resp=$(curl -s -X POST "$BASE/api/tasks" -H 'Content-Type: application/json' -d '{"title":"smoke-test task"}')
id=$(echo "$resp" | sed -n 's/.*"id":"\([^"]*\)".*/\1/p')
if [ -n "$id" ]; then
  pass "POST /api/tasks created $id"
  curl -s "$BASE/api/tasks" | grep -q "$id" && pass "GET /api/tasks lists the new task" || fail "new task missing from list"
  code=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE "$BASE/api/tasks/$id")
  [ "$code" = "204" ] && pass "DELETE /api/tasks/$id -> 204" || fail "DELETE -> $code"
else
  fail "POST /api/tasks did not return an id ($resp)"
fi

# 6. Security headers
headers=$(curl -s -D - -o /dev/null "$BASE/health")
echo "$headers" | grep -qi '^x-content-type-options: nosniff' && pass "X-Content-Type-Options present" || fail "X-Content-Type-Options missing"
echo "$headers" | grep -qi '^content-security-policy:' && pass "Content-Security-Policy present" || fail "Content-Security-Policy missing"
echo "$headers" | grep -qi '^x-powered-by:' && fail "X-Powered-By is exposed" || pass "X-Powered-By hidden"

echo
if [ "$FAILS" -eq 0 ]; then echo "RESULT: ALL CHECKS PASSED"; exit 0; fi
echo "RESULT: $FAILS CHECK(S) FAILED"; exit 1
