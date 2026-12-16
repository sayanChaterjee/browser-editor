/**
 * Cleanup for contests deleted before deleting one also removed its data: deletes the
 * participants, entries, scores, strikes and code snapshots of contests that no longer exist.
 * Contests that still exist, entries from before contests were recorded, and the students'
 * projects are not touched.
 *
 * Dry run by default (counts what would go); pass --apply to delete. Re-running is safe.
 *
 *   CONTEST_DATABASE_URL=mongodb://.../ceditor_contest \
 *     node dist/scripts/delete-orphaned-contest-data.js [--apply]
 */
import mongoose from 'mongoose';
import { deletedContestsWithData, removeContestData } from '../domain/deletion';

const apply = process.argv.includes('--apply');

async function main() {
  const url = process.env.CONTEST_DATABASE_URL;
  if (!url) {
    console.error('Set CONTEST_DATABASE_URL');
    process.exit(1);
  }
  // Only looks and deletes: never creates collections or indexes in the database it is given
  await mongoose.connect(url, { autoCreate: false, autoIndex: false });
  try {
    console.log(`${apply ? 'APPLY' : 'DRY RUN'}: ${mongoose.connection.name}`);
    const contestIds = await deletedContestsWithData();
    console.log(`  deleted contests with data left: ${contestIds.length}`);
    const counts = await removeContestData(contestIds, apply);
    console.log(`  ${apply ? 'deleted' : 'would delete'}:`);
    for (const [what, n] of Object.entries(counts)) console.log(`    ${what}: ${n}`);
    if (!apply) console.log('Nothing changed. Run again with --apply to delete.');
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
