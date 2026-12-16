# 0012: Scheduled contests with rooms

**Status:** accepted

## Context
An admin made a contest "active" by hand, and while it was active anyone could press Start
whenever they liked; the timer ran to the end time. Nothing marked who was taking part, and
`/contest/active` sent the target's code to every signed-in user, before they had started.

## Decision
- **Contests run on their schedule.** `status` is the admin's publish switch (`pending` is a
  draft, `active` published, `ended` closed early). A published contest is upcoming, live or
  ended according to its start and end times; nobody has to press anything at the start.
- **Rooms.** Users join a contest (`POST /contest/:id/join`) before or during it; a
  `Participant` record (one per user and contest) holds when they joined, their contest
  project and when they submitted. `GET /contest/:id/room` returns the schedule, the server's
  clock (so the countdown is right whatever the user's clock says) and how many have joined.
- **The question is held back** (`GET /contest/:id/question`) until the start, and only for
  participants. The contest list never includes it. If the contest has an image, participants get
  only the image: the target's code stays on the server, where it is still compared with entries
  (`matches-target`). Without an image the code has to be sent, since the browser renders it.
- **Rules** are plain text per contest, readable before joining and during the contest.
- **The entry list** (`GET /contest/:id/entries`, admins only) has everyone who joined, with or
  without an entry. contest-service stores the name and email from the signed user token when
  someone joins, so the list and its CSV need no call to identity-service.
- **One contest project per participant.** `PUT /contest/:id/project` links it; the first link
  wins, so a second tab or a retry gets the same project.
- **Submissions name their contest** and must arrive while it is live, or within two minutes
  of the end (the editor auto-submits at time-up), from a participant.
- **One entry per participant, for their linked project.** The first submission counts; sending it
  again returns the stored one, so the editor retries safely when the server is busy.
- **Nobody is left without an entry.** Reloading or closing the page saves the code without
  submitting it, and the participant can come back through the room. Two minutes after the end (or
  a minute after the last strike) contest-service submits the last saved code of everyone who
  hasn't (`domain/finalize.ts`); such entries are marked `auto`. The code is saved with the
  heartbeats, about once a minute and when the page closes, so up to a minute can be missing.
- `/contest/active` returns the live contest's schedule only, never the question.

## Alternatives
- **Admin presses Start:** everyone starts together, but the contest then depends on someone
  being there at the right time.
- **Live presence (websockets) in the room:** a true "who's here now" list; polling a count
  every few seconds is enough for a waiting room and works on the free tier.

## Consequences
- The target can't be studied before the start, and late or non-participant submissions are
  refused by the server, not just hidden by the page.
- contest-service holds names and emails of participants, as they were when they last joined.
  People who joined before this was stored have none: the admin page fills them in from the user
  list, the CSV leaves them empty.
- The CSV contains names users chose themselves, so cells that a spreadsheet would run as a
  formula are prefixed with an apostrophe.
- Deleting a contest deletes its participants, entries, scores, strikes and code snapshots in one
  transaction; the students' projects stay. A live contest can't be deleted. Data left by contests
  deleted before this is removed by `contest-service/src/scripts/delete-orphaned-contest-data.ts`
  (dry run by default).
- The waiting room's count is "joined", not "online now".
