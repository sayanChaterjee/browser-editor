# 0006: Editor saves buffered in Redis (write-behind)

**Status:** accepted (original design; read consistency fixed in Session 1, flush race in Session 6)

## Context
The editor autosaves every few seconds. During a contest, every participant saves at once;
writing each save to MongoDB would put the database on the path of every one of them. (Saves
were already buffered in v0; what made v0 slow was a MongoDB read on every save, a gateway memory
leak and a session check per request. See `loadtest/results/v0.md`.)

## Decision
A save writes the HTML/CSS/JS to a Redis hash (`project:buffer:<id>`) and marks the project
dirty, in one MULTI. Reads overlay the buffer on the MongoDB document, so users always see
their latest edit. A flusher writes dirty projects to MongoDB every minute. It clears the
dirty mark atomically and only if the buffer still holds the version it wrote, so a save
landing mid-flush is written on the next cycle (this race was found and fixed in Session 6).

Saves to one project run one at a time (a Redis lock per user and project, shared by `/save` and
`/sync`): a sync writes back the whole code after changing part of it, so a save in between would be
lost. A save that meets another waits up to a second for it, then gets a 409.

## Alternatives
- **Write every save to MongoDB:** simple and durable, but the whole contest's saves hit the database at once.
- **Debounce in the browser only:** reduces writes but not the contest-wide burst.

## Consequences
- A buffered save needs about one MongoDB write per ten saves (v0: 295 updates for 2,914 saves).
  Resolving the project's id from Redis instead of MongoDB then cut queries during the contest
  soak from 2,916 to 101 (v0 → v1).
- While Redis is down, saves write through to MongoDB and reads skip the cache (added in
  Session 6 after the failure test showed a Redis outage hanging code-service). Projects carry
  `contentUpdatedAt`, so when Redis returns its older buffers are never flushed over newer
  content or shown on reads. See `loadtest/results/chaos.md`.
- Up to a minute of edits lives only in Redis; losing Redis's data then loses them. Acceptable
  for an editor with local (IndexedDB) copies; a product with stricter durability needs Redis
  persistence (AOF) or synchronous writes.
