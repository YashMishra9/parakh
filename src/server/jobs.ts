import crypto from "node:crypto";
import {
  buildPrescription,
  buildProgressReport,
  buildTrainingPlan,
  fitAbilityProfile,
  type AbilityProfile,
  type PrescriptionItem,
  type ProgressReport,
  type TrainingPlan,
} from "./ability.js";
import {
  analyze,
  buildUpsolve,
  loadBaseline,
  type AnalysisResult,
} from "./analysis.js";
import {
  getContests,
  getProblems,
  getSubmissions,
  getUser,
  readCache,
  writeCache,
} from "./cache.js";
import { CACHE_TTLS } from "../shared/config.js";
import type { Contest, User } from "../shared/types.js";
import type { ProblemsetPayload } from "./cache.js";
import type { DigestSubmission } from "./digest.js";
import { CfError, HandleNotFound, RateLimitedError } from "./cf/client.js";
import { buildDigest } from "./digest.js";

export const JOB_TTL_MS = 10 * 60 * 1000;
const FIT_HISTORY_TTL_SECONDS = 10 * 365 * 86_400;

export type JobState = "queued" | "running" | "done" | "error";
export type JobStage = "submissions" | "problems" | "tags" | "picking";

interface StoredFit {
  generatedAt: string;
  tags: Array<{ tag: string; ability: number; interval: number }>;
}

export interface FullAnalysis extends Omit<AnalysisResult, "next" | "nextMeta"> {
  handle: string;
  generatedAt: string;
  cache: {
    status: "fresh" | "stale";
    ageSeconds: number;
  };
  user: {
    handle: string;
    rating: number | null;
    maxRating: number | null;
    rank: string | null;
    maxRank: string | null;
    registeredAt: string | null;
    lastSubmissionAt: string | null;
  };
  profile: AbilityProfile;
  prescription: PrescriptionItem[];
  plan: TrainingPlan;
  progress: ProgressReport;
  target: null;
}

export interface MappedError {
  status: number;
  code: string;
  body: Record<string, unknown>;
  retryAfterSeconds?: number;
  id?: string;
}

export interface JobError {
  code: string;
  status: number;
  retryAfterSeconds?: number;
  id?: string;
}

export interface JobSnapshot {
  state: JobState;
  stage: JobStage;
  fetched: number;
  result?: FullAnalysis;
  error?: JobError;
}

interface JobRecord {
  id: string;
  handle: string;
  handleKey: string;
  state: JobState;
  stage: JobStage;
  fetched: number;
  result?: FullAnalysis;
  error?: JobError;
  mappedError?: MappedError;
  createdAt: number;
  updatedAt: number;
  promise: Promise<void>;
  resolveDone: () => void;
}

const jobs = new Map<string, JobRecord>();
const activeByHandle = new Map<string, string>();

export function mapAnalysisError(err: unknown): MappedError {
  if (err instanceof HandleNotFound) {
    return {
      status: 404,
      code: "HANDLE_NOT_FOUND",
      body: { error: { code: "HANDLE_NOT_FOUND" } },
    };
  }

  if (
    err instanceof RateLimitedError ||
    (err instanceof CfError &&
      err.comment.toLowerCase().includes("call limit exceeded"))
  ) {
    return {
      status: 503,
      code: "RATE_LIMITED",
      retryAfterSeconds: 60,
      body: { error: { code: "RATE_LIMITED", retryAfterSeconds: 60 } },
    };
  }

  if (err instanceof CfError) {
    return {
      status: 503,
      code: "FETCH_FAILED",
      body: { code: "FETCH_FAILED" },
    };
  }

  const id = crypto.randomBytes(4).toString("hex");
  const stack = err instanceof Error ? err.stack ?? err.message : String(err);
  console.error(`[error] ${id}\n${stack}`);
  return {
    status: 500,
    code: "INTERNAL",
    id,
    body: { code: "INTERNAL", id },
  };
}

function pruneExpiredJobs(now = Date.now()): void {
  for (const [id, job] of jobs) {
    const isFinished = job.state === "done" || job.state === "error";
    if (isFinished && now - job.updatedAt >= JOB_TTL_MS) {
      jobs.delete(id);
      if (activeByHandle.get(job.handleKey) === id) {
        activeByHandle.delete(job.handleKey);
      }
    }
  }
}

function toJobError(mapped: MappedError): JobError {
  const error: JobError = {
    code: mapped.code,
    status: mapped.status,
  };
  if (mapped.retryAfterSeconds !== undefined) {
    error.retryAfterSeconds = mapped.retryAfterSeconds;
  }
  if (mapped.id !== undefined) {
    error.id = mapped.id;
  }
  return error;
}

function buildProvisionalAnalysis(
  user: User,
  nowSeconds: number,
  ageSeconds: number,
): FullAnalysis {
  const profile = fitAbilityProfile([], user.rating ?? null, {
    provisional: true,
  });
  const targetRating = Math.min(
    4000,
    Math.ceil((profile.priorMean + 100) / 100) * 100,
  );
  return {
    handle: user.handle,
    generatedAt: new Date(nowSeconds * 1000).toISOString(),
    cache: {
      status: "stale",
      ageSeconds,
    },
    user: {
      handle: user.handle,
      rating: user.rating ?? null,
      maxRating: user.maxRating ?? null,
      rank: user.rank ?? null,
      maxRank: user.maxRank ?? null,
      registeredAt:
        user.registrationTimeSeconds != null
          ? new Date(user.registrationTimeSeconds * 1000)
              .toISOString()
              .slice(0, 10)
          : null,
      lastSubmissionAt: null,
    },
    coverage: {
      submissions: 0,
      counted: 0,
      unrated: 0,
      aboveRange: 0,
      tags: 0,
      cells: 0,
      gridCells: 0,
    },
    bands: [],
    diagnosis: {
      kind: "empty",
      sentence: profile.sentence,
      cell: null,
    },
    cells: [],
    grid: [],
    weak: [],
    upsolve: [],
    trend: [],
    speed: [],
    profile,
    prescription: [],
    plan: { targetRating, weeks: [] },
    progress: {
      windowDays: 30,
      hasPreviousFit: false,
      previousFitAt: null,
      moved: [],
      unchangedCount: 0,
      summary: "no measurable change",
      upsolveRate: { solved: 0, total: 0, pct: null },
    },
    target: null,
  };
}

function assembleFullAnalysis(
  user: User,
  submissions: readonly DigestSubmission[],
  problemset: ProblemsetPayload,
  contests: readonly Contest[],
  nowSeconds: number,
  cacheStatus: "fresh" | "stale",
  ageSeconds: number,
  persistFit: boolean,
): FullAnalysis {
  const lower = user.handle.toLowerCase();
  const fitKey = `fit:${lower}`;
  const prevFitHit = readCache<StoredFit>(fitKey, FIT_HISTORY_TTL_SECONDS);

  const baseline = loadBaseline();
  const digest = buildDigest(submissions, user.rating ?? null);
  const core = analyze(digest, user, {
    contests,
    baseline,
    nowSeconds,
  });
  const upsolveSummary = buildUpsolve(digest, contests, nowSeconds);
  const upsolveTotal = upsolveSummary.inContestProblems;
  const upsolveSolved = Math.max(0, upsolveTotal - upsolveSummary.rows.length);

  const profile = fitAbilityProfile(submissions, user.rating ?? null, {
    contests,
  });
  const prescription = buildPrescription(profile, submissions, problemset);
  const plan = buildTrainingPlan(profile, submissions, problemset, nowSeconds);
  const progress = buildProgressReport(profile, submissions, user.rating ?? null, {
    contests,
    nowSeconds,
    hasPreviousFit: prevFitHit != null,
    previousFitAt: prevFitHit?.payload.generatedAt ?? null,
    upsolveSolved,
    upsolveTotal,
  });

  const generatedAt = new Date(nowSeconds * 1000).toISOString();
  if (persistFit) {
    writeCache<StoredFit>(fitKey, {
      generatedAt,
      tags: profile.tags.map((t) => ({
        tag: t.tag,
        ability: t.ability,
        interval: t.interval,
      })),
    });
  }

  return {
    handle: user.handle,
    generatedAt,
    cache: {
      status: cacheStatus,
      ageSeconds,
    },
    user: {
      handle: user.handle,
      rating: user.rating ?? null,
      maxRating: user.maxRating ?? null,
      rank: user.rank ?? null,
      maxRank: user.maxRank ?? null,
      registeredAt:
        user.registrationTimeSeconds != null
          ? new Date(user.registrationTimeSeconds * 1000)
              .toISOString()
              .slice(0, 10)
          : null,
      lastSubmissionAt: digest.coverage.lastSubmissionAt,
    },
    coverage: core.coverage,
    bands: core.bands,
    diagnosis: core.diagnosis,
    cells: core.cells,
    grid: core.grid,
    weak: core.weak,
    upsolve: core.upsolve,
    trend: core.trend,
    speed: core.speed,
    profile,
    prescription,
    plan,
    progress,
    target: null,
  };
}

async function runJob(job: JobRecord): Promise<void> {
  job.state = "running";
  job.stage = "submissions";
  job.updatedAt = Date.now();

  let loadedUser: User | null = null;
  try {
    const userRes = await getUser(job.handle);
    loadedUser = userRes.payload;
    const subsRes = await getSubmissions(job.handle, (count) => {
      job.fetched = count;
      job.updatedAt = Date.now();
    });
    job.fetched = subsRes.payload.length;

    job.stage = "problems";
    job.updatedAt = Date.now();
    const problemsetRes = await getProblems();
    const contestsRes = await getContests();

    job.stage = "tags";
    job.updatedAt = Date.now();
    const nowSeconds = Math.floor(Date.now() / 1000);

    const sources = [userRes, subsRes, problemsetRes, contestsRes];
    const staleSources = sources.filter((source) => source.stale);
    const cacheStatus = staleSources.length > 0 ? "stale" : "fresh";
    const ageSeconds =
      staleSources.length > 0
        ? Math.max(...staleSources.map((source) => source.ageSeconds))
        : subsRes.ageSeconds;

    job.stage = "picking";
    job.updatedAt = Date.now();

    job.result = assembleFullAnalysis(
      userRes.payload,
      subsRes.payload,
      problemsetRes.payload,
      contestsRes.payload,
      nowSeconds,
      cacheStatus,
      ageSeconds,
      true,
    );
    job.state = "done";
  } catch (err) {
    if (loadedUser && !(err instanceof HandleNotFound)) {
      const nowSeconds = Math.floor(Date.now() / 1000);
      job.result = buildProvisionalAnalysis(loadedUser, nowSeconds, 0);
      job.state = "done";
    } else {
      const mapped = mapAnalysisError(err);
      job.mappedError = mapped;
      job.error = toJobError(mapped);
      job.state = "error";
    }
  } finally {
    job.updatedAt = Date.now();
    if (activeByHandle.get(job.handleKey) === job.id) {
      activeByHandle.delete(job.handleKey);
    }
    job.resolveDone();
  }
}

export function getFreshCachedAnalysis(handle: string): FullAnalysis | null {
  const lower = handle.trim().toLowerCase();
  const userHit = readCache<User>(`info:${lower}`, CACHE_TTLS.info);
  const subsHit = readCache<DigestSubmission[]>(`status:${lower}`, CACHE_TTLS.status);
  const psHit = readCache<ProblemsetPayload>("problemset", CACHE_TTLS.problemset);
  const contestsHit = readCache<Contest[]>("contests", CACHE_TTLS.contests);

  if (
    !userHit || userHit.stale ||
    !subsHit || subsHit.stale ||
    !psHit || psHit.stale ||
    !contestsHit || contestsHit.stale
  ) {
    return null;
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  return assembleFullAnalysis(
    userHit.payload,
    subsHit.payload,
    psHit.payload,
    contestsHit.payload,
    nowSeconds,
    "fresh",
    Math.max(0, nowSeconds - subsHit.fetchedAt),
    false,
  );
}

export function startOrGetJob(handle: string): { jobId: string } {
  pruneExpiredJobs();
  const trimmed = handle.trim();
  const handleKey = trimmed.toLowerCase();

  const existingId = activeByHandle.get(handleKey);
  if (existingId) {
    const existing = jobs.get(existingId);
    if (existing && (existing.state === "queued" || existing.state === "running")) {
      return { jobId: existing.id };
    }
    activeByHandle.delete(handleKey);
  }

  const id = crypto.randomBytes(8).toString("hex");
  let resolveDone!: () => void;
  const promise = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });

  const now = Date.now();
  const record: JobRecord = {
    id,
    handle: trimmed,
    handleKey,
    state: "queued",
    stage: "submissions",
    fetched: 0,
    createdAt: now,
    updatedAt: now,
    promise,
    resolveDone,
  };

  jobs.set(id, record);
  activeByHandle.set(handleKey, id);

  setImmediate(() => {
    void runJob(record);
  });

  return { jobId: id };
}

export function getJob(id: string): JobSnapshot | null {
  pruneExpiredJobs();
  const job = jobs.get(id);
  if (!job) {
    return null;
  }

  const snapshot: JobSnapshot = {
    state: job.state,
    stage: job.stage,
    fetched: job.fetched,
  };
  if (job.state === "done" && job.result) {
    snapshot.result = job.result;
  }
  if (job.state === "error" && job.error) {
    snapshot.error = job.error;
  }
  return snapshot;
}

export async function waitForJob(
  id: string,
  timeoutMs: number,
): Promise<
  | { kind: "done"; result: FullAnalysis }
  | { kind: "error"; mapped: MappedError }
  | { kind: "timeout" }
> {
  const job = jobs.get(id);
  if (!job) {
    return { kind: "timeout" };
  }

  if (job.state !== "done" && job.state !== "error") {
    let timer: NodeJS.Timeout | undefined;
    const timedOut = await Promise.race([
      job.promise.then(() => false),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(true), timeoutMs);
      }),
    ]);
    if (timer) {
      clearTimeout(timer);
    }
    if (timedOut) {
      return { kind: "timeout" };
    }
  }

  if (job.state === "done" && job.result) {
    return { kind: "done", result: job.result };
  }
  return {
    kind: "error",
    mapped:
      job.mappedError ?? {
        status: 503,
        code: "FETCH_FAILED",
        body: { code: "FETCH_FAILED" },
      },
  };
}
