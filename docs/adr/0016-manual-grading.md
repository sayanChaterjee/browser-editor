# 0016: Manual grading and published results

**Status:** accepted

## Context
Contest entries were collected but not scored. Grading by machine (screenshots compared with the
target) needs a separate service to run untrusted pages in a browser, which the free hosting
can't carry, and it can't judge much of what makes a page good.

## Decision
- **People grade, by a rubric.** An admin gives each contest criteria with maximum points. Saving
  the first score locks them, so every entry is marked by the same rules.
- **Judges are per contest, not a role.** The contest lists its judges; they can see and score its
  entries and nothing else. Admins can always grade. Someone who worked in a contest can't be
  made its judge, a judge can't join it, and nobody scores their own entry.
- **Grading opens when the contest ends.** Before that, a judge could pass on what others wrote.
- **Judges see names, not emails,** and how many judges have scored an entry but not their scores.
- **An entry needs one score, or two if the contest says so.** Its score is the judges' average.
  Judges start at different places in the list, so they rarely pick the same entry; if they do,
  both scores count.
- **Ranks are worked out on each read** (`domain/ranking.ts`): by score, then the shorter time;
  equal in both share a rank. Disqualified entries have none, so a ban or unban after grading
  needs no recalculation.
- **Results are hidden until an admin publishes them,** which needs every entry graded and three
  minutes since the end (entries the server submits itself arrive up to then). Participants then
  see the leaderboard and their own scores and comments, without judges' names. Scores are frozen
  while results are published; hiding them allows corrections.

Each score increments `scoresSaved` on the contest in the same transaction. Changing the rubric and
publishing are conditional updates of that document, so neither can slip past a score being saved.

## Alternatives
- **A `judge` role in the user token:** would let every judge into every contest.
- **Blind judging:** left out on purpose; judges and participants know each other here.
- **Storing ranks at publishing:** faster reads, but they would go stale with a ban.

## Consequences
- A wrong rubric can't be fixed after the first score; make a test contest to try things out.
- Reading results loads every entry's numbers (never the code), fine for a few hundred people.
- If a judge's removal leaves scores behind, they still count.
