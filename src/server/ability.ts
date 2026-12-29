import { MIN_ATTEMPTS } from "../shared/config.js";
import type { Contest } from "../shared/types.js";
import type { ProblemsetPayload } from "./cache.js";
import { isCountedSubmission, isFailureSubmission, type DigestSubmission } from "./digest.js";

export const RASCH_SCALE = 400;
export const PRIOR_SD = 200;
export const DEFAULT_PRIOR_MEAN = 1200;
export const INTERVAL_Z = 1.96;

const DEFAULT_CONTEST_DURATION_SECONDS = 10_800;
const CONTEST_GRACE_SECONDS = 300;
const SECONDS_PER_DAY = 86_400;
const SPEED_SKIP_MINUTES = 15;

export const PRESCRIPTION_COUNT = 10;
export const PRESCRIPTION_MIN_P = 0.55;
export const PRESCRIPTION_MAX_P = 0.78;
export const PRESCRIPTION_MAX_PER_TAG = 3;

export interface VerdictMix {
  wa: number;
  tle: number;
  mle: number;
  re: number;
  other: number;
  totalFailures: number;
  label: string;
}

export interface TagAbility {
  tag: string;
  ability: number;
  interval: number;
  low: number;
  high: number;
  attempts: number;
  solves: number;
  gap: number;
  lowConfidence: boolean;
  medianSolveMinutes: number | null;
  verdictMix: VerdictMix;
}

export interface SplitEvidence {
  contestAbility: number | null;
  contestAttempts: number;
  practiceAbility: number | null;
  practiceAttempts: number;
  diff: number | null;
  note: string | null;
}

export interface AbilityProfile {
  priorMean: number;
  priorSd: number;
  provisional: boolean;
  sentence: string;
  tags: TagAbility[];
  split: SplitEvidence;
}

export interface PrescriptionItem {
  contestId: number;
  index: string;
  name: string;
  rating: number;
  tag: string;
  tags: string[];
  p: number;
  gap: number;
  infoGain: number;
  score: number;
  gainLabel: "high" | "medium" | "steady";
  reason: string;
  url: string;
}

export interface PlanProblem {
  contestId: number;
  index: string;
  name: string;
  rating: number;
  tag: string;
  p: number;
  reason: string;
  isCheckpoint: boolean;
  url: string;
}

export interface PlanWeek {
  week: number;
  startDate: string;
  endDate: string;
  focus: string;
  problems: PlanProblem[];
  checkpoint: PlanProblem[];
}

export interface TrainingPlan {
  targetRating: number;
  weeks: PlanWeek[];
}

export interface ProgressEntry {
  tag: string;
  previous: number;
  current: number;
  delta: number;
  interval: number;
}

export interface ProgressReport {
  windowDays: number;
  hasPreviousFit: boolean;
  previousFitAt: string | null;
  moved: ProgressEntry[];
  unchangedCount: number;
  summary: string;
  upsolveRate: {
    solved: number;
    total: number;
    pct: number | null;
  };
}

interface Observation {
  difficulty: number;
  solved: 0 | 1;
}

export function solveProbability(ability: number, difficulty: number): number {
  const z = (ability - difficulty) / RASCH_SCALE;
  if (z >= 35) return 1;
  if (z <= -35) return 0;
  return 1 / (1 + Math.exp(-z));
}

/**
 * Maximum a posteriori estimate of a single Rasch ability parameter
 * with Gaussian prior N(priorMean, priorSd^2), solved via Newton-Raphson.
 * Strictly concave log-posterior guarantees a unique global maximum.
 */
export function fitOneAbility(
  observations: readonly Observation[],
  priorMean: number,
  priorSd = PRIOR_SD,
): { ability: number; interval: number; sd: number } {
  const priorPrec = 1 / (priorSd * priorSd);
  if (observations.length === 0) {
    const sd = priorSd;
    return {
      ability: Math.round(priorMean),
      interval: Math.round(INTERVAL_Z * sd),
      sd,
    };
  }

  let a = priorMean;
  const invScale = 1 / RASCH_SCALE;
  const invScaleSq = invScale * invScale;

  for (let iter = 0; iter < 25; iter++) {
    let gradSum = 0;
    let infoSum = 0;
    for (let i = 0; i < observations.length; i++) {
      const obs = observations[i];
      const p = solveProbability(a, obs.difficulty);
      gradSum += obs.solved - p;
      infoSum += p * (1 - p);
    }

    const grad = invScale * gradSum - (a - priorMean) * priorPrec;
    const fisher = invScaleSq * infoSum + priorPrec;
    let step = grad / fisher;
    if (step > 400) step = 400;
    if (step < -400) step = -400;
    a += step;
    if (Math.abs(step) < 1e-4) {
      break;
    }
  }

  let finalInfoSum = 0;
  for (let i = 0; i < observations.length; i++) {
    const p = solveProbability(a, observations[i].difficulty);
    finalInfoSum += p * (1 - p);
  }
  const fisher = invScaleSq * finalInfoSum + priorPrec;
  const sd = 1 / Math.sqrt(fisher);

  return {
    ability: Math.round(a),
    interval: Math.round(INTERVAL_Z * sd),
    sd,
  };
}

function problemKey(contestId: number, index: string): string {
  return `${contestId}/${index}`;
}

function problemUrl(contestId: number, index: string): string {
  return `https://codeforces.com/problemset/problem/${contestId}/${index}`;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function emptyVerdictMix(): VerdictMix {
  return {
    wa: 0,
    tle: 0,
    mle: 0,
    re: 0,
    other: 0,
    totalFailures: 0,
    label: "no failures",
  };
}

function finalizeVerdictMix(mix: VerdictMix): VerdictMix {
  if (mix.totalFailures === 0) {
    mix.label = "no failures";
    return mix;
  }
  const shareWa = mix.wa / mix.totalFailures;
  const shareTle = mix.tle / mix.totalFailures;
  const shareMle = mix.mle / mix.totalFailures;
  const shareRe = mix.re / mix.totalFailures;

  const parts: string[] = [];
  if (mix.wa > 0) parts.push(`${mix.wa} WA`);
  if (mix.tle > 0) parts.push(`${mix.tle} TLE`);
  if (mix.mle > 0) parts.push(`${mix.mle} MLE`);
  if (mix.re > 0) parts.push(`${mix.re} RE`);
  if (mix.other > 0) parts.push(`${mix.other} other`);

  let prefix = "mixed";
  if (shareTle >= 0.45 && shareTle >= shareWa) {
    prefix = "TLE-heavy";
  } else if (shareWa >= 0.45) {
    prefix = "WA-heavy";
  } else if (shareMle >= 0.45) {
    prefix = "MLE-heavy";
  } else if (shareRe >= 0.45) {
    prefix = "RE-heavy";
  }

  mix.label = `${prefix} \u00b7 ${parts.join(", ")}`;
  return mix;
}

function buildContestMap(contests: readonly Contest[]): Map<number, Contest> {
  const map = new Map<number, Contest>();
  for (const c of contests) {
    map.set(c.id, c);
  }
  return map;
}

function isInContest(
  sub: DigestSubmission,
  contestMap: ReadonlyMap<number, Contest>,
): boolean {
  if (sub.contestId == null || sub.rel == null || sub.rel < 0) {
    return false;
  }
  const duration =
    contestMap.get(sub.contestId)?.durationSeconds ??
    DEFAULT_CONTEST_DURATION_SECONDS;
  return sub.rel <= duration + CONTEST_GRACE_SECONDS;
}

function buildProfileSentence(
  rating: number | null,
  priorMean: number,
  tags: readonly TagAbility[],
  provisional: boolean,
): string {
  const ref = rating ?? priorMean;
  if (provisional) {
    return `Provisional profile based on your rating of ${ref} only.`;
  }
  const solid = tags.filter((t) => !t.lowConfidence);
  if (solid.length === 0) {
    return rating != null
      ? `Your rating is ${rating}. Not enough rated attempts per tag yet to separate your strengths from the prior.`
      : "Not enough rated attempts per tag yet to separate your strengths from the prior.";
  }

  const weakest = solid[0];
  const diff = Math.abs(ref - weakest.ability);
  const tagName = weakest.tag.charAt(0).toUpperCase() + weakest.tag.slice(1);
  if (weakest.ability < ref) {
    const rounded = Math.max(10, Math.round(diff / 10) * 10);
    return rating != null
      ? `Your rating is ${rating}. ${tagName} is your weakest at ${weakest.ability}, about ${rounded} points below it.`
      : `${tagName} is your weakest at ${weakest.ability}, about ${rounded} points below your ${priorMean} baseline.`;
  }
  return rating != null
    ? `Your rating is ${rating}. Every measured tag sits at or above it; ${weakest.tag} is lowest at ${weakest.ability}.`
    : `Every measured tag sits at or above your ${priorMean} baseline; ${weakest.tag} is lowest at ${weakest.ability}.`;
}

export function fitAbilityProfile(
  submissions: readonly DigestSubmission[],
  contestRating: number | null | undefined,
  options?: {
    contests?: readonly Contest[];
    provisional?: boolean;
    maxTs?: number;
  },
): AbilityProfile {
  const priorMean = contestRating ?? DEFAULT_PRIOR_MEAN;
  const contests = options?.contests ?? [];
  const contestMap = buildContestMap(contests);
  const maxTs = options?.maxTs;

  if (options?.provisional) {
    return {
      priorMean,
      priorSd: PRIOR_SD,
      provisional: true,
      sentence: buildProfileSentence(contestRating ?? null, priorMean, [], true),
      tags: [],
      split: {
        contestAbility: null,
        contestAttempts: 0,
        practiceAbility: null,
        practiceAttempts: 0,
        diff: null,
        note: null,
      },
    };
  }

  const obsByTag = new Map<string, Observation[]>();
  const solvesByTag = new Map<string, number>();
  const verdictsByTag = new Map<string, VerdictMix>();
  const contestObs: Observation[] = [];
  const practiceObs: Observation[] = [];
  const firstInContestOk = new Map<
    string,
    { rel: number; ts: number; id: number; tags: string[] }
  >();

  for (const sub of submissions) {
    if (maxTs !== undefined && sub.ts > maxTs) {
      continue;
    }
    if (!isCountedSubmission(sub.verdict)) {
      continue;
    }

    const failed = isFailureSubmission(sub.verdict);
    const inContest = isInContest(sub, contestMap);

    if (failed) {
      for (const tag of sub.tags) {
        let mix = verdictsByTag.get(tag);
        if (!mix) {
          mix = emptyVerdictMix();
          verdictsByTag.set(tag, mix);
        }
        mix.totalFailures++;
        if (sub.verdict === "WRONG_ANSWER") mix.wa++;
        else if (sub.verdict === "TIME_LIMIT_EXCEEDED") mix.tle++;
        else if (sub.verdict === "MEMORY_LIMIT_EXCEEDED") mix.mle++;
        else if (sub.verdict === "RUNTIME_ERROR") mix.re++;
        else mix.other++;
      }
    }

    if (
      !failed &&
      sub.verdict === "OK" &&
      sub.contestId != null &&
      sub.rel != null &&
      sub.rel >= 0
    ) {
      const contestObj = contestMap.get(sub.contestId);
      if (contestObj && sub.rel <= contestObj.durationSeconds) {
        const key = problemKey(sub.contestId, sub.index);
        const prev = firstInContestOk.get(key);
        if (
          !prev ||
          sub.rel < prev.rel ||
          (sub.rel === prev.rel && (sub.ts < prev.ts || (sub.ts === prev.ts && sub.id < prev.id)))
        ) {
          firstInContestOk.set(key, {
            rel: sub.rel,
            ts: sub.ts,
            id: sub.id,
            tags: sub.tags,
          });
        }
      }
    }

    if (sub.rating == null) {
      continue;
    }

    const solved: 0 | 1 = sub.verdict === "OK" ? 1 : 0;
    const obs: Observation = { difficulty: sub.rating, solved };

    if (inContest) {
      contestObs.push(obs);
    } else {
      practiceObs.push(obs);
    }

    for (const tag of sub.tags) {
      let list = obsByTag.get(tag);
      if (!list) {
        list = [];
        obsByTag.set(tag, list);
      }
      list.push(obs);
      if (solved === 1) {
        solvesByTag.set(tag, (solvesByTag.get(tag) ?? 0) + 1);
      }
    }
  }

  const solveMinutesByTag = new Map<string, number[]>();
  for (const solve of firstInContestOk.values()) {
    const minutes = solve.rel / 60;
    for (const tag of solve.tags) {
      let list = solveMinutesByTag.get(tag);
      if (!list) {
        list = [];
        solveMinutesByTag.set(tag, list);
      }
      list.push(minutes);
    }
  }

  const tags: TagAbility[] = [];
  for (const [tag, obs] of obsByTag) {
    const attempts = obs.length;
    const solves = solvesByTag.get(tag) ?? 0;
    const lowConfidence = attempts < MIN_ATTEMPTS;
    const fitted = lowConfidence
      ? {
          ability: Math.round(priorMean),
          interval: Math.round(INTERVAL_Z * PRIOR_SD),
        }
      : fitOneAbility(obs, priorMean, PRIOR_SD);

    const mix = finalizeVerdictMix(verdictsByTag.get(tag) ?? emptyVerdictMix());
    const mins = solveMinutesByTag.get(tag);
    const medianSolveMinutes =
      mins && mins.length > 0 ? Math.round(median(mins) * 10) / 10 : null;

    tags.push({
      tag,
      ability: fitted.ability,
      interval: fitted.interval,
      low: fitted.ability - fitted.interval,
      high: fitted.ability + fitted.interval,
      attempts,
      solves,
      gap: fitted.ability - Math.round(priorMean),
      lowConfidence,
      medianSolveMinutes,
      verdictMix: mix,
    });
  }

  tags.sort(
    (a, b) =>
      a.ability - b.ability ||
      b.attempts - a.attempts ||
      a.tag.toLowerCase().localeCompare(b.tag.toLowerCase()),
  );

  const contestFit =
    contestObs.length >= MIN_ATTEMPTS
      ? fitOneAbility(contestObs, priorMean, PRIOR_SD)
      : null;
  const practiceFit =
    practiceObs.length >= MIN_ATTEMPTS
      ? fitOneAbility(practiceObs, priorMean, PRIOR_SD)
      : null;

  let diff: number | null = null;
  let note: string | null = null;
  if (contestFit && practiceFit) {
    diff = contestFit.ability - practiceFit.ability;
    if (Math.abs(diff) > 100) {
      const higher = diff > 0 ? "contest" : "practice";
      const lower = diff > 0 ? "practice" : "contest";
      note = `Contest (${contestFit.ability}) and practice (${practiceFit.ability}) imply abilities ${Math.abs(diff)} points apart \u2014 you perform higher in ${higher} than in ${lower}.`;
    }
  }

  return {
    priorMean: Math.round(priorMean),
    priorSd: PRIOR_SD,
    provisional: false,
    sentence: buildProfileSentence(contestRating ?? null, Math.round(priorMean), tags, false),
    tags,
    split: {
      contestAbility: contestFit?.ability ?? null,
      contestAttempts: contestObs.length,
      practiceAbility: practiceFit?.ability ?? null,
      practiceAttempts: practiceObs.length,
      diff,
      note,
    },
  };
}

function gainLabel(infoGain: number): "high" | "medium" | "steady" {
  if (infoGain >= 0.22) return "high";
  if (infoGain >= 0.19) return "medium";
  return "steady";
}

function buildPrescriptionReason(
  p: number,
  tag: string,
  belowRating: number,
  infoGain: number,
): string {
  return `p=${p.toFixed(2)}, ${tag} is ${belowRating} below your rating, expected gain ${gainLabel(infoGain)}`;
}

interface CandidateEntry {
  contestId: number;
  index: string;
  name: string;
  rating: number;
  tag: string;
  tags: string[];
  p: number;
  belowRating: number;
  infoGain: number;
  score: number;
  solvedCount: number;
  url: string;
}

function buildTouchedSet(submissions: readonly DigestSubmission[]): Set<string> {
  const touched = new Set<string>();
  for (const sub of submissions) {
    if (sub.contestId != null) {
      touched.add(problemKey(sub.contestId, sub.index));
    }
  }
  return touched;
}

function buildSolvedCounts(problemset: ProblemsetPayload): Map<string, number> {
  const map = new Map<string, number>();
  for (const stat of problemset.problemStatistics) {
    if (stat.contestId != null) {
      map.set(problemKey(stat.contestId, stat.index), stat.solvedCount);
    }
  }
  return map;
}

function eligibleWeakTags(profile: AbilityProfile): TagAbility[] {
  return profile.tags.filter((t) => {
    if (t.lowConfidence) return false;
    if (t.ability >= profile.priorMean) return false;
    if (t.medianSolveMinutes != null && t.medianSolveMinutes < SPEED_SKIP_MINUTES) {
      return false;
    }
    return true;
  });
}

function collectCandidates(
  weakTags: readonly TagAbility[],
  priorMean: number,
  touched: ReadonlySet<string>,
  problemset: ProblemsetPayload,
  solvedCounts: ReadonlyMap<string, number>,
): CandidateEntry[] {
  const tagMap = new Map<string, TagAbility>();
  for (const t of weakTags) {
    tagMap.set(t.tag, t);
  }

  const candidates: CandidateEntry[] = [];
  for (const problem of problemset.problems) {
    if (problem.contestId == null || problem.rating == null) {
      continue;
    }
    const key = problemKey(problem.contestId, problem.index);
    if (touched.has(key)) {
      continue;
    }

    let weakestTag: TagAbility | null = null;
    for (const tag of problem.tags) {
      const entry = tagMap.get(tag);
      if (!entry) continue;
      if (!weakestTag || entry.ability < weakestTag.ability) {
        weakestTag = entry;
      }
    }
    if (!weakestTag) {
      continue;
    }

    const p = solveProbability(weakestTag.ability, problem.rating);
    if (p < PRESCRIPTION_MIN_P || p > PRESCRIPTION_MAX_P) {
      continue;
    }

    const belowRating = priorMean - weakestTag.ability;
    const infoGain = p * (1 - p);
    const score = infoGain * belowRating;

    candidates.push({
      contestId: problem.contestId,
      index: problem.index,
      name: problem.name,
      rating: problem.rating,
      tag: weakestTag.tag,
      tags: [...problem.tags],
      p,
      belowRating,
      infoGain,
      score,
      solvedCount: solvedCounts.get(key) ?? 0,
      url: problemUrl(problem.contestId, problem.index),
    });
  }

  candidates.sort(
    (a, b) =>
      b.score - a.score ||
      b.solvedCount - a.solvedCount ||
      a.contestId - b.contestId ||
      a.index.localeCompare(b.index),
  );
  return candidates;
}

function minRatingDistance(
  rating: number,
  chosenRatings: readonly number[],
): number {
  if (chosenRatings.length === 0) return Infinity;
  let best = Infinity;
  for (let i = 0; i < chosenRatings.length; i++) {
    const d = Math.abs(rating - chosenRatings[i]);
    if (d < best) best = d;
  }
  return best;
}

export function buildPrescription(
  profile: AbilityProfile,
  submissions: readonly DigestSubmission[],
  problemset: ProblemsetPayload,
): PrescriptionItem[] {
  if (profile.provisional) {
    return [];
  }
  const weakTags = eligibleWeakTags(profile);
  if (weakTags.length === 0) {
    return [];
  }

  const touched = buildTouchedSet(submissions);
  const solvedCounts = buildSolvedCounts(problemset);
  const candidates = collectCandidates(
    weakTags,
    profile.priorMean,
    touched,
    problemset,
    solvedCounts,
  );

  const picked: CandidateEntry[] = [];
  const usedKeys = new Set<string>();
  const countByTag = new Map<string, number>();
  const chosenRatings: number[] = [];
  const chosenByTag = new Map<string, number[]>();

  while (picked.length < PRESCRIPTION_COUNT) {
    const eligible = candidates.filter((c) => {
      if (usedKeys.has(problemKey(c.contestId, c.index))) return false;
      return (countByTag.get(c.tag) ?? 0) < PRESCRIPTION_MAX_PER_TAG;
    });
    if (eligible.length === 0) break;

    const topScore = eligible[0].score;
    const band = eligible.filter((c) => c.score >= topScore * 0.8);
    let best = band[0];
    let bestTagDist = minRatingDistance(
      best.rating,
      chosenByTag.get(best.tag) ?? [],
    );
    let bestGlobalDist = minRatingDistance(best.rating, chosenRatings);

    for (let i = 1; i < band.length; i++) {
      const c = band[i];
      const tagDist = minRatingDistance(c.rating, chosenByTag.get(c.tag) ?? []);
      const globalDist = minRatingDistance(c.rating, chosenRatings);
      if (
        tagDist > bestTagDist ||
        (tagDist === bestTagDist && globalDist > bestGlobalDist) ||
        (tagDist === bestTagDist &&
          globalDist === bestGlobalDist &&
          (c.score > best.score ||
            (c.score === best.score && c.solvedCount > best.solvedCount)))
      ) {
        best = c;
        bestTagDist = tagDist;
        bestGlobalDist = globalDist;
      }
    }

    picked.push(best);
    usedKeys.add(problemKey(best.contestId, best.index));
    countByTag.set(best.tag, (countByTag.get(best.tag) ?? 0) + 1);
    chosenRatings.push(best.rating);
    const list = chosenByTag.get(best.tag) ?? [];
    list.push(best.rating);
    chosenByTag.set(best.tag, list);
  }

  const abilityByTag = new Map<string, number>();
  for (const t of weakTags) {
    abilityByTag.set(t.tag, t.ability);
  }

  picked.sort(
    (a, b) =>
      (abilityByTag.get(a.tag) ?? 0) - (abilityByTag.get(b.tag) ?? 0) ||
      a.tag.localeCompare(b.tag) ||
      a.rating - b.rating ||
      b.score - a.score,
  );

  return picked.map((cand) => ({
    contestId: cand.contestId,
    index: cand.index,
    name: cand.name,
    rating: cand.rating,
    tag: cand.tag,
    tags: cand.tags,
    p: Math.round(cand.p * 100) / 100,
    gap: cand.belowRating,
    infoGain: Math.round(cand.infoGain * 1000) / 1000,
    score: Math.round(cand.score * 100) / 100,
    gainLabel: gainLabel(cand.infoGain),
    reason: buildPrescriptionReason(cand.p, cand.tag, cand.belowRating, cand.infoGain),
    url: cand.url,
  }));
}

function addDaysIso(baseDate: Date, offsetDays: number): string {
  const d = new Date(baseDate.getTime() + offsetDays * SECONDS_PER_DAY * 1000);
  return d.toISOString().slice(0, 10);
}

export function buildTrainingPlan(
  profile: AbilityProfile,
  submissions: readonly DigestSubmission[],
  problemset: ProblemsetPayload,
  nowSeconds = Math.floor(Date.now() / 1000),
): TrainingPlan {
  const targetRating = Math.min(
    4000,
    Math.ceil((profile.priorMean + 100) / 100) * 100,
  );
  if (profile.provisional) {
    return { targetRating, weeks: [] };
  }

  const weakTags = eligibleWeakTags(profile);
  const nonSpeedBlockedSolid = profile.tags.filter(
    (t) =>
      !t.lowConfidence &&
      (t.medianSolveMinutes == null || t.medianSolveMinutes >= SPEED_SKIP_MINUTES),
  );
  const orderedTags =
    weakTags.length > 0 ? weakTags : nonSpeedBlockedSolid.slice(0, 4);

  if (orderedTags.length === 0) {
    return { targetRating, weeks: [] };
  }

  const touched = buildTouchedSet(submissions);
  const used = new Set<string>();
  const solvedCounts = buildSolvedCounts(problemset);
  const baseDate = new Date(nowSeconds * 1000);

  const pickForTag = (
    tagEntry: TagAbility,
    count: number,
    targetP: number,
    weekRatings: number[],
    minP = PRESCRIPTION_MIN_P,
    maxP = PRESCRIPTION_MAX_P,
  ): PlanProblem[] => {
    const matching = problemset.problems
      .filter((problem) => {
        if (problem.contestId == null || problem.rating == null) return false;
        if (!problem.tags.includes(tagEntry.tag)) return false;
        const key = problemKey(problem.contestId, problem.index);
        if (touched.has(key) || used.has(key)) return false;
        const p = solveProbability(tagEntry.ability, problem.rating);
        return p >= minP && p <= maxP;
      })
      .map((problem) => {
        const contestId = problem.contestId as number;
        const key = problemKey(contestId, problem.index);
        const p = solveProbability(tagEntry.ability, problem.rating as number);
        return {
          contestId,
          index: problem.index,
          name: problem.name,
          rating: problem.rating as number,
          tag: tagEntry.tag,
          p,
          solvedCount: solvedCounts.get(key) ?? 0,
          dist: Math.abs(p - targetP),
        };
      })
      .sort(
        (a, b) =>
          a.dist - b.dist ||
          b.solvedCount - a.solvedCount ||
          a.contestId - b.contestId ||
          a.index.localeCompare(b.index),
      );

    // Bucket by difficulty rating so we spread picks across distinct ratings.
    const buckets = new Map<number, typeof matching>();
    for (const item of matching) {
      let bucket = buckets.get(item.rating);
      if (!bucket) {
        bucket = [];
        buckets.set(item.rating, bucket);
      }
      bucket.push(item);
    }

    const out: PlanProblem[] = [];
    const tagRatings: number[] = [];
    for (let k = 0; k < count; k++) {
      let chosenBucket: typeof matching | null = null;
      let bestTagDist = -1;
      let bestRatingDist = -1;
      let bestCandidateDist = Infinity;
      let bestSolved = -1;

      for (const [rating, bucket] of buckets) {
        if (bucket.length === 0) continue;
        const rDist = minRatingDistance(rating, weekRatings);
        const tDist = minRatingDistance(rating, tagRatings);
        const head = bucket[0];
        if (
          rDist > bestRatingDist ||
          (rDist === bestRatingDist && tDist > bestTagDist) ||
          (rDist === bestRatingDist &&
            tDist === bestTagDist &&
            head.dist < bestCandidateDist) ||
          (rDist === bestRatingDist &&
            tDist === bestTagDist &&
            head.dist === bestCandidateDist &&
            head.solvedCount > bestSolved)
        ) {
          chosenBucket = bucket;
          bestRatingDist = rDist;
          bestTagDist = tDist;
          bestCandidateDist = head.dist;
          bestSolved = head.solvedCount;
        }
      }

      if (!chosenBucket || chosenBucket.length === 0) break;
      const item = chosenBucket.shift()!;
      used.add(problemKey(item.contestId, item.index));
      weekRatings.push(item.rating);
      tagRatings.push(item.rating);
      const below = profile.priorMean - tagEntry.ability;
      out.push({
        contestId: item.contestId,
        index: item.index,
        name: item.name,
        rating: item.rating,
        tag: item.tag,
        p: Math.round(item.p * 100) / 100,
        reason:
          below > 0
            ? `p=${item.p.toFixed(2)}, ${item.tag} is ${below} below your rating`
            : `p=${item.p.toFixed(2)}, ${item.tag} maintenance`,
        isCheckpoint: false,
        url: problemUrl(item.contestId, item.index),
      });
    }
    return out;
  };

  const pickCheckpoint = (tagPool: readonly TagAbility[], count = 3): PlanProblem[] => {
    const tagSet = new Set(tagPool.map((t) => t.tag));
    const abilityByTag = new Map(tagPool.map((t) => [t.tag, t.ability]));
    const matching = problemset.problems
      .filter((problem) => {
        if (problem.contestId == null || problem.rating == null) return false;
        const key = problemKey(problem.contestId, problem.index);
        if (touched.has(key) || used.has(key)) return false;
        if (Math.abs(problem.rating - targetRating) > 100) return false;
        return problem.tags.some((tag) => tagSet.has(tag));
      })
      .map((problem) => {
        const contestId = problem.contestId as number;
        const key = problemKey(contestId, problem.index);
        const matchTag = problem.tags.find((t) => tagSet.has(t)) as string;
        const p = solveProbability(
          abilityByTag.get(matchTag) ?? profile.priorMean,
          problem.rating as number,
        );
        return {
          contestId,
          index: problem.index,
          name: problem.name,
          rating: problem.rating as number,
          tag: matchTag,
          p,
          diff: Math.abs((problem.rating as number) - targetRating),
          solvedCount: solvedCounts.get(key) ?? 0,
        };
      })
      .sort(
        (a, b) =>
          a.diff - b.diff ||
          b.solvedCount - a.solvedCount ||
          a.contestId - b.contestId ||
          a.index.localeCompare(b.index),
      );

    const out: PlanProblem[] = [];
    for (const item of matching.slice(0, count)) {
      used.add(problemKey(item.contestId, item.index));
      out.push({
        contestId: item.contestId,
        index: item.index,
        name: item.name,
        rating: item.rating,
        tag: item.tag,
        p: Math.round(item.p * 100) / 100,
        reason: `checkpoint at target ${targetRating}`,
        isCheckpoint: true,
        url: problemUrl(item.contestId, item.index),
      });
    }
    return out;
  };

  const t1 = orderedTags[0];
  const t2 = orderedTags[1];
  const t3 = orderedTags[2];
  const t4 = orderedTags[3];

  const byAscRating = (a: PlanProblem, b: PlanProblem) =>
    a.rating - b.rating ||
    a.tag.localeCompare(b.tag) ||
    a.contestId - b.contestId ||
    a.index.localeCompare(b.index);

  const w1Ratings: number[] = [];
  const week1Problems: PlanProblem[] = [
    ...(t1 ? pickForTag(t1, 4, 0.66, w1Ratings) : []),
    ...(t2 ? pickForTag(t2, 4, 0.66, w1Ratings) : []),
  ].sort(byAscRating);
  const week1Checkpoint = pickCheckpoint(orderedTags.slice(0, 2));

  const w2Ratings: number[] = [];
  const week2Problems: PlanProblem[] = [
    ...(t1 ? pickForTag(t1, 4, 0.64, w2Ratings) : []),
    ...(t2 ? pickForTag(t2, 4, 0.64, w2Ratings) : []),
    ...(t3 ? pickForTag(t3, 1, 0.6, w2Ratings, 0.52, 0.72) : []),
  ].sort(byAscRating);
  const week2Checkpoint = pickCheckpoint(orderedTags.slice(0, 3));

  const w3Ratings: number[] = [];
  const week3Problems: PlanProblem[] = [
    ...(t3 ? pickForTag(t3, 4, 0.65, w3Ratings) : []),
    ...(t4 ? pickForTag(t4, 4, 0.65, w3Ratings) : []),
  ].sort(byAscRating);
  const week3Checkpoint = pickCheckpoint(orderedTags.slice(2, 4).length > 0 ? orderedTags.slice(2, 4) : orderedTags.slice(0, 2));

  const w4Ratings: number[] = [];
  const week4Problems: PlanProblem[] = [];
  const mixPool = orderedTags.slice(0, 8);
  let idx = 0;
  while (week4Problems.length < 8 && mixPool.length > 0 && idx < 24) {
    const pick = pickForTag(mixPool[idx % mixPool.length], 1, 0.65, w4Ratings, 0.55, 0.75);
    if (pick.length > 0) {
      week4Problems.push(pick[0]);
    }
    idx++;
  }
  week4Problems.sort(byAscRating);
  const week4Checkpoint = pickCheckpoint(orderedTags.slice(0, 4));

  const weeks: PlanWeek[] = [
    {
      week: 1,
      startDate: addDaysIso(baseDate, 0),
      endDate: addDaysIso(baseDate, 6),
      focus: t2 ? `${t1.tag} and ${t2.tag}` : t1.tag,
      problems: week1Problems,
      checkpoint: week1Checkpoint,
    },
    {
      week: 2,
      startDate: addDaysIso(baseDate, 7),
      endDate: addDaysIso(baseDate, 13),
      focus: t3 ? `${t1.tag}, ${t2.tag}, plus ${t3.tag}` : t2 ? `${t1.tag} and ${t2.tag}` : t1.tag,
      problems: week2Problems,
      checkpoint: week2Checkpoint,
    },
    {
      week: 3,
      startDate: addDaysIso(baseDate, 14),
      endDate: addDaysIso(baseDate, 20),
      focus: t3 && t4 ? `${t3.tag} and ${t4.tag}` : t3 ? t3.tag : t1.tag,
      problems: week3Problems,
      checkpoint: week3Checkpoint,
    },
    {
      week: 4,
      startDate: addDaysIso(baseDate, 21),
      endDate: addDaysIso(baseDate, 27),
      focus: "mixed set at 0.65",
      problems: week4Problems,
      checkpoint: week4Checkpoint,
    },
  ];

  return { targetRating, weeks };
}

export function buildProgressReport(
  current: AbilityProfile,
  submissions: readonly DigestSubmission[],
  contestRating: number | null | undefined,
  options: {
    contests?: readonly Contest[];
    nowSeconds: number;
    hasPreviousFit: boolean;
    previousFitAt: string | null;
    upsolveSolved: number;
    upsolveTotal: number;
  },
): ProgressReport {
  const cutoffTs = options.nowSeconds - 30 * SECONDS_PER_DAY;
  const past = fitAbilityProfile(submissions, contestRating, {
    contests: options.contests,
    maxTs: cutoffTs,
  });

  const pastMap = new Map<string, TagAbility>();
  for (const t of past.tags) {
    pastMap.set(t.tag, t);
  }

  const moved: ProgressEntry[] = [];
  let unchangedCount = 0;

  for (const cur of current.tags) {
    if (cur.lowConfidence) {
      continue;
    }
    const prev = pastMap.get(cur.tag);
    if (!prev || prev.lowConfidence) {
      unchangedCount++;
      continue;
    }
    const delta = cur.ability - prev.ability;
    if (Math.abs(delta) > cur.interval) {
      moved.push({
        tag: cur.tag,
        previous: prev.ability,
        current: cur.ability,
        delta,
        interval: cur.interval,
      });
    } else {
      unchangedCount++;
    }
  }

  moved.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  const upsolvePct =
    options.upsolveTotal > 0
      ? Math.round((options.upsolveSolved / options.upsolveTotal) * 100)
      : null;

  let summary: string;
  if (moved.length === 0) {
    summary = "no measurable change";
  } else {
    summary = `${moved.length} ${moved.length === 1 ? "tag" : "tags"} moved beyond interval width in the last 30 days.`;
  }

  return {
    windowDays: 30,
    hasPreviousFit: options.hasPreviousFit,
    previousFitAt: options.previousFitAt,
    moved,
    unchangedCount,
    summary,
    upsolveRate: {
      solved: options.upsolveSolved,
      total: options.upsolveTotal,
      pct: upsolvePct,
    },
  };
}
