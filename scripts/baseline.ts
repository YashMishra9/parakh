import fs from "node:fs";
import path from "node:path";
import { assignBand, bands } from "../src/shared/bands.js";
import type { Problem } from "../src/shared/types.js";
import { closeCache, getContests, getProblems } from "../src/server/cache.js";
import { cf } from "../src/server/cf/client.js";
import type { Baseline, BaselineBand } from "../src/server/analysis.js";

const CONTEST_LIMIT = 30;
const MAX_DURATION_SECONDS = 3 * 60 * 60;
const MIN_PROBLEM_SOLVERS = 30;
const MIN_BAND_PROBLEMS = 8;
const OUTPUT_PATH = path.resolve(process.cwd(), "data/baseline.json");

interface StandingsProblemResult {
  points?: number;
  bestSubmissionTimeSeconds?: number;
}

interface StandingsRow {
  problemResults: StandingsProblemResult[];
}

interface StandingsResult {
  problems: Problem[];
  rows: StandingsRow[];
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

async function main(): Promise<void> {
  const startedAt = Date.now();
  const contestsRes = await getContests();
  const problemsetRes = await getProblems();
  const ratedContestIds = new Set<number>();
  for (const problem of problemsetRes.payload.problems) {
    if (problem.contestId != null && problem.rating != null) {
      ratedContestIds.add(problem.contestId);
    }
  }

  const selected = contestsRes.payload
    .filter(
      (c) =>
        c.phase === "FINISHED" &&
        c.durationSeconds > 0 &&
        c.durationSeconds <= MAX_DURATION_SECONDS &&
        ratedContestIds.has(c.id),
    )
    .sort((a, b) => (b.startTimeSeconds ?? 0) - (a.startTimeSeconds ?? 0) || b.id - a.id)
    .slice(0, CONTEST_LIMIT);

  console.log(`[baseline] selected ${selected.length} contests`);

  const allBands = bands(4000);
  const bandProblems = new Map<string, Array<{ medianMinutes: number; solves: number }>>();
  const processedIds: number[] = [];

  for (let i = 0; i < selected.length; i++) {
    const contest = selected[i];
    let standings: StandingsResult;
    try {
      standings = await cf<StandingsResult>("contest.standings", {
        contestId: contest.id,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[baseline] skipping contest ${contest.id} (${msg})`);
      continue;
    }

    processedIds.push(contest.id);
    const { problems, rows } = standings;
    let keptInContest = 0;

    for (let col = 0; col < problems.length; col++) {
      const problem = problems[col];
      if (problem.rating == null) {
        continue;
      }
      const band = assignBand(problem.rating, allBands);
      if (!band) {
        continue;
      }

      const times: number[] = [];
      for (const row of rows) {
        const result = row.problemResults[col];
        if (result && result.bestSubmissionTimeSeconds != null && result.bestSubmissionTimeSeconds > 0) {
          times.push(result.bestSubmissionTimeSeconds);
        }
      }

      if (times.length < MIN_PROBLEM_SOLVERS) {
        continue;
      }

      const medianMinutes = median(times) / 60;
      let list = bandProblems.get(band.key);
      if (!list) {
        list = [];
        bandProblems.set(band.key, list);
      }
      list.push({ medianMinutes, solves: times.length });
      keptInContest++;
    }

    console.log(
      `[baseline] ${i + 1}/${selected.length} contest ${contest.id}: ${keptInContest} rated problems kept`,
    );
  }

  const bandOutput: Record<string, BaselineBand> = {};
  for (const band of allBands) {
    const items = bandProblems.get(band.key);
    if (!items || items.length < MIN_BAND_PROBLEMS) {
      continue;
    }
    const minutes = Number(median(items.map((x) => x.medianMinutes)).toFixed(1));
    const solves = items.reduce((sum, x) => sum + x.solves, 0);
    bandOutput[band.key] = {
      minutes,
      problems: items.length,
      solves,
    };
  }

  const baseline: Baseline = {
    generatedAt: new Date().toISOString(),
    contests: processedIds,
    bands: bandOutput,
  };

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(baseline, null, 2)}\n`, "utf8");

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(
    `[baseline] wrote ${OUTPUT_PATH} in ${elapsedSec}s (${processedIds.length} contests, ${Object.keys(bandOutput).length} bands)`,
  );
  for (const [key, value] of Object.entries(bandOutput)) {
    console.log(
      `  ${key.padEnd(10)} ${String(value.minutes).padStart(5)} min  (${value.problems} problems, ${value.solves.toLocaleString("en-US")} solves)`,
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
