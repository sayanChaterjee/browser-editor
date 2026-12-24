# Failure test: dependencies taken down under load

`loadtest/chaos.sh` runs both scenarios at once (50 users opening the editor, 100 users
autosaving every 10 s), with the usual 0.5 CPU / 512 MB caps. It then takes one dependency
down for 45 s at a time, with 45 s of recovery in between. Errors and p95 per phase come from
the k6 output (`loadtest/chaos_report.py`), so they are what users experienced.

## Summary

Last run on 25 December 2026, with the current code: the in-memory session fallback (added
31 October) and the circuit breaker change (16 December) are both in it. The first runs, on
25 October, had neither.

| Outage | Users saw | Recovery |
|---|---|---|
| **Kafka** | No impact: 0 errors on every endpoint; sign-up works | An event published during the outage was delivered 35 s after Kafka restarted (broker start-up and consumer rejoin); nothing lost |
| **contest-service** | Only the contest endpoint fails, with a fast 503 from the circuit breaker; editing and saving unaffected | Errors stop 9 s after restart (see below) |
| **identity-service** | Projects, opening and saving keep working (0 errors): the gateway's session cache keeps signed-in users going. Only the profile endpoint (served by identity-service) fails, fast | Errors stop 14 s after restart (see below) |
| **Redis** | **No errors** on any endpoint. Reads and saves go to MongoDB, sessions come from the gateway's memory; saves p95 1.2 s | No errors after restart |

## Redis: found, fixed, re-measured

The first run showed a Redis outage taking code-service down entirely. Its Redis client used the
library defaults: each command waited through ~20 reconnect attempts. Requests hung for 10–40 s,
tied up every user's slot and slowed even unrelated endpoints.

Fixes (Session 6):

1. **Fail fast:** code-service's client no longer queues commands while disconnected (the
   gateway's already didn't).
2. **Reads fall back to MongoDB:** the project list and project reads skip the cache.
3. **Saves write through to MongoDB:** `/save` and `/sync` write directly while Redis is down.
   Projects carry `contentUpdatedAt`, so when Redis returns, its older buffers are never flushed
   over newer content or shown on reads. Stale copies of written-through projects are dropped on
   reconnect. Covered by tests in `code-service/src/routes/writeBehind.test.ts`.

| Endpoint during a 45 s Redis outage | First run (Oct): failed / p95 | After the fix (Oct): failed / p95 | Now, with the session fallback (Dec): failed / p95 |
|---|---|---|---|
| save | 100% / 41.8 s | 9.9% / 3.0 s | **0% / 1.2 s** |
| projects (list) | 98% / 10.8 s | 0.8% / 0.7 s | **0% / 154 ms** |
| project (open) | 98% / 33.1 s | 0.3% / 0.7 s | **0% / 140 ms** |
| profile | 0% / 2.4 s | 1.0% / 3.7 s | **0% / 768 ms** |
| Requests served per endpoint | ~51 | ~400 (baseline ~640) | **~620** (baseline ~630) |

The errors left after the October fix were 503s from the gateway: without Redis it had lost its
session cache, so every request went back to identity-service, which couldn't keep up at its
0.5 CPU cap. Since 31 October each gateway instance keeps sessions in its own memory for up to
30 s while Redis is down (`api-gateway/src/middlewares/memorySessionCache.ts`), and this run
shows those errors gone. The cost, as decided then: other services can't clear that copy, so a
ban made during a Redis outage takes up to 30 s to apply.

## Recovery takes longer since the circuit breaker change

Since 16 December, failed requests to a service count towards the gateway's circuit breaker,
so it opens during an outage and answers with a fast 503 (`Retry-After: 10`). Once it is open,
it lets a request through to the service only every 10 s. So after a restart, calls to that
service keep failing until the next try finds it up: 18% of contest calls and 24% of profile
calls in the "recovered" phases, the last 9 s and 14 s after the restarts. In October, without
this, errors stopped 2-3 s after a restart. Other endpoints aren't affected in either case.
That's the trade-off for failing fast during an outage instead of every request waiting for a
dead service.

## Full results (25 December 2026)

| Phase | Endpoint | Requests | Failed | p95 | Statuses |
|---|---|---|---|---|---|
| Baseline (45s) | contest_active | 633 | 0 (0.0%) | 90 ms | 404×633 |
| Baseline (45s) | profile | 632 | 0 (0.0%) | 82 ms | 200×632 |
| Baseline (45s) | projects | 631 | 0 (0.0%) | 63 ms | 200×631 |
| Baseline (45s) | project | 631 | 0 (0.0%) | 60 ms | 200×631 |
| Baseline (45s) | save | 458 | 0 (0.0%) | 110 ms | 200×458 |
| Kafka down (46s) | contest_active | 643 | 0 (0.0%) | 103 ms | 404×643 |
| Kafka down (46s) | profile | 645 | 0 (0.0%) | 102 ms | 200×645 |
| Kafka down (46s) | projects | 646 | 0 (0.0%) | 90 ms | 200×646 |
| Kafka down (46s) | project | 646 | 0 (0.0%) | 84 ms | 200×646 |
| Kafka down (46s) | save | 482 | 0 (0.0%) | 101 ms | 200×482 |
| Kafka recovered (45s) | contest_active | 636 | 0 (0.0%) | 31 ms | 404×636 |
| Kafka recovered (45s) | profile | 636 | 0 (0.0%) | 26 ms | 200×636 |
| Kafka recovered (45s) | projects | 636 | 0 (0.0%) | 34 ms | 200×636 |
| Kafka recovered (45s) | project | 636 | 0 (0.0%) | 36 ms | 200×636 |
| Kafka recovered (45s) | save | 418 | 0 (0.0%) | 63 ms | 200×418 |
| Redis down (45s) | contest_active | 621 | 0 (0.0%) | 135 ms | 404×621 |
| Redis down (45s) | profile | 620 | 0 (0.0%) | 768 ms | 200×620 |
| Redis down (45s) | projects | 620 | 0 (0.0%) | 154 ms | 200×620 |
| Redis down (45s) | project | 620 | 0 (0.0%) | 140 ms | 200×620 |
| Redis down (45s) | save | 454 | 0 (0.0%) | 1233 ms | 200×454 |
| Redis recovered (51s) | contest_active | 704 | 0 (0.0%) | 154 ms | 404×704 |
| Redis recovered (51s) | profile | 704 | 0 (0.0%) | 123 ms | 200×704 |
| Redis recovered (51s) | projects | 696 | 0 (0.0%) | 92 ms | 200×696 |
| Redis recovered (51s) | project | 692 | 0 (0.0%) | 97 ms | 200×692 |
| Redis recovered (51s) | save | 504 | 0 (0.0%) | 263 ms | 200×504 |
| contest-service down (49s) | contest_active | 660 | 655 (99.2%) | 280 ms | 404×5, 503×655 |
| contest-service down (49s) | profile | 661 | 0 (0.0%) | 159 ms | 200×661 |
| contest-service down (49s) | projects | 669 | 0 (0.0%) | 202 ms | 200×669 |
| contest-service down (49s) | project | 673 | 0 (0.0%) | 172 ms | 200×673 |
| contest-service down (49s) | save | 470 | 0 (0.0%) | 507 ms | 200×470 |
| contest-service recovered (51s) | contest_active | 710 | 129 (18.2%) | 48 ms | 404×581, 503×129 |
| contest-service recovered (51s) | profile | 710 | 0 (0.0%) | 37 ms | 200×710 |
| contest-service recovered (51s) | projects | 710 | 0 (0.0%) | 49 ms | 200×710 |
| contest-service recovered (51s) | project | 710 | 0 (0.0%) | 48 ms | 200×710 |
| contest-service recovered (51s) | save | 506 | 0 (0.0%) | 122 ms | 200×506 |
| identity-service down (45s) | contest_active | 621 | 0 (0.0%) | 39 ms | 404×621 |
| identity-service down (45s) | profile | 620 | 619 (99.8%) | 16 ms | 200×1, 503×619 |
| identity-service down (45s) | projects | 620 | 0 (0.0%) | 38 ms | 200×620 |
| identity-service down (45s) | project | 620 | 0 (0.0%) | 25 ms | 200×620 |
| identity-service down (45s) | save | 466 | 0 (0.0%) | 44 ms | 200×466 |
| identity-service recovered (50s) | contest_active | 708 | 0 (0.0%) | 47 ms | 404×708 |
| identity-service recovered (50s) | profile | 708 | 173 (24.4%) | 42 ms | 0×1, 200×535, 503×172 |
| identity-service recovered (50s) | projects | 707 | 0 (0.0%) | 39 ms | 200×707 |
| identity-service recovered (50s) | project | 707 | 0 (0.0%) | 53 ms | 200×707 |
| identity-service recovered (50s) | save | 500 | 0 (0.0%) | 78 ms | 200×500 |

The contest/profile errors in the "recovered" rows are the circuit breaker's wait, described
above.

Re-run: `docker compose -f docker-compose.yml -f docker-compose.loadtest.yml --profile observability up -d --build --wait`, then `loadtest/chaos.sh` (~12 min).
