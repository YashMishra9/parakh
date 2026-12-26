import { closeCache, getSubmissions, getUser } from "../src/server/cache.js";
import { buildDigest } from "../src/server/digest.js";

function formatCount(value: number): string {
  return value.toLocaleString("en-US");
}

function formatCache(stale: boolean, ageSeconds: number): string {
  if (stale) {
    return `stale (${ageSeconds}s)`;
  }
  return ageSeconds === 0 ? "fresh (fetched)" : `fresh (${ageSeconds}s)`;
}

async function main(): Promise<void> {
  const handle = process.argv[2]?.trim();
  if (!handle) {
    console.error("Usage: npm run digest -- <handle>");
    process.exitCode = 1;
    return;
  }

  const startedAt = Date.now();
  const user = await getUser(handle);
  const submissions = await getSubmissions(handle, (count) => {
    console.log(`[digest] fetched ${formatCount(count)} submissions`);
  });

  const digest = buildDigest(submissions.payload, user.payload.rating ?? null);
  const elapsedMs = Date.now() - startedAt;
  const { coverage } = digest;

  console.log(`handle: ${user.payload.handle}`);
  console.log(`rating: ${user.payload.rating ?? "unrated"}`);
  console.log(`ceiling: ${digest.ceiling}`);
  console.log(`fetched: ${formatCount(coverage.fetched)}`);
  console.log(`counted: ${formatCount(coverage.counted)}`);
  console.log(`unrated: ${formatCount(coverage.unrated)}`);
  console.log(`above range: ${formatCount(coverage.aboveRange)}`);
  console.log(`tags: ${formatCount(coverage.tags)}`);
  console.log(`cells: ${formatCount(coverage.cells)}`);
  console.log(`grid cells: ${formatCount(coverage.gridCells)}`);
  console.log(`first submission: ${coverage.firstSubmissionAt ?? "-"}`);
  console.log(`last submission: ${coverage.lastSubmissionAt ?? "-"}`);
  console.log(`cache info: ${formatCache(user.stale, user.ageSeconds)}`);
  console.log(`cache status: ${formatCache(submissions.stale, submissions.ageSeconds)}`);
  console.log(`elapsed: ${elapsedMs}ms`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => {
    closeCache();
  });
