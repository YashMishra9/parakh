import fs from "node:fs";
import path from "node:path";
import { assignBand } from "../shared/bands.js";
import {
  MIN_ATTEMPTS,
  RANK_BY,
  SOLID_ATTEMPTS,
  TREND_WINDOWS,
} from "../shared/config.js";
import type { Contest, RatingChange, User } from "../shared/types.js";
import type { ProblemsetPayload } from "./cache.js";
import { isCountedSubmission, isFailureSubmission, type Digest } from "./digest.js";

const DEFAULT_REF_RATING = 1200;
const RATING_FLOOR = 800;
const ELIGIBILITY_MARGIN = 100;
const THIN_HISTORY_THRESHOLD = 30;
const CLEAN_RATE_THRESHOLD = 0.2;
const WEAK_LIST_SIZE = 10;

const NEXT_COUNT = 20;
const WIDENING_RUNGS = [0, 100, 200, 300] as const;
const DEFAULT_NEXT_TARGET = 1300;

const UPSOLVE_GRACE_SECONDS = 300;
const DEFAULT_CONTEST_DURATION_SECONDS = 10_800;
const SECONDS_PER_DAY = 86_400;

const TREND_TAG_COUNT = 3;
const TREND_CHIP_THRESHOLD_PP = 5;

const SPEED_SLOW_MIN_SOLVES = 8;
const SPEED_SLOW_MULTIPLE = 1.4;
const DEFAULT_BASELINE_PATH = path.resolve(process.cwd(), "data/baseline.json");

export type RankBy = "rate" | "excess";

export type DiagnosisKind =
  | "thin-history"
  | "empty"
  | "small-sample"
  | "clean"
  | "standard";

export interface AnalysisCoverage {
  submissions: number;
  counted: number;
  unrated: number;
  aboveRange: number;
  tags: number;
  cells: number;
  gridCells: number;
}

export interface AnalysisCell {
  tag: string;
  band: string;
  attempts: number;
  failures: number;
  rate: number;
  bandRate: number;
  excess: number;
  eligible: boolean;
  thin: boolean;
}

export interface WeakCell extends AnalysisCell {
  rank: number;
}

export interface DiagnosisCell {
  tag: string;
  band: string;
  attempts: number;
  failures: number;
  rate: number;
}

export interface Diagnosis {
  kind: DiagnosisKind;
  sentence: string;
  cell: DiagnosisCell | null;
}

export interface NextProblem {
  contestId: number;
  index: string;
  name: string;
  rating: number;
  solvedCount: number;
  tags: string[];
  url: string;
}

export interface NextMeta {
  tag: string;
  target: number;
  widenedBy: number;
  candidates: number;
}

export interface UpsolveItem {
  contestId: number;
  index: string;
  name: string;
  rating: number | null;
  contest: string;
  contestDate: string;
  verdict: string;
  failedAt: string;
  daysAgo: number;
  url: string;
}

export interface UpsolveSummary {
  rows: UpsolveItem[];
  inContestFailures: number;
  inContestProblems: number;
}

export interface TrendWindow {
  attempts: number;
  failures: number;
  rate: number | null;
}

export type TrendChip = "improving" | "flat" | "worse";

export interface TrendRow {
  tag: string;
  last30: TrendWindow;
  prev60: TrendWindow;
  deltaPp: number | null;
  chip: TrendChip | null;
}

export interface SpeedRow {
  band: string;
  solves: number;
  medianMinutes: number;
  fieldMinutes: number | null;
  multiple: number | null;
  slow: boolean | null;
}

export interface BaselineBand {
  minutes: number;
  problems: number;
  solves: number;
}

export interface Baseline {
  generatedAt: string;
  contests: number[];
  bands: Record<string, BaselineBand>;
}

export interface TargetTagPlan {
  tag: string;
  failures: number;
  attempts: number;
  rate: number;
  band: string;
  bandRate: number;
  bandFailures: number;
  bandAttempts: number;
  needed: number;
  share: number;
}

export interface TargetPlan {
  rating: number;
  current: number;
  gap: number;
  medianGain: number | null;
  contestsNeeded: number | null;
  ratedContests: number;
  failuresBelow: number;
  combinedFailures: number;
  combinedShare: number;
  tags: TargetTagPlan[];
}

export interface GridCell {
  tag: string;
  band: string;
  attempts: number;
  failures: number;
}

export interface AnalysisResult {
  coverage: AnalysisCoverage;
  bands: string[];
  diagnosis: Diagnosis;
  cells: AnalysisCell[];
  grid: GridCell[];
  weak: WeakCell[];
  next: NextProblem[];
  nextMeta: NextMeta | null;
  upsolve: UpsolveItem[];
  trend: TrendRow[];
  speed: SpeedRow[];
}

export interface AnalyzeOptions {
  rankBy?: RankBy;
  problemset?: ProblemsetPayload;
  contests?: readonly Contest[];
  baseline?: Baseline | null;
  nowSeconds?: number;
}

export function formatPct(rate: number): string {
  if (rate <= 0) {
    return "0%";
  }
  if (rate >= 1) {
    return "100%";
  }
  const rounded = Math.round(rate * 100);
  return rounded === 0 ? "<1%" : `${rounded}%`;
}

export function loadBaseline(filePath = DEFAULT_BASELINE_PATH): Baseline | null {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  const raw = fs.readFileSync(filePath, "utf8");
  return JSON.parse(raw) as Baseline;
}

function toIsoDate(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toISOString().slice(0, 10);
}

function problemUrl(contestId: number, index: string): string {
  return `https://codeforces.com/problemset/problem/${contestId}/${index}`;
}

function problemKey(contestId: number, index: string): string {
  return `${contestId}/${index}`;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function compareCells(
  a: AnalysisCell,
  b: AnalysisCell,
  rankBy: RankBy,
  bandOrder: ReadonlyMap<string, number>,
): number {
  const primary = rankBy === "excess" ? b.excess - a.excess : b.rate - a.rate;
  if (primary !== 0) {
    return primary;
  }
  if (b.attempts !== a.attempts) {
    return b.attempts - a.attempts;
  }
  const tagCmp = a.tag.toLowerCase().localeCompare(b.tag.toLowerCase());
  if (tagCmp !== 0) {
    return tagCmp;
  }
  return (bandOrder.get(a.band) ?? 0) - (bandOrder.get(b.band) ?? 0);
}

function toDiagnosisCell(cell: AnalysisCell): DiagnosisCell {
  return {
    tag: cell.tag,
    band: cell.band,
    attempts: cell.attempts,
    failures: cell.failures,
    rate: cell.rate,
  };
}

function buildDiagnosis(
  counted: number,
  rankedEligible: readonly AnalysisCell[],
  bandLabels: ReadonlyMap<string, string>,
): Diagnosis {
  if (counted < THIN_HISTORY_THRESHOLD) {
    return {
      kind: "thin-history",
      sentence: `${counted} submissions is not enough to diagnose. Fifty is where it starts saying something.`,
      cell: null,
    };
  }

  if (rankedEligible.length === 0) {
    return {
      kind: "empty",
      sentence:
        "No tag has five attempts in a band you are expected to handle yet. The map is what exists so far.",
      cell: null,
    };
  }

  const solidEligible = rankedEligible.filter((cell) => !cell.thin);
  if (solidEligible.length === 0) {
    const top = rankedEligible[0];
    const tag = top.tag.toLowerCase();
    const band = bandLabels.get(top.band) ?? top.band;
    return {
      kind: "small-sample",
      sentence: `Your worst band is ${tag} at ${band}: ${formatPct(top.rate)} failed over ${top.attempts} attempts, which is a small sample.`,
      cell: toDiagnosisCell(top),
    };
  }

  const top = solidEligible[0];
  const tag = top.tag.toLowerCase();
  const band = bandLabels.get(top.band) ?? top.band;

  if (top.rate < CLEAN_RATE_THRESHOLD) {
    return {
      kind: "clean",
      sentence: `Nothing is failing badly. Your worst cell is ${tag} at ${band}, ${formatPct(top.rate)} over ${top.attempts} attempts. The next gain is speed, not accuracy.`,
      cell: toDiagnosisCell(top),
    };
  }

  return {
    kind: "standard",
    sentence: `Your worst band is ${tag} at ${band}: ${formatPct(top.rate)} failed over ${top.attempts} attempts.`,
    cell: toDiagnosisCell(top),
  };
}

export function buildNextTwenty(
  digest: Digest,
  user: User,
  diagnosis: Diagnosis,
  problemset: ProblemsetPayload,
): { next: NextProblem[]; nextMeta: NextMeta | null } {
  if (
    diagnosis.kind === "empty" ||
    diagnosis.kind === "thin-history" ||
    !diagnosis.cell
  ) {
    return { next: [], nextMeta: null };
  }

  const tag = diagnosis.cell.tag;
  const target =
    user.rating == null
      ? DEFAULT_NEXT_TARGET
      : Math.ceil((user.rating + 100) / 100) * 100;

  const touched = new Set<string>();
  for (const sub of digest.submissions) {
    if (sub.contestId != null) {
      touched.add(problemKey(sub.contestId, sub.index));
    }
  }

  const solvedCounts = new Map<string, number>();
  for (const stat of problemset.problemStatistics) {
    if (stat.contestId != null) {
      solvedCounts.set(problemKey(stat.contestId, stat.index), stat.solvedCount);
    }
  }

  const pool = problemset.problems.filter((problem) => {
    if (problem.contestId == null || problem.rating == null) {
      return false;
    }
    if (!problem.tags.includes(tag)) {
      return false;
    }
    return !touched.has(problemKey(problem.contestId, problem.index));
  });

  let chosenRung: number = WIDENING_RUNGS[WIDENING_RUNGS.length - 1];
  let candidates: typeof pool = [];

  for (const rung of WIDENING_RUNGS) {
    const matched = pool.filter(
      (problem) => Math.abs((problem.rating as number) - target) <= rung,
    );
    chosenRung = rung;
    candidates = matched;
    if (matched.length >= NEXT_COUNT) {
      break;
    }
  }

  const sorted = candidates
    .map((problem) => {
      const contestId = problem.contestId as number;
      const key = problemKey(contestId, problem.index);
      return {
        contestId,
        index: problem.index,
        name: problem.name,
        rating: problem.rating as number,
        solvedCount: solvedCounts.get(key) ?? 0,
        tags: [...problem.tags],
        url: problemUrl(contestId, problem.index),
      };
    })
    .sort(
      (a, b) =>
        a.rating - b.rating ||
        b.solvedCount - a.solvedCount ||
        a.contestId - b.contestId ||
        a.index.localeCompare(b.index),
    );

  return {
    next: sorted.slice(0, NEXT_COUNT),
    nextMeta: {
      tag,
      target,
      widenedBy: chosenRung,
      candidates: candidates.length,
    },
  };
}

export function buildUpsolve(
  digest: Digest,
  contests: readonly Contest[],
  nowSeconds = Math.floor(Date.now() / 1000),
): UpsolveSummary {
  const contestMap = new Map<number, Contest>();
  for (const contest of contests) {
    contestMap.set(contest.id, contest);
  }

  const latestOkByKey = new Map<string, number>();
  const latestFailureByKey = new Map<string, (typeof digest.submissions)[number]>();
  let inContestFailures = 0;

  for (const sub of digest.submissions) {
    if (sub.contestId == null) {
      continue;
    }
    const key = problemKey(sub.contestId, sub.index);

    if (sub.verdict === "OK") {
      const prevOk = latestOkByKey.get(key);
      if (prevOk === undefined || sub.ts > prevOk) {
        latestOkByKey.set(key, sub.ts);
      }
      continue;
    }

    if (!isFailureSubmission(sub.verdict) || sub.rel == null || sub.rel < 0) {
      continue;
    }

    const duration =
      contestMap.get(sub.contestId)?.durationSeconds ??
      DEFAULT_CONTEST_DURATION_SECONDS;
    if (sub.rel > duration + UPSOLVE_GRACE_SECONDS) {
      continue;
    }

    inContestFailures++;
    const prevFailure = latestFailureByKey.get(key);
    if (
      !prevFailure ||
      sub.ts > prevFailure.ts ||
      (sub.ts === prevFailure.ts && sub.id > prevFailure.id)
    ) {
      latestFailureByKey.set(key, sub);
    }
  }

  const queued: Array<{ ts: number; id: number; item: UpsolveItem }> = [];
  for (const [key, failure] of latestFailureByKey) {
    const solvedAt = latestOkByKey.get(key);
    if (solvedAt !== undefined && solvedAt > failure.ts) {
      continue;
    }

    const contestId = failure.contestId as number;
    const contestObj = contestMap.get(contestId);
    const contestDateTs = contestObj?.startTimeSeconds ?? failure.ts;

    queued.push({
      ts: failure.ts,
      id: failure.id,
      item: {
        contestId,
        index: failure.index,
        name: failure.name,
        rating: failure.rating,
        contest: contestObj?.name ?? `Contest ${contestId}`,
        contestDate: toIsoDate(contestDateTs),
        verdict: failure.verdict ?? "",
        failedAt: new Date(failure.ts * 1000).toISOString(),
        daysAgo: Math.max(0, Math.floor((nowSeconds - failure.ts) / SECONDS_PER_DAY)),
        url: problemUrl(contestId, failure.index),
      },
    });
  }

  queued.sort((a, b) => b.ts - a.ts || b.id - a.id);

  return {
    rows: queued.map((entry) => entry.item),
    inContestFailures,
    inContestProblems: latestFailureByKey.size,
  };
}

export function buildTrend(
  digest: Digest,
  weak: readonly WeakCell[],
): TrendRow[] {
  const tags: string[] = [];
  const seen = new Set<string>();
  for (const cell of weak) {
    if (seen.has(cell.tag)) {
      continue;
    }
    seen.add(cell.tag);
    tags.push(cell.tag);
    if (tags.length === TREND_TAG_COUNT) {
      break;
    }
  }

  if (tags.length === 0) {
    return [];
  }

  let anchor = -Infinity;
  for (const sub of digest.submissions) {
    if (sub.ts > anchor) {
      anchor = sub.ts;
    }
  }

  if (!Number.isFinite(anchor)) {
    return tags.map((tag) => ({
      tag,
      last30: { attempts: 0, failures: 0, rate: null },
      prev60: { attempts: 0, failures: 0, rate: null },
      deltaPp: null,
      chip: null,
    }));
  }

  const [[recentFromDays, recentToDays], [prevFromDays, prevToDays]] =
    TREND_WINDOWS;
  const recentStart = anchor - recentFromDays * SECONDS_PER_DAY;
  const recentEnd = anchor - recentToDays * SECONDS_PER_DAY;
  const prevStart = anchor - prevFromDays * SECONDS_PER_DAY;
  const prevEnd = anchor - prevToDays * SECONDS_PER_DAY;
  const prevInclusiveEnd = prevToDays === 0;

  const stats = new Map<
    string,
    {
      recentAttempts: number;
      recentFailures: number;
      prevAttempts: number;
      prevFailures: number;
    }
  >();
  for (const tag of tags) {
    stats.set(tag, {
      recentAttempts: 0,
      recentFailures: 0,
      prevAttempts: 0,
      prevFailures: 0,
    });
  }

  for (const sub of digest.submissions) {
    if (!isCountedSubmission(sub.verdict)) {
      continue;
    }
    const inRecent = sub.ts >= recentStart && sub.ts <= recentEnd;
    const inPrev =
      sub.ts >= prevStart &&
      (prevInclusiveEnd ? sub.ts <= prevEnd : sub.ts < prevEnd);

    if (!inRecent && !inPrev) {
      continue;
    }

    const failed = isFailureSubmission(sub.verdict);
    for (const tag of sub.tags) {
      const entry = stats.get(tag);
      if (!entry) {
        continue;
      }
      if (inRecent) {
        entry.recentAttempts++;
        if (failed) entry.recentFailures++;
      }
      if (inPrev) {
        entry.prevAttempts++;
        if (failed) entry.prevFailures++;
      }
    }
  }

  return tags.map((tag) => {
    const entry = stats.get(tag)!;
    const recentRate =
      entry.recentAttempts >= MIN_ATTEMPTS
        ? entry.recentFailures / entry.recentAttempts
        : null;
    const prevRate =
      entry.prevAttempts >= MIN_ATTEMPTS
        ? entry.prevFailures / entry.prevAttempts
        : null;

    let deltaPp: number | null = null;
    let chip: TrendChip | null = null;
    if (recentRate !== null && prevRate !== null) {
      deltaPp = Math.round((recentRate - prevRate) * 100);
      if (deltaPp <= -TREND_CHIP_THRESHOLD_PP) {
        chip = "improving";
      } else if (deltaPp >= TREND_CHIP_THRESHOLD_PP) {
        chip = "worse";
      } else {
        chip = "flat";
      }
    }

    return {
      tag,
      last30: {
        attempts: entry.recentAttempts,
        failures: entry.recentFailures,
        rate: recentRate,
      },
      prev60: {
        attempts: entry.prevAttempts,
        failures: entry.prevFailures,
        rate: prevRate,
      },
      deltaPp,
      chip,
    };
  });
}

export function buildSpeed(
  digest: Digest,
  contests: readonly Contest[],
  baseline: Baseline | null = null,
): SpeedRow[] {
  const contestMap = new Map<number, Contest>();
  for (const contest of contests) {
    contestMap.set(contest.id, contest);
  }

  const firstOkByKey = new Map<
    string,
    { rel: number; ts: number; id: number; rating: number | null }
  >();

  for (const sub of digest.submissions) {
    if (sub.verdict !== "OK" || sub.contestId == null || sub.rel == null) {
      continue;
    }
    const contestObj = contestMap.get(sub.contestId);
    if (!contestObj) {
      continue;
    }
    if (sub.rel < 0 || sub.rel > contestObj.durationSeconds) {
      continue;
    }

    const key = problemKey(sub.contestId, sub.index);
    const prev = firstOkByKey.get(key);
    if (
      !prev ||
      sub.rel < prev.rel ||
      (sub.rel === prev.rel && (sub.ts < prev.ts || (sub.ts === prev.ts && sub.id < prev.id)))
    ) {
      firstOkByKey.set(key, {
        rel: sub.rel,
        ts: sub.ts,
        id: sub.id,
        rating: sub.rating,
      });
    }
  }

  const minutesByBand = new Map<string, number[]>();
  for (const solve of firstOkByKey.values()) {
    const band = assignBand(solve.rating, digest.bands);
    if (!band) {
      continue;
    }
    let list = minutesByBand.get(band.key);
    if (!list) {
      list = [];
      minutesByBand.set(band.key, list);
    }
    list.push(solve.rel / 60);
  }

  const rows: SpeedRow[] = [];
  for (const band of digest.bands) {
    const values = minutesByBand.get(band.key);
    if (!values || values.length === 0) {
      continue;
    }
    const solves = values.length;
    const medianMinutes = median(values);
    const fieldEntry = baseline?.bands[band.key];
    const hasField = fieldEntry != null && fieldEntry.minutes > 0;
    const fieldMinutes = hasField ? fieldEntry.minutes : null;
    const multiple = fieldMinutes != null ? medianMinutes / fieldMinutes : null;
    const slow =
      multiple != null
        ? solves >= SPEED_SLOW_MIN_SOLVES && multiple >= SPEED_SLOW_MULTIPLE
        : null;

    rows.push({
      band: band.key,
      solves,
      medianMinutes,
      fieldMinutes,
      multiple,
      slow,
    });
  }

  return rows;
}

export function buildTargetPlan(
  digest: Digest,
  user: User,
  targetRating: number,
  ratingChanges: readonly RatingChange[],
): TargetPlan {
  const current = user.rating ?? DEFAULT_REF_RATING;
  const gap = targetRating - current;
  const relevantBands = new Set(
    digest.bands.filter((b) => b.lower < targetRating).map((b) => b.key),
  );

  const tagTotals = new Map<string, { attempts: number; failures: number }>();
  const cellTotals = new Map<
    string,
    { tag: string; band: string; attempts: number; failures: number }
  >();

  for (const sub of digest.submissions) {
    if (!isCountedSubmission(sub.verdict)) {
      continue;
    }
    const band = assignBand(sub.rating, digest.bands);
    if (!band || !relevantBands.has(band.key)) {
      continue;
    }

    const failed = isFailureSubmission(sub.verdict);
    for (const tag of sub.tags) {
      let tagEntry = tagTotals.get(tag);
      if (!tagEntry) {
        tagEntry = { attempts: 0, failures: 0 };
        tagTotals.set(tag, tagEntry);
      }
      tagEntry.attempts++;
      if (failed) {
        tagEntry.failures++;
      }

      const key = `${tag}\0${band.key}`;
      let cellEntry = cellTotals.get(key);
      if (!cellEntry) {
        cellEntry = { tag, band: band.key, attempts: 0, failures: 0 };
        cellTotals.set(key, cellEntry);
      }
      cellEntry.attempts++;
      if (failed) {
        cellEntry.failures++;
      }
    }
  }

  const qualifying = [...tagTotals.entries()]
    .filter(([, counts]) => counts.attempts >= MIN_ATTEMPTS)
    .map(([tag, counts]) => ({
      tag,
      attempts: counts.attempts,
      failures: counts.failures,
      rate: counts.failures / counts.attempts,
    }))
    .sort(
      (a, b) =>
        b.failures - a.failures ||
        b.rate - a.rate ||
        a.tag.toLowerCase().localeCompare(b.tag.toLowerCase()),
    );

  const failuresBelow = qualifying.reduce((sum, item) => sum + item.failures, 0);
  const topTwo = qualifying.slice(0, 2);

  const tags: TargetTagPlan[] = topTwo.map((item) => {
    const tagCells = [...cellTotals.values()]
      .filter((c) => c.tag === item.tag && c.attempts >= MIN_ATTEMPTS)
      .map((c) => ({ ...c, rate: c.failures / c.attempts }))
      .sort(
        (a, b) =>
          b.rate - a.rate ||
          b.attempts - a.attempts ||
          a.band.localeCompare(b.band),
      );

    const worst = tagCells[0] ?? {
      tag: item.tag,
      band: "",
      attempts: item.attempts,
      failures: item.failures,
      rate: item.rate,
    };

    const needed = Math.max(5, Math.ceil(4 * worst.failures - worst.attempts));

    return {
      tag: item.tag,
      failures: item.failures,
      attempts: item.attempts,
      rate: item.rate,
      band: worst.band,
      bandRate: worst.rate,
      bandFailures: worst.failures,
      bandAttempts: worst.attempts,
      needed,
      share: failuresBelow > 0 ? item.failures / failuresBelow : 0,
    };
  });

  const combinedFailures = tags.reduce((sum, item) => sum + item.failures, 0);
  const combinedShare = failuresBelow > 0 ? combinedFailures / failuresBelow : 0;

  const recentChanges = [...ratingChanges]
    .sort((a, b) => b.ratingUpdateTimeSeconds - a.ratingUpdateTimeSeconds)
    .slice(0, 10);

  let medianGain: number | null = null;
  let contestsNeeded: number | null = null;
  if (recentChanges.length >= 3) {
    medianGain = median(recentChanges.map((c) => c.newRating - c.oldRating));
    if (medianGain > 0 && gap > 0) {
      contestsNeeded = Math.ceil(gap / medianGain);
    }
  }

  return {
    rating: targetRating,
    current,
    gap,
    medianGain,
    contestsNeeded,
    ratedContests: ratingChanges.length,
    failuresBelow,
    combinedFailures,
    combinedShare,
    tags,
  };
}

export function analyze(
  digest: Digest,
  user: User,
  options: AnalyzeOptions = {},
): AnalysisResult {
  const rankBy = options.rankBy ?? RANK_BY;
  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  const refRating = Math.max(RATING_FLOOR, user.rating ?? DEFAULT_REF_RATING);
  const eligibilityCutoff = refRating + ELIGIBILITY_MARGIN;

  const bandMeta = new Map(digest.bands.map((b, idx) => [b.key, { band: b, idx }]));
  const bandLabels = new Map(digest.bands.map((b) => [b.key, b.label]));
  const bandOrder = new Map(digest.bands.map((b, idx) => [b.key, idx]));

  const bandTotals = new Map<string, { attempts: number; failures: number }>();
  const cellCounts = new Map<
    string,
    { tag: string; band: string; attempts: number; failures: number }
  >();

  for (const sub of digest.submissions) {
    if (!isCountedSubmission(sub.verdict)) {
      continue;
    }
    const band = assignBand(sub.rating, digest.bands);
    if (!band) {
      continue;
    }

    const failed = isFailureSubmission(sub.verdict);
    let bandTotal = bandTotals.get(band.key);
    if (!bandTotal) {
      bandTotal = { attempts: 0, failures: 0 };
      bandTotals.set(band.key, bandTotal);
    }

    for (const tag of sub.tags) {
      bandTotal.attempts++;
      if (failed) {
        bandTotal.failures++;
      }

      const cellKey = `${tag}\0${band.key}`;
      let cell = cellCounts.get(cellKey);
      if (!cell) {
        cell = { tag, band: band.key, attempts: 0, failures: 0 };
        cellCounts.set(cellKey, cell);
      }
      cell.attempts++;
      if (failed) {
        cell.failures++;
      }
    }
  }

  const cells: AnalysisCell[] = [];
  const grid: GridCell[] = [];
  for (const entry of cellCounts.values()) {
    grid.push({
      tag: entry.tag,
      band: entry.band,
      attempts: entry.attempts,
      failures: entry.failures,
    });
    if (entry.attempts < MIN_ATTEMPTS) {
      continue;
    }
    const totals = bandTotals.get(entry.band);
    const bandRate =
      totals && totals.attempts > 0 ? totals.failures / totals.attempts : 0;
    const rate = entry.failures / entry.attempts;
    const meta = bandMeta.get(entry.band);
    const eligible = meta ? meta.band.lower < eligibilityCutoff : false;

    cells.push({
      tag: entry.tag,
      band: entry.band,
      attempts: entry.attempts,
      failures: entry.failures,
      rate,
      bandRate,
      excess: rate - bandRate,
      eligible,
      thin: entry.attempts < SOLID_ATTEMPTS,
    });
  }

  const ranked = [...cells].sort((a, b) => compareCells(a, b, rankBy, bandOrder));
  const weak: WeakCell[] = ranked.slice(0, WEAK_LIST_SIZE).map((cell, index) => ({
    rank: index + 1,
    ...cell,
  }));

  const rankedEligible = ranked.filter((cell) => cell.eligible);
  const diagnosis = buildDiagnosis(
    digest.coverage.counted,
    rankedEligible,
    bandLabels,
  );

  const { next, nextMeta } = options.problemset
    ? buildNextTwenty(digest, user, diagnosis, options.problemset)
    : { next: [], nextMeta: null };

  const upsolve = options.contests
    ? buildUpsolve(digest, options.contests, nowSeconds).rows
    : [];

  const trend = buildTrend(digest, weak);

  const speed = options.contests
    ? buildSpeed(digest, options.contests, options.baseline ?? null)
    : [];

  return {
    coverage: {
      submissions: digest.coverage.fetched,
      counted: digest.coverage.counted,
      unrated: digest.coverage.unrated,
      aboveRange: digest.coverage.aboveRange,
      tags: digest.coverage.tags,
      cells: digest.coverage.cells,
      gridCells: digest.coverage.gridCells,
    },
    bands: digest.bands.map((b) => b.key),
    diagnosis,
    cells,
    grid,
    weak,
    next,
    nextMeta,
    upsolve,
    trend,
    speed,
  };
}
