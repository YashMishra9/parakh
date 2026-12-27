import crypto from "node:crypto";
import {
  analyze,
  buildNextTwenty,
  loadBaseline,
  type AnalysisResult,
} from "./analysis.js";
import {
  getContests,
  getProblems,
  getSubmissions,
  getUser,
  readCache,
} from "./cache.js";
import { CACHE_TTLS } from "../shared/config.js";
import type { Contest, User } from "../shared/types.js";
import type { ProblemsetPayload } from "./cache.js";
import type { DigestSubmission } from "./digest.js";
import { CfError, HandleNotFound, RateLimitedError } from "./cf/client.js";
import { buildDigest } from "./digest.js";

export const JOB_TTL_MS = 10 * 60 * 1000;

export type JobState = "queued" | "running" | "done" | "error";
export type JobStage = "submissions" | "problems" | "tags" | "picking";

export interface FullAnalysis extends AnalysisResult {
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

async function runJob(job: JobRecord): Promise<void> {
  job.state = "running";
  job.stage = "submissions";
  job.updatedAt = Date.now();

  try {
    const userRes = await getUser(job.handle);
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
    const baseline = loadBaseline();
    const digest = buildDigest(subsRes.payload, userRes.payload.rating ?? null);
    const core = analyze(digest, userRes.payload, {
      contests: contestsRes.payload,
      baseline,
      nowSeconds,
    });

    job.stage = "picking";
    job.updatedAt = Date.now();
    const { next, nextMeta } = buildNextTwenty(
      digest,
      userRes.payload,
      core.diagnosis,
      problemsetRes.payload,
    );

    const sources = [userRes, subsRes, problemsetRes, contestsRes];
    const staleSources = sources.filter((source) => source.stale);
    const cacheStatus = staleSources.length > 0 ? "stale" : "fresh";
    const ageSeconds =
      staleSources.length > 0
        ? Math.max(...staleSources.map((source) => source.ageSeconds))
        : subsRes.ageSeconds;

    job.result = {
      handle: userRes.payload.handle,
      generatedAt: new Date(nowSeconds * 1000).toISOString(),
      cache: {
        status: cacheStatus,
        ageSeconds,
      },
      user: {
        handle: userRes.payload.handle,
        rating: userRes.payload.rating ?? null,
        maxRating: userRes.payload.maxRating ?? null,
        rank: userRes.payload.rank ?? null,
        maxRank: userRes.payload.maxRank ?? null,
        registeredAt:
          userRes.payload.registrationTimeSeconds != null
            ? new Date(userRes.payload.registrationTimeSeconds * 1000)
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
      next,
      nextMeta,
      upsolve: core.upsolve,
      trend: core.trend,
      speed: core.speed,
      target: null,
    };
    job.state = "done";
  } catch (err) {
    const mapped = mapAnalysisError(err);
    job.mappedError = mapped;
    job.error = toJobError(mapped);
    job.state = "error";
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
  const baseline = loadBaseline();
  const digest = buildDigest(subsHit.payload, userHit.payload.rating ?? null);
  const core = analyze(digest, userHit.payload, {
    contests: contestsHit.payload,
    baseline,
    nowSeconds,
  });
  const { next, nextMeta } = buildNextTwenty(
    digest,
    userHit.payload,
    core.diagnosis,
    psHit.payload,
  );

  return {
    handle: userHit.payload.handle,
    generatedAt: new Date(nowSeconds * 1000).toISOString(),
    cache: {
      status: "fresh",
      ageSeconds: Math.max(0, nowSeconds - subsHit.fetchedAt),
    },
    user: {
      handle: userHit.payload.handle,
      rating: userHit.payload.rating ?? null,
      maxRating: userHit.payload.maxRating ?? null,
      rank: userHit.payload.rank ?? null,
      maxRank: userHit.payload.maxRank ?? null,
      registeredAt:
        userHit.payload.registrationTimeSeconds != null
          ? new Date(userHit.payload.registrationTimeSeconds * 1000)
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
    next,
    nextMeta,
    upsolve: core.upsolve,
    trend: core.trend,
    speed: core.speed,
    target: null,
  };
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
