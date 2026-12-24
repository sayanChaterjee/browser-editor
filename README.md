# FrameRush

A browser-based HTML/CSS/JS editor with a live preview and timed coding contests, graded by
judges against a rubric. It is built as a small microservice system: an API gateway, three
services with their own databases, Kafka events between them, and Redis for sessions and
write-behind saves.

**Live:** https://browser-editor-cyan.vercel.app (Render free tier: the first request after
idle can take ~30–60 s while services wake up).

| Home page | Editor |
|---|---|
| ![Home page: the headline above an example contest, your page next to the target](docs/screenshots/landing.png) | ![Editor: HTML on the left, the live preview on the right](docs/screenshots/editor.png) |
| **Grading a contest** | **Contest entries (admin)** |
| ![Grading: an entry next to the target, with the rubric beside them](docs/screenshots/grading.png) | ![Entries: each student's rank, score, time and strikes](docs/screenshots/admin.png) |

The screenshots use sample data. Packages, databases and the repository keep the project's
earlier names (`ceditor`, `browser-editor`).

## Architecture

```mermaid
flowchart LR
    Browser -->|same-origin /api/*| BFF[Next.js on Vercel<br/>/api proxy]
    BFF -->|shared secret + client IP| GW[api-gateway]
    GW -->|/api/auth, /api/v1/user| ID[identity-service]
    GW -->|/api/v1/code| CODE[code-service]
    GW -->|/api/v1/contest| CON[contest-service]
    GW <-->|rate limits, session cache| R[(Redis)]
    CODE <-->|write-behind buffer, caches| R
    ID --> DB1[(ceditor_auth)]
    CODE --> DB2[(ceditor_code)]
    CON --> DB3[(ceditor_contest)]
    ID -- identity.user-events --> K{{Kafka}}
    CON -- contest.events --> K
    K --> CODE
    K --> CON
```

| Service | Owns | Database | Publishes | Consumes |
|---|---|---|---|---|
| **api-gateway** | Routing, auth check, rate limits, circuit breakers | (Redis only) | | |
| **identity-service** | Sign-up/sign-in (Better Auth, email + Google), sessions, profiles, bans | `ceditor_auth` | `user.registered.v1`, `user.banned.v1`, `user.unbanned.v1` | |
| **code-service** | Projects, saves (Redis write-behind), previews, starter projects | `ceditor_code` | | `user.registered.v1`, `strike.recorded.v1` |
| **contest-service** | Contests, submissions, anti-cheat strikes, disqualification, grading and results | `ceditor_contest` | `strike.recorded.v1`, `submission.created.v1` | `user.banned.v1`, `user.unbanned.v1` |

Shared code lives in an npm-workspaces monorepo: `packages/common` (config validation,
logging with correlation IDs, Redis/Kafka clients with background retry, health checks,
Prometheus metrics, graceful shutdown, session cache, event publishing/consuming) and
`packages/contracts` (versioned zod schemas for every event).

### A request, end to end

1. The browser calls `/api/v1/code/save` on its own origin. The Next.js proxy forwards it to the
   gateway with a shared secret that vouches for the client IP (used for per-IP rate limits).
2. The gateway validates the session cookie: from its Redis session cache (~5 ms p95), or on a
   miss by asking identity-service, which checks MongoDB. It then applies the per-user rate
   limit and forwards the request with a 60-second token naming the user, signed (Ed25519) for
   that one service, plus an internal secret that only the gateway has. Services verify the
   token with the gateway's public key and ignore any plain `x-user-*` headers.
3. code-service writes the edit to a Redis buffer and returns. A flusher writes buffered
   projects to MongoDB every minute; reads overlay the buffer, so users always see their
   latest edit.

### Events

Services save each event in the same MongoDB transaction as the change it describes
(transactional outbox), and a relay sends saved events to Kafka.
Consumers skip already-handled event IDs, so redelivered events are harmless, and send
malformed or repeatedly failing messages to a shared `dead-letter` topic. Messages are keyed
by user ID, so each user's events stay in order. Logs carry the originating request's
correlation ID across services.

| Event | When | Effect |
|---|---|---|
| `user.registered.v1` | Account created | code-service creates a "Welcome" starter project |
| `user.banned.v1` / `user.unbanned.v1` | Admin bans/unbans | contest-service disqualifies / reinstates the user's submissions |
| `strike.recorded.v1` | Anti-cheat strike | code-service mirrors the count on the project |
| `submission.created.v1` | Contest submission | (no consumer yet) |

## Design decisions

The HTTP endpoints and the error format are in [docs/api.md](docs/api.md).

One-page records in [docs/adr](docs/adr), each with the alternatives and trade-offs:

1. [Monorepo with shared packages](docs/adr/0001-monorepo-shared-packages.md)
2. [Server-side sessions, gateway cache, explicit revocation](docs/adr/0002-sessions-gateway-cache.md)
3. [Events published after commit](docs/adr/0003-events-publish-after-commit.md) (superseded by 14)
4. [One topic per publishing service, shared dead-letter topic](docs/adr/0004-topic-per-service.md)
5. [Contests split into their own service](docs/adr/0005-contest-service-split.md)
6. [Write-behind saves](docs/adr/0006-write-behind-saves.md)
7. [A database per service](docs/adr/0007-database-per-service.md)
8. [Signed user tokens from the gateway to the services](docs/adr/0008-signed-user-tokens.md)
9. [Rate limits and sign-in lockout keep working without Redis](docs/adr/0009-limits-without-redis.md)
10. [Nonce-based CSP, with previews in a frame page of their own](docs/adr/0010-strict-csp-preview-frame.md)
11. [Contest integrity from signals the server keeps](docs/adr/0011-contest-signals.md)
12. [Scheduled contests with rooms](docs/adr/0012-scheduled-contests-and-rooms.md)
13. [Roles in the signed user token](docs/adr/0013-roles-in-the-user-token.md)
14. [Transactional outbox](docs/adr/0014-transactional-outbox.md)
15. [Contest replay for admins](docs/adr/0015-contest-replay.md)
16. [Manual grading and published results](docs/adr/0016-manual-grading.md)

## Results

Every change was load-tested with k6 against the local stack, each app container capped at
0.5 CPU / 512 MB. Details per run in [loadtest/results](loadtest/results).

| | v0 (start) | v5 (final) |
|---|---|---|
| Editor: failed requests | 4.13% | **0%** |
| Editor: p95 (profile / list / open) | 1.88 s / 1.71 s / 1.87 s | **35 ms / 33 ms / 33 ms** |
| Editor: throughput | 24 req/s | **44.4 req/s** |
| Contest autosave: p50 / p95 | 100 ms / 1.78 s | **13 ms / ~195 ms** |
| MongoDB queries during a 5-min contest | 2,916 | **302** |
| Gateway | 2 crashes (memory leak) | 0 restarts |

The biggest steps:
- **v0 → v1:** fixed the gateway memory leak and stale caches.
- **v2 → v3:** the gateway session cache cut gateway p95 from 224 ms to 34 ms. Its first
  version caused a cache stampede, which was then fixed.

**Failure test** ([loadtest/results/chaos.md](loadtest/results/chaos.md), last run 25 December
2026): Kafka, contest-service, identity-service and Redis taken down one at a time under load.

| Outage | Effect |
|---|---|
| Kafka | No impact on users; events are delivered after it returns |
| contest-service | Only contest calls fail, quickly; editing and saving are unaffected. After a restart they keep failing for up to 10 s, until the circuit breaker tries again |
| identity-service | Signed-in users keep working on cached sessions |
| Redis | No errors: reads and saves fall back to MongoDB, sessions to the gateway's memory. The first run showed code-service hanging, with 98–100% errors |

## Running locally

Everything except the frontend runs in Docker (MongoDB, Redis, Kafka and the four services).

```bash
cp .env.example .env    # shared secrets for docker compose
for s in api-gateway identity-service code-service contest-service; do cp $s/.env.example $s/.env; done
cp frontend/.env.example frontend/.env.local
# set BETTER_AUTH_SECRET and INTERNAL_GATEWAY_SECRET (openssl rand -base64 32) in .env
# (.env.example has a local user-token key pair; npm run keys:user-token makes a new one)

docker compose up -d --build --wait
scripts/smoke.sh        # end-to-end check through the gateway

cd frontend && npm install && npm run dev   # http://localhost:3005
```

- **Admin features:** put your email in `ADMIN_EMAILS` (root `.env`).
- **Google sign-in:** add `http://localhost:3005/api/auth/callback/google` as a redirect URI.
- **Optional UIs:** `docker compose --profile tools up -d` starts Redis Insight (:5540) and Kafka UI (:8080).

## Testing

```bash
npm run format        # Prettier, the frontend included; CI checks it
npm run lint && npm run typecheck
REDIS_TEST_URL=redis://localhost:6379/15 MONGO_TEST_URL=mongodb://localhost:27017/test npm test
scripts/smoke.sh
```

- **Backend tests (168):** the shared packages and contracts. Gateway: client-IP trust, the
  session cache, revocation and fallbacks, routing, rate limits and the circuit breaker. code-service: what every project
  route answers, the save path, including the mid-flush race and Redis outages, and event idempotency. contest-service: strikes,
  submissions (one per participant, and those the server submits itself), disqualification, the
  admins' entry list and its CSV export, grading, ranking, published results
  and deletion. They run against real Redis and MongoDB, which CI provides.
- **Frontend tests (59):** `cd frontend && npm test`. Entering and submitting a contest with its
  retries, strikes and full screen, autosave, and which copy of a project opens.
- **Smoke test (65 checks):** sign-up, identity-service refusing direct calls, the starter project event, saving and reading, sign-out,
  a contest (strike → submit → entry list and CSV → score → results), and ban → disqualification → unban.
- **CI** (GitHub Actions) runs all of the above on every PR, plus the frontend's lint, types and build.

## Observability

Every service exposes Prometheus metrics at `/metrics`. The endpoint needs
`Authorization: Bearer $METRICS_TOKEN` and is disabled when that is unset, as in production.
Metrics include:
- HTTP latency per route and Node.js runtime metrics
- dependency status
- session-check time by source, and the session-cache hit ratio
- rate-limit rejections
- write-behind backlog and the flusher
- events published and consumed by outcome
- Redis fallbacks

```bash
docker compose --profile observability up -d   # Grafana :3010 (dashboard "CEditor services"), Prometheus :9090
```

Load and failure tests: [loadtest/README.md](loadtest/README.md), `loadtest/chaos.sh`.

## Deployment

| Part | Where |
|---|---|
| Frontend + `/api` proxy | Vercel |
| Gateway and services | Render (Docker, Blueprint in `render.yaml`) |
| MongoDB | Atlas (one cluster, a database per service) |
| Redis | Upstash |
| Kafka | Aiven, client-certificate TLS (certificates are Render secret files) |

Secrets are set in the Render and Vercel dashboards, never in the repo.
`INTERNAL_GATEWAY_SECRET` comes only from the shared Render environment group: a service-level
copy overrides it and the gateway's requests get 403s.
`USER_TOKEN_PRIVATE_KEY` is set on the gateway only; its public half (`USER_TOKEN_PUBLIC_KEY`)
is in the shared group in `render.yaml`, and the gateway won't start if the two don't match.

## Known limitations

- **`user.registered.v1` isn't atomic with the user's creation:** Better Auth inserts the
  user outside our transaction, so the event is saved to the outbox right after. Every other
  event commits with its change. See ADR 0014.
- **Without Redis, the gateway caches sessions in its own memory** for 30 s at most, so
  most requests still skip identity-service. A ban made during the outage takes effect within
  those 30 s (identity-service can only clear Redis); sign-out is immediate.
- **Cold starts.** Render's free tier sleeps idle services, and Kafka consumers sleep with them,
  so the first request can take up to a minute and events wait until the service wakes. The
  landing, login and register pages call the gateway's `/api/wake`, which starts every service
  (at most one ping each per minute), so start-up overlaps with signing in; signed-in page loads
  do the same from the Next.js middleware, and contest rooms keep every service awake while
  people wait. Until every service answers `/api/status`, pages that need them stay behind a
  "Starting FrameRush" screen (the home page shows a notice instead), and admins can warm the
  servers up before a contest. Practice opens from the browser's local copy while the services start (without
  one it shows a loading screen, and waits up to a minute for a new user's starter project).
- **Render's edge sometimes turns requests away:** Cloudflare challenges Vercel → Render requests
  (shared Vercel server addresses), and Render answers `429 hibernate-rate-limited` while a
  free service wakes. The `/api` proxy retries both, then the app retries for about a minute
  behind "Server busy, retrying…". A custom domain with the browser calling the gateway
  directly would remove the Vercel hop.
- **Without Redis, rate limits are counted per gateway instance** (in memory) rather than
  shared, and an alert fires. See ADR 0009.
- **Contest anti-cheat is evidence, not proof.** The browser deterrents can be switched off with
  devtools; what holds up is server-side: heartbeats, typed vs pasted counts, code that wasn't
  typed, and similarity to other entries and the target. Flags go to an admin to decide, with a
  replay of how the code grew (code size every 15 s, the code itself about once a minute).
  See ADR 0011 and 0015.
- **Sign-in is Google only in production.** Username/password (never verified) is off unless
  identity-service's `EMAIL_PASSWORD_AUTH` is set, as docker compose does for local development
  and the smoke and load tests. The accounts made with it were removed by
  `identity-service/src/scripts/delete-password-accounts.ts` (dry run by default).
- **Contests haven't been load-tested on the real hosting.** The k6 runs above predate rooms,
  heartbeats and submissions. If a browser never submits, the server submits the last saved code,
  which can be up to a minute old. See ADR 0012.
- **Two roles only** (user, admin); judges are chosen per contest (ADR 0016). Admins are promoted in the app; the owners in
  identity-service's `ADMIN_EMAILS` are always admins. See ADR 0013.

## Repository layout

```
api-gateway/        routing, session check, rate limits, circuit breakers
identity-service/   Better Auth, profiles, bans; migration scripts in src/scripts
code-service/       projects, write-behind saves, flusher, event handlers
contest-service/    contests, submissions, strikes; migration and cleanup scripts in src/scripts
packages/common     shared infrastructure (see above)
packages/contracts  event schemas and topics
frontend/           Next.js app (Vercel); see frontend/README.md
loadtest/           k6 scenarios, failure test, results per version
observability/      Prometheus and Grafana (local)
docs/adr/           architecture decision records
docs/api.md         the HTTP endpoints
scripts/smoke.sh    end-to-end smoke test
```
