import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import Database from "better-sqlite3";
import { CACHE_TTLS, MAX_PAGES, PAGE_SIZE } from "../shared/config.js";
import type {
  Contest,
  Problem,
  ProblemStatistics,
  RatingChange,
  Submission,
  User,
} from "../shared/types.js";
import { cf, HandleNotFound } from "./cf/client.js";
import { compactSubmission, type DigestSubmission } from "./digest.js";

export interface CacheRead<T> {
  payload: T;
  fetchedAt: number;
  stale: boolean;
}

export interface CacheResult<T> extends CacheRead<T> {
  ageSeconds: number;
}

export interface ProblemsetPayload {
  problems: Problem[];
  problemStatistics: ProblemStatistics[];
}

interface CacheRow {
  fetched_at: number;
  payload: Buffer;
}

let dbInstance: Database.Database | null = null;
let dbPathInUse: string | null = null;

function ensureWritableDir(dir: string): boolean {
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.accessSync(dir, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export function resolveCachePath(): string {
  const candidates: string[] = [];
  const envDir = process.env.DATA_DIR?.trim();
  if (envDir) {
    candidates.push(path.resolve(envDir));
  }
  candidates.push(path.resolve(process.cwd(), "data"));
  candidates.push(path.join(os.tmpdir(), "parakh-data"));

  for (const dir of candidates) {
    if (ensureWritableDir(dir)) {
      return path.join(dir, "cache.db");
    }
  }
  return path.join(os.tmpdir(), "cache.db");
}

function getDb(): Database.Database {
  if (dbInstance && dbPathInUse && fs.existsSync(dbPathInUse)) {
    return dbInstance;
  }
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore close error on deleted/stale handle
    }
    dbInstance = null;
    dbPathInUse = null;
  }

  const dbPath = resolveCachePath();
  const db = new Database(dbPath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS cache (
      key        TEXT PRIMARY KEY,
      fetched_at INTEGER NOT NULL,
      payload    BLOB NOT NULL
    );
  `);
  dbInstance = db;
  dbPathInUse = dbPath;
  return db;
}

export function initCache(): string {
  getDb();
  return dbPathInUse as string;
}

export function closeCache(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
    dbPathInUse = null;
  }
}

function nowUnix(): number {
  return Math.floor(Date.now() / 1000);
}

export function readCache<T>(key: string, ttlSeconds: number): CacheRead<T> | null {
  const row = getDb()
    .prepare("SELECT fetched_at, payload FROM cache WHERE key = ?")
    .get(key) as CacheRow | undefined;

  if (!row) {
    return null;
  }

  const raw = zlib.gunzipSync(row.payload).toString("utf8");
  const payload = JSON.parse(raw) as T;
  const stale = nowUnix() - row.fetched_at >= ttlSeconds;

  return {
    payload,
    fetchedAt: row.fetched_at,
    stale,
  };
}

export function writeCache<T>(key: string, payload: T): number {
  const fetchedAt = nowUnix();
  const compressed = zlib.gzipSync(Buffer.from(JSON.stringify(payload), "utf8"));
  getDb()
    .prepare(
      `INSERT INTO cache (key, fetched_at, payload)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET fetched_at = excluded.fetched_at, payload = excluded.payload`,
    )
    .run(key, fetchedAt, compressed);
  return fetchedAt;
}

async function fetchWithCache<T>(
  key: string,
  ttlSeconds: number,
  fetcher: () => Promise<T>,
): Promise<CacheResult<T>> {
  const cached = readCache<T>(key, ttlSeconds);
  if (cached && !cached.stale) {
    return {
      ...cached,
      ageSeconds: Math.max(0, nowUnix() - cached.fetchedAt),
    };
  }

  try {
    const payload = await fetcher();
    const fetchedAt = writeCache(key, payload);
    return {
      payload,
      fetchedAt,
      stale: false,
      ageSeconds: 0,
    };
  } catch (err) {
    if (cached) {
      const ageSeconds = Math.max(0, nowUnix() - cached.fetchedAt);
      const reason = err instanceof Error ? err.message : String(err);
      console.warn(`[cache] ${key} refetch failed (${reason}); serving stale (${ageSeconds}s old)`);
      return {
        payload: cached.payload,
        fetchedAt: cached.fetchedAt,
        stale: true,
        ageSeconds,
      };
    }
    throw err;
  }
}

function stripUser(raw: User): User {
  const user: User = { handle: raw.handle };
  if (raw.rating !== undefined) user.rating = raw.rating;
  if (raw.maxRating !== undefined) user.maxRating = raw.maxRating;
  if (raw.rank !== undefined) user.rank = raw.rank;
  if (raw.maxRank !== undefined) user.maxRank = raw.maxRank;
  if (raw.registrationTimeSeconds !== undefined) {
    user.registrationTimeSeconds = raw.registrationTimeSeconds;
  }
  return user;
}

function stripProblem(raw: Problem): Problem {
  const problem: Problem = {
    index: raw.index,
    name: raw.name,
    tags: (raw.tags ?? []).filter((tag) => tag !== "*special"),
  };
  if (raw.contestId !== undefined) problem.contestId = raw.contestId;
  if (raw.rating !== undefined) problem.rating = raw.rating;
  return problem;
}

function stripProblemStat(raw: ProblemStatistics): ProblemStatistics {
  const stat: ProblemStatistics = {
    index: raw.index,
    solvedCount: raw.solvedCount,
  };
  if (raw.contestId !== undefined) stat.contestId = raw.contestId;
  return stat;
}

function stripContest(raw: Contest): Contest {
  const contest: Contest = {
    id: raw.id,
    name: raw.name,
    durationSeconds: raw.durationSeconds,
    phase: raw.phase,
  };
  if (raw.startTimeSeconds !== undefined) {
    contest.startTimeSeconds = raw.startTimeSeconds;
  }
  return contest;
}

export function getUser(handle: string): Promise<CacheResult<User>> {
  const key = `info:${handle.toLowerCase()}`;
  return fetchWithCache(key, CACHE_TTLS.info, async () => {
    const users = await cf<User[]>("user.info", { handles: handle });
    const first = users[0];
    if (!first) {
      throw new HandleNotFound(
        `handles: User with handle ${handle} not found`,
        "user.info",
      );
    }
    return stripUser(first);
  });
}

export function getSubmissions(
  handle: string,
  onProgress?: (fetched: number) => void,
): Promise<CacheResult<DigestSubmission[]>> {
  const key = `status:${handle.toLowerCase()}`;
  return fetchWithCache(key, CACHE_TTLS.status, async () => {
    const collected: DigestSubmission[] = [];

    for (let page = 0; page < MAX_PAGES; page++) {
      const from = page * PAGE_SIZE + 1;
      const chunk = await cf<Submission[]>("user.status", {
        handle,
        from,
        count: PAGE_SIZE,
      });

      for (const raw of chunk) {
        collected.push(compactSubmission(raw));
      }
      onProgress?.(collected.length);

      if (chunk.length < PAGE_SIZE) {
        break;
      }
    }

    return collected;
  });
}

export function getProblems(): Promise<CacheResult<ProblemsetPayload>> {
  return fetchWithCache("problemset", CACHE_TTLS.problemset, async () => {
    const result = await cf<{
      problems: Problem[];
      problemStatistics: ProblemStatistics[];
    }>("problemset.problems");
    return {
      problems: result.problems.map(stripProblem),
      problemStatistics: result.problemStatistics.map(stripProblemStat),
    };
  });
}

function stripRatingChange(raw: RatingChange): RatingChange {
  return {
    contestName: raw.contestName,
    oldRating: raw.oldRating,
    newRating: raw.newRating,
    ratingUpdateTimeSeconds: raw.ratingUpdateTimeSeconds,
  };
}

export function getContests(): Promise<CacheResult<Contest[]>> {
  return fetchWithCache("contests", CACHE_TTLS.contests, async () => {
    const contests = await cf<Contest[]>("contest.list", { gym: false });
    return contests.map(stripContest);
  });
}

export function getRating(handle: string): Promise<CacheResult<RatingChange[]>> {
  const key = `rating:${handle.toLowerCase()}`;
  return fetchWithCache(key, CACHE_TTLS.rating, async () => {
    const changes = await cf<RatingChange[]>("user.rating", { handle });
    return changes.map(stripRatingChange);
  });
}
