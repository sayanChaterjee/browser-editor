#!/usr/bin/env bash
# End-to-end smoke test against the API gateway.
# Usage: scripts/smoke.sh [gateway_url] [origin]
# Signs up a fresh user, then exercises the starter project (user.registered.v1 event),
# profile -> save -> list -> open, sign-out, the per-email sign-in lockout and, when
# SMOKE_ADMIN_EMAIL is in the stack's ADMIN_EMAILS, a contest (strike -> submit) and
# ban -> unban (including the submission disqualification events).
set -euo pipefail

GATEWAY="${1:-http://localhost:3000}"
ORIGIN="${2:-http://localhost:3005}"
# identity-service's own URL, to check that it refuses callers other than the gateway (skipped if unset)
IDENTITY_URL="${SMOKE_IDENTITY_URL:-}"
ADMIN_EMAIL="${SMOKE_ADMIN_EMAIL:-you@example.com}"
JAR="$(mktemp)"
OLD_JAR="$(mktemp)"
ADMIN_JAR="$(mktemp)"
trap 'rm -f "$JAR" "$OLD_JAR" "$ADMIN_JAR"' EXIT

EMAIL="smoke-$(date +%s)-$RANDOM@example.com"
PASSWORD="Smoke-Test-123!"
PROJECT="smoke-project-$RANDOM"

pass() { printf '  \033[32m✔\033[0m %s\n' "$1"; }
fail() { printf '  \033[31m✘\033[0m %s\n%s\n' "$1" "$2"; exit 1; }

# call <jar> <method> <path> [json-body] -> sets STATUS and BODY
call() {
  local jar="$1" method="$2" path="$3" data="${4:-}"
  local args=(-s -w '\n%{http_code}' -X "$method" -b "$jar" -c "$jar" -H "Origin: $ORIGIN")
  [[ -n "$data" ]] && args+=(-H 'Content-Type: application/json' -d "$data")
  local out
  out="$(curl "${args[@]}" "$GATEWAY$path")"
  STATUS="${out##*$'\n'}"
  BODY="${out%$'\n'*}"
}

# request <name> <method> <path> [json-body] -> as the test user, fails on non-2xx
request() {
  call "$JAR" "$2" "$3" "${4:-}"
  [[ "$STATUS" =~ ^2 ]] || fail "$1 ($2 $3 -> $STATUS)" "$BODY"
  pass "$1 ($STATUS)"
}

# expect_status <name> <status> <jar> <method> <path> [json-body]
expect_status() {
  call "$3" "$4" "$5" "${6:-}"
  [[ "$STATUS" == "$2" ]] || fail "$1 ($4 $5 -> $STATUS, expected $2)" "$BODY"
  pass "$1 ($STATUS)"
}

# eventually <name> <jar> <path> <jq-condition>: polls a GET until the condition holds (events are async)
eventually() {
  local deadline=$((SECONDS + 20))
  while :; do
    call "$2" GET "$3"
    if [[ "$STATUS" == 200 ]] && jq -e "$4" <<<"$BODY" >/dev/null 2>&1; then
      pass "$1"
      return
    fi
    (( SECONDS < deadline )) || fail "$1 (GET $3, waited 20s)" "$BODY"
    sleep 1
  done
}

echo "Smoke test: $GATEWAY (origin $ORIGIN)"

request "gateway health" GET /health

request "sign up" POST /api/auth/sign-up/email \
  "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\",\"name\":\"Smoke Test\"}"

request "session" GET /api/auth/get-session
if [[ -n "$IDENTITY_URL" ]]; then
  STATUS="$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" "$IDENTITY_URL/api/auth/get-session")"
  [[ "$STATUS" == 403 ]] || fail "identity-service refuses direct calls ($STATUS)" ""
  pass "identity-service refuses direct calls ($STATUS)"
fi
[[ "$(jq -r '.user.email' <<<"$BODY")" == "$EMAIL" ]] || fail "session user matches" "$BODY"
USER_ID="$(jq -r '.user.id' <<<"$BODY")"

request "profile" GET /api/v1/user/profile

# identity-service publishes user.registered.v1; code-service creates the starter project
eventually "starter project created (event)" "$JAR" /api/v1/code 'map(.name) | index("Welcome") != null'

request "save project" POST /api/v1/code/save \
  "{\"name\":\"$PROJECT\",\"html\":\"<h1>smoke</h1>\",\"css\":\"h1{color:red}\",\"js\":\"console.log(1)\"}"
PROJECT_ID="$(jq -r '._id' <<<"$BODY")"
[[ -n "$PROJECT_ID" && "$PROJECT_ID" != "null" ]] || fail "save returned project id" "$BODY"

expect_status "invalid save is refused" 400 "$JAR" POST /api/v1/code/save '{"html":5}'
jq -e '.message != null and .code == "VALIDATION_ERROR"' <<<"$BODY" >/dev/null || fail "a refusal has its reason and code" "$BODY"

request "list projects" GET /api/v1/code
jq -e --arg id "$PROJECT_ID" 'map(._id) | index($id) != null' <<<"$BODY" >/dev/null \
  || fail "saved project appears in list" "$BODY"

request "open project" GET "/api/v1/code/$PROJECT_ID"
[[ "$(jq -r '.html' <<<"$BODY")" == "<h1>smoke</h1>" ]] || fail "project content matches" "$BODY"

# Regression: edits saved after the project was cached must be visible immediately,
# before the flusher writes them to MongoDB.
request "save new edit" POST /api/v1/code/save \
  "{\"name\":\"$PROJECT\",\"html\":\"<h1>edited</h1>\",\"css\":\"\",\"js\":\"\"}"
[[ "$(jq -r '._id' <<<"$BODY")" == "$PROJECT_ID" ]] || fail "second save reuses project id" "$BODY"

request "open project after edit" GET "/api/v1/code/$PROJECT_ID"
[[ "$(jq -r '.html' <<<"$BODY")" == "<h1>edited</h1>" ]] || fail "open returns latest edit" "$BODY"

request "list after edit" GET /api/v1/code
jq -e --arg id "$PROJECT_ID" '.[] | select(._id == $id) | .html == "<h1>edited</h1>"' <<<"$BODY" >/dev/null \
  || fail "list returns latest edit" "$BODY"

# Sign-out must take effect immediately, although the gateway had cached the session:
# a copy of the old cookie is rejected on the next request.
cp "$JAR" "$OLD_JAR"
request "sign out" POST /api/auth/sign-out '{}'
expect_status "old cookie rejected after sign-out" 401 "$OLD_JAR" GET /api/v1/user/profile
request "sign in again" POST /api/auth/sign-in/email "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}"

# Per-email lockout (identity-service): after LOGIN_MAX_FAILURES wrong passwords the address is
# refused before the password is checked. Uses an unregistered address so other checks aren't
# affected; docker compose sets the limit to 3.
LOCKED_EMAIL="locked-$EMAIL"
for ((i = 1; i <= ${SMOKE_LOGIN_MAX_FAILURES:-3}; i++)); do
  expect_status "wrong password $i" 401 "$OLD_JAR" POST /api/auth/sign-in/email \
    "{\"email\":\"$LOCKED_EMAIL\",\"password\":\"wrong-$i\"}"
done
expect_status "address locked after repeated failures" 429 "$OLD_JAR" POST /api/auth/sign-in/email \
  "{\"email\":\"$LOCKED_EMAIL\",\"password\":\"wrong\"}"

# Ban: needs an admin, i.e. SMOKE_ADMIN_EMAIL listed in ADMIN_EMAILS (CI uses the .env.example values)
ADMIN_BODY="{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$PASSWORD\",\"name\":\"Smoke Admin\"}"
call "$ADMIN_JAR" POST /api/auth/sign-in/email "$ADMIN_BODY"
[[ "$STATUS" =~ ^2 ]] || call "$ADMIN_JAR" POST /api/auth/sign-up/email "$ADMIN_BODY"
call "$ADMIN_JAR" GET /api/v1/user/profile
ADMIN_ID="$(jq -r '.id' <<<"$BODY")"
if [[ "$STATUS" == 200 && "$(jq -r '.isAdmin' <<<"$BODY")" == "true" ]]; then
  # Contest (contest-service): the admin opens one, the user gets a strike and submits
  # Contests run on their schedule: this one started a minute ago and runs for an hour
  START="$(date -u -d '-1 minute' +%Y-%m-%dT%H:%M:%SZ)"
  END="$(date -u -d '+1 hour' +%Y-%m-%dT%H:%M:%SZ)"
  expect_status "admin creates contest" 201 "$ADMIN_JAR" POST /api/v1/contest \
    "{\"title\":\"Smoke contest\",\"startTime\":\"$START\",\"endTime\":\"$END\",\"html\":\"<h1>target</h1>\",\"rules\":\"One page only\"}"
  CONTEST_ID="$(jq -r '._id' <<<"$BODY")"
  expect_status "admin activates contest" 200 "$ADMIN_JAR" PATCH "/api/v1/contest/$CONTEST_ID/status" '{"status":"active"}'
  request "active contest" GET /api/v1/contest/active
  [[ "$(jq -r '._id' <<<"$BODY")" == "$CONTEST_ID" ]] || fail "active contest is ours" "$BODY"
  jq -e 'has("html") | not' <<<"$BODY" >/dev/null || fail "the target isn't given to non-participants" "$BODY"

  # The contest room: join, see the count, get the question (only once live)
  expect_status "question before joining" 403 "$JAR" GET "/api/v1/contest/$CONTEST_ID/question"
  request "join the room" POST "/api/v1/contest/$CONTEST_ID/join"
  jq -e '.contest.phase == "live" and .participants >= 1 and .me != null and .contest.rules == "One page only"' <<<"$BODY" >/dev/null \
    || fail "room shows the live contest, its rules and me in it" "$BODY"
  request "question" GET "/api/v1/contest/$CONTEST_ID/question"
  [[ "$(jq -r '.html' <<<"$BODY")" == "<h1>target</h1>" ]] || fail "question is the target" "$BODY"
  request "contests list" GET /api/v1/contest/list
  jq -e --arg c "$CONTEST_ID" '[.live[]._id] | index($c) != null' <<<"$BODY" >/dev/null \
    || fail "the list shows it as live" "$BODY"

  request "link the contest project" PUT "/api/v1/contest/$CONTEST_ID/project" "{\"projectId\":\"$PROJECT_ID\"}"
  request "strike" POST "/api/v1/contest/strikes/$PROJECT_ID"
  [[ "$(jq -r '.warningCount' <<<"$BODY")" == 1 ]] || fail "strike count is 1" "$BODY"
  # strike.recorded.v1 -> code-service copies the count onto the project
  eventually "project shows the strike (event)" "$JAR" "/api/v1/code/$PROJECT_ID" '.warningCount == 1'

  request "contest heartbeat" POST "/api/v1/contest/activity/$PROJECT_ID" \
    '{"typedChars":120,"pastedChars":0,"pasteCount":0,"largestPaste":0,"startChars":40}'
  request "profile before ban (session cached)" GET /api/v1/user/profile
  request "submit project" POST /api/v1/contest/submissions \
    "{\"contestId\":\"$CONTEST_ID\",\"projectId\":\"$PROJECT_ID\",\"html\":\"<h1>final</h1>\",\"css\":\"\",\"js\":\"\"}"
  jq -e --arg c "$CONTEST_ID" '.warningCount == 1 and .contestId == $c' <<<"$BODY" >/dev/null \
    || fail "submission records strikes and contest" "$BODY"
  SUBMISSION_ID="$(jq -r '._id' <<<"$BODY")"
  jq -e 'has("signals") or has("flags") | not' <<<"$BODY" >/dev/null \
    || fail "review evidence isn't sent to the contestant" "$BODY"
  # A retry (or a second tab) gets the same entry back; it can't be replaced
  expect_status "submitting again keeps the first entry" 200 "$JAR" POST /api/v1/contest/submissions \
    "{\"contestId\":\"$CONTEST_ID\",\"projectId\":\"$PROJECT_ID\",\"html\":\"<h1>changed</h1>\"}"
  [[ "$(jq -r '._id + .html' <<<"$BODY")" == "$SUBMISSION_ID<h1>final</h1>" ]] || fail "first entry kept" "$BODY"
  # The entry list: admins only, with names from the signed token and no code; also as CSV
  expect_status "entry list is for admins" 403 "$JAR" GET "/api/v1/contest/$CONTEST_ID/entries"
  expect_status "admin lists the entries" 200 "$ADMIN_JAR" GET "/api/v1/contest/$CONTEST_ID/entries"
  jq -e --arg s "$SUBMISSION_ID" --arg e "$EMAIL" \
    '.entries | length == 1 and .[0].submissionId == $s and .[0].email == $e and .[0].strikes == 1 and (.[0] | has("html") | not)' \
    <<<"$BODY" >/dev/null || fail "the list has the entry" "$BODY"
  expect_status "admin opens an entry" 200 "$ADMIN_JAR" GET "/api/v1/contest/$CONTEST_ID/entries/$SUBMISSION_ID"
  [[ "$(jq -r '.html' <<<"$BODY")" == "<h1>final</h1>" ]] || fail "the entry has its code" "$BODY"
  expect_status "admin exports the entries" 200 "$ADMIN_JAR" GET "/api/v1/contest/$CONTEST_ID/entries.csv"
  grep -q "$EMAIL,submitted," <<<"$BODY" || fail "the CSV has the entry" "$BODY"
  expect_status "a live contest can't be deleted" 409 "$ADMIN_JAR" DELETE "/api/v1/contest/$CONTEST_ID"
  # Grading: over now (moved into the past); the admin sets a rubric, scores and publishes
  expect_status "grading waits for the end" 409 "$ADMIN_JAR" GET "/api/v1/contest/$CONTEST_ID/judging"
  expect_status "contest moved into the past" 200 "$ADMIN_JAR" PUT "/api/v1/contest/$CONTEST_ID" \
    "{\"title\":\"Smoke contest\",\"startTime\":\"$(date -u -d '-1 hour' +%Y-%m-%dT%H:%M:%SZ)\",\"endTime\":\"$(date -u -d '-10 minutes' +%Y-%m-%dT%H:%M:%SZ)\",\"html\":\"<h1>target</h1>\"}"
  expect_status "admin sets the rubric" 200 "$ADMIN_JAR" PUT "/api/v1/contest/$CONTEST_ID/grading" \
    '{"rubric":[{"title":"Layout","maxPoints":10}],"judges":[],"judgesPerEntry":1}'
  expect_status "only judges see the grading screen" 403 "$JAR" GET "/api/v1/contest/$CONTEST_ID/judging"
  expect_status "results need every entry graded" 409 "$ADMIN_JAR" PUT "/api/v1/contest/$CONTEST_ID/results" '{"published":true}'
  expect_status "admin scores the entry" 200 "$ADMIN_JAR" PUT "/api/v1/contest/$CONTEST_ID/judging/$SUBMISSION_ID" \
    '{"points":[8.5],"comment":"Nice"}'
  expect_status "results are hidden until published" 404 "$JAR" GET "/api/v1/contest/$CONTEST_ID/results"
  expect_status "admin publishes the results" 200 "$ADMIN_JAR" PUT "/api/v1/contest/$CONTEST_ID/results" '{"published":true}'
  request "participant sees the results" GET "/api/v1/contest/$CONTEST_ID/results"
  jq -e '.mine.rank == 1 and .mine.score == 8.5 and .mine.comments == ["Nice"] and (.leaderboard | length == 1)' <<<"$BODY" >/dev/null \
    || fail "results have the rank, score and comment" "$BODY"
  # Roles: promoting gives admin rights at the user's next request (role in the signed token);
  # demoting takes them away again
  expect_status "user is not an admin" 403 "$JAR" GET /api/v1/user/all
  expect_status "admin promotes user" 200 "$ADMIN_JAR" POST "/api/v1/user/admin/$USER_ID/role" '{"role":"admin"}'
  expect_status "promoted user reaches admin routes" 200 "$JAR" GET /api/v1/user/all
  expect_status "promoted user reaches contest admin routes" 200 "$JAR" GET "/api/v1/contest/admin/submissions/$USER_ID"
  expect_status "admin demotes user" 200 "$ADMIN_JAR" POST "/api/v1/user/admin/$USER_ID/role" '{"role":"user"}'
  expect_status "demoted user is refused again" 403 "$JAR" GET /api/v1/user/all
  expect_status "owner's role can't be changed" 400 "$ADMIN_JAR" POST "/api/v1/user/admin/$ADMIN_ID/role" '{"role":"user"}'
  expect_status "admin bans user" 200 "$ADMIN_JAR" POST "/api/v1/user/admin/$USER_ID/ban"
  expect_status "banned user's next request rejected" 401 "$JAR" GET /api/v1/user/profile
  expect_status "banned user cannot sign in" 403 "$JAR" POST /api/auth/sign-in/email \
    "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}"
  eventually "submission disqualified (event)" "$ADMIN_JAR" "/api/v1/contest/admin/submissions/$USER_ID" \
    'length > 0 and all(.disqualified == true)'
  expect_status "admin unbans user" 200 "$ADMIN_JAR" POST "/api/v1/user/admin/$USER_ID/unban"
  request "sign in after unban" POST /api/auth/sign-in/email "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}"
  request "profile after unban" GET /api/v1/user/profile
  eventually "submission reinstated (event)" "$ADMIN_JAR" "/api/v1/contest/admin/submissions/$USER_ID" \
    'length > 0 and all(.disqualified == false)'
  expect_status "admin deletes contest" 200 "$ADMIN_JAR" DELETE "/api/v1/contest/$CONTEST_ID"
  expect_status "deleted contest's entries are gone" 200 "$ADMIN_JAR" GET "/api/v1/contest/admin/submissions/$USER_ID"
  [[ "$(jq 'length' <<<"$BODY")" == 0 ]] || fail "deleting a contest deletes its entries" "$BODY"
else
  printf '  - ban checks skipped: %s is not an admin (add it to ADMIN_EMAILS)\n' "$ADMIN_EMAIL"
fi

echo "All smoke checks passed ($EMAIL)"
