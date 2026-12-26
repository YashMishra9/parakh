import {
  closeCache,
  getContests,
  getProblems,
  getSubmissions,
  getUser,
} from "../src/server/cache.js";
import {
  analyze,
  buildUpsolve,
  loadBaseline,
  type AnalysisCell,
} from "../src/server/analysis.js";
import { buildDigest } from "../src/server/digest.js";

function formatBandLabel(key: string): string {
  return key.replace("-", "\u2013");
}

function formatRate(rate: number): string {
  return `${(rate * 100).toFixed(1)}%`;
}

function formatExcess(excess: number): string {
  const value = (excess * 100).toFixed(1);
  return excess >= 0 ? `+${value}` : value;
}

function printTable(rows: readonly AnalysisCell[]): void {
  const header = [
    "#".padStart(2),
    "Tag".padEnd(24),
    "Band".padEnd(10),
    "Att".padStart(4),
    "Fail".padStart(4),
    "Rate".padStart(6),
    "Band avg".padStart(8),
    "Excess".padStart(7),
    "Flags",
  ].join("  ");
  console.log(header);
  console.log("-".repeat(header.length));

  rows.forEach((row, index) => {
    const flags: string[] = [];
    if (row.thin) flags.push("thin");
    if (!row.eligible) flags.push("above");

    console.log(
      [
        String(index + 1).padStart(2),
        row.tag.padEnd(24),
        formatBandLabel(row.band).padEnd(10),
        String(row.attempts).padStart(4),
        String(row.failures).padStart(4),
        formatRate(row.rate).padStart(6),
        formatRate(row.bandRate).padStart(8),
        formatExcess(row.excess).padStart(7),
        flags.join(","),
      ].join("  "),
    );
  });
}

async function main(): Promise<void> {
  const handle = process.argv[2]?.trim();
  if (!handle) {
    console.error("Usage: npm run analyze -- <handle>");
    process.exitCode = 1;
    return;
  }

  const user = await getUser(handle);
  const submissions = await getSubmissions(handle);
  const problemset = await getProblems();
  const contests = await getContests();
  const baseline = loadBaseline();
  const nowSeconds = Math.floor(Date.now() / 1000);

  const digest = buildDigest(submissions.payload, user.payload.rating ?? null);
  const result = analyze(digest, user.payload, {
    problemset: problemset.payload,
    contests: contests.payload,
    baseline,
    nowSeconds,
  });
  const upsolveSummary = buildUpsolve(digest, contests.payload, nowSeconds);

  console.log(result.diagnosis.sentence);
  console.log();
  console.log("Top 6 eligible cells:");
  const eligible = [...result.cells]
    .filter((c) => c.eligible)
    .sort(
      (a, b) =>
        b.rate - a.rate ||
        b.attempts - a.attempts ||
        a.tag.toLowerCase().localeCompare(b.tag.toLowerCase()),
    )
    .slice(0, 6);
  printTable(eligible);

  console.log();
  console.log("Weak spots (top 10 overall):");
  printTable(result.weak);

  console.log();
  if (result.nextMeta) {
    console.log(
      `Next twenty (${result.nextMeta.tag} at ${result.nextMeta.target}, widenedBy=${result.nextMeta.widenedBy}, candidates=${result.nextMeta.candidates}):`,
    );
    result.next.slice(0, 5).forEach((p, i) => {
      console.log(
        `  ${String(i + 1).padStart(2)}. ${p.rating} ${p.index}. ${p.name} (${p.contestId}/${p.index}, ${p.solvedCount.toLocaleString("en-US")} solves)`,
      );
    });
    if (result.next.length > 5) {
      console.log(`  ... ${result.next.length} total`);
    }
  } else {
    console.log("Next twenty: none");
  }

  console.log();
  console.log(
    `Upsolve: ${upsolveSummary.rows.length} queued from ${upsolveSummary.inContestProblems} problems (${upsolveSummary.inContestFailures} in-contest failure submissions)`,
  );
  upsolveSummary.rows.slice(0, 5).forEach((row) => {
    console.log(
      `  ${row.contestId}/${row.index} ${row.name} | ${row.rating ?? "unrated"} | ${row.verdict} | ${row.contest} | ${row.daysAgo}d ago`,
    );
  });

  console.log();
  console.log("Trend:");
  for (const row of result.trend) {
    const r30 = row.last30.rate == null ? "\u2014" : `${Math.round(row.last30.rate * 100)}% (${row.last30.attempts})`;
    const r60 = row.prev60.rate == null ? "\u2014" : `${Math.round(row.prev60.rate * 100)}% (${row.prev60.attempts})`;
    const chip = row.chip ?? "\u2014";
    console.log(`  ${row.tag.padEnd(24)} ${r30.padEnd(10)} \u2192 ${r60.padEnd(10)} ${chip}`);
  }

  console.log();
  console.log(`Speed (${baseline ? "with baseline" : "no baseline"}):`);
  for (const row of result.speed) {
    const field =
      row.fieldMinutes == null ? "\u2014" : `${row.fieldMinutes.toFixed(1)} min`;
    const mult = row.multiple == null ? "\u2014" : `${row.multiple.toFixed(2)}x`;
    const slow = row.slow === true ? "slow" : "";
    console.log(
      `  ${formatBandLabel(row.band).padEnd(10)} ${row.medianMinutes.toFixed(1).padStart(5)} min (${String(row.solves).padStart(3)} solves)  field ${field}  ${mult}  ${slow}`,
    );
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => {
    closeCache();
  });
