# HTTP API

Everything goes through the gateway. The browser calls the same paths on the app's own origin, and
the Next.js proxy forwards them.

- **Signing in:** `/api/v1/*` needs the session cookie set by `/api/auth/*`
  ([Better Auth](https://www.better-auth.com/docs)). Without a valid one: `401`.
- **Who may call it:** "user" is anyone signed in, "judge" the contest's judges and admins,
  "admin" an admin (`403` otherwise).
- **Bodies** are JSON.
- **Errors** all look the same (`packages/common/src/errors.ts`):
  `{ "message", "code", "errors"?, "requestId"? }`.
  - `message` is the reason, written for the user. `code` is stable, for programs:
    `VALIDATION_ERROR`, `BAD_REQUEST`, `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`,
    `TOO_LARGE`, `RATE_LIMITED`, `UNAVAILABLE` or `INTERNAL_ERROR`.
  - `errors` lists every problem of an invalid body.
  - A `500` never tells what broke, only a `requestId`: search the services' logs for it. The app
    shows its first 8 characters as "Reference".
  - The gateway's own errors also have the older `error`. `/api/auth/*` answers in Better Auth's format.
- **Limits:** `429` with `Retry-After` when there are too many requests, per IP and per user.
- **Someone else's project** answers `404`, like one that doesn't exist.

The exact fields of each body are the zod schemas in the route files named below.

## Gateway (`api-gateway/src/app.ts`)

| Request | Who | |
|---|---|---|
| `GET /health`, `GET /ready` | anyone | Liveness, readiness |
| `GET /api/wake` | anyone | `202`: starts sleeping services, at most one ping each per minute |
| `GET /api/status` | anyone | Which services are ready; wakes the others |
| `GET /api/v1/dashboard` | user | Profile and projects in one answer |

## Users (`identity-service/src/routes/user.route.ts`)

| Request | Who | |
|---|---|---|
| `GET /api/v1/user/profile` | user | The signed-in user, with `isAdmin` |
| `GET /api/v1/user/all` | admin | The newest 1000 users |
| `POST /api/v1/user/admin/:userId/ban`, `.../unban` | admin | Ban (signs them out everywhere) or unban. Admins can't be banned: `400` |
| `POST /api/v1/user/admin/:userId/role` | admin | `{ role: "user" \| "admin" }`. Not for owners or yourself: `400` |
| `POST /api/v1/user/warning/:userId` | admin | Adds one to the user's warning count |

## Projects (`code-service/src/routes/code.route.ts`)

A project is `{ _id, userId, name, html, css, js, timeLeft, warningCount, createdAt, updatedAt }`.
Each file can be at most `MAX_FILE_CHARS` (`413` above it).

| Request | Who | |
|---|---|---|
| `GET /api/v1/code` | user | All your projects with their code, newest first |
| `GET /api/v1/code/:projectId` | user | One project |
| `POST /api/v1/code/save` | user | `{ name, html, css, js, timeLeft? }`: creates the project of that name, or replaces its code. `409` when another save of it doesn't finish in time |
| `PATCH /api/v1/code/sync/:projectId` | user | Changes only the files sent (`html`, `css`, `js`), or applies RFC 6902 `patches`. `409` as above |
| `GET /api/v1/code/preview/:projectId` | user | The project as one HTML page |
| `DELETE /api/v1/code/:projectId` | user | Deletes it |
| `GET /api/v1/code/admin/projects/:userId` | admin | Any user's projects, as last written to MongoDB |

## Contests (`contest-service/src/routes/contest.route.ts`)

| Request | Who | |
|---|---|---|
| `GET /api/v1/contest/list` | user | Published contests (`live`, `upcoming`, `past`, `judging`) with your standing |
| `GET /api/v1/contest/active` | user | The contest live now, or `404` |
| `GET /api/v1/contest/:id/room` | user | Schedule, server time, participant count, your place |
| `POST /api/v1/contest/:id/join` | user | Enters the room; answers like `room` |
| `GET /api/v1/contest/:id/question` | user | The target, once the contest has started |
| `PUT /api/v1/contest/:id/project` | user | `{ projectId }`: links your project. The first one linked stays |
| `GET /api/v1/contest/:id/results` | user | Leaderboard and your marks, once published |
| `GET /api/v1/contest/:id/judging` | judge | Entries to grade, the rubric and your marks |
| `GET`, `PUT /api/v1/contest/:id/judging/:submissionId` | judge | An entry's code; `{ points, comment }` saves your marks |
| `GET /api/v1/contest/all` | admin | Every contest |
| `POST /api/v1/contest` | admin | Creates a contest (`201`), not yet published |
| `PUT`, `DELETE /api/v1/contest/:id` | admin | Edits it; deletes it with everything recorded in it (not while live: `409`) |
| `PATCH /api/v1/contest/:id/status` | admin | `{ status: "pending" \| "active" \| "ended" }` |
| `GET /api/v1/contest/:id/entries`, `/entries.csv` | admin | Everyone who joined, with their entry's numbers |
| `GET /api/v1/contest/:id/entries/:submissionId` | admin | One entry with its code and review evidence |
| `GET`, `PUT /api/v1/contest/:id/grading` | admin | Rubric, judges and progress |
| `PUT /api/v1/contest/:id/results` | admin | `{ published }`: publishes the results or takes them back |

## Taking part (`contest-service/src/routes/attempt.route.ts`)

| Request | Who | |
|---|---|---|
| `POST /api/v1/contest/submissions` | user | `{ contestId, projectId, html, css, js }`. `201`; sent again, `200` with the stored entry, so it is safe to retry |
| `POST /api/v1/contest/activity/:projectId` | user | Heartbeat every 15 s: typed and pasted counts, now and then the code. `204` |
| `POST /api/v1/contest/strikes/:projectId` | user | Records a strike; answers `{ warningCount }` |
| `GET /api/v1/contest/admin/submissions/:userId` | admin | Every submission of a user |
| `GET /api/v1/contest/admin/replay/:submissionId` | admin | How an entry came about |
| `GET /api/v1/contest/admin/replay/:submissionId/snapshots/:snapshotId` | admin | The code at one moment |
