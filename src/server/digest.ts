import { assignBand, bandCeiling, bands, type Band } from "../shared/bands.js";
import { MIN_ATTEMPTS } from "../shared/config.js";
import type { Submission, Verdict } from "../shared/types.js";

export const UNCOUNTED_VERDICTS: ReadonlySet<string> = new Set([
  "SKIPPED",
  "TESTING",
  "SUBMITTED",
]);

export const DROPPED_TAGS: ReadonlySet<string> = new Set(["*special"]);

export const isCountedSubmission = (
  verdict: Verdict | string | null | undefined,
): boolean => verdict != null && verdict !== "" && !UNCOUNTED_VERDICTS.has(verdict);

export const isFailureSubmission = (
  verdict: Verdict | string | null | undefined,
): boolean => isCountedSubmission(verdict) && verdict !== "OK";

export interface DigestSubmission {
  id: number;
  contestId: number | null;
  index: string;
  name: string;
  rating: number | null;
  tags: string[];
  verdict: Verdict | null;
  ts: number;
  rel: number | null;
}

export interface DigestCoverage {
  fetched: number;
  counted: number;
  unrated: number;
  aboveRange: number;
  tags: number;
  cells: number;
  gridCells: number;
  firstSubmissionAt: string | null;
  lastSubmissionAt: string | null;
}

export interface Digest {
  ceiling: number;
  bands: Band[];
  submissions: DigestSubmission[];
  coverage: DigestCoverage;
}

export function compactSubmission(raw: Submission): DigestSubmission {
  const tags = (raw.problem.tags ?? []).filter((tag) => !DROPPED_TAGS.has(tag));
  return {
    id: raw.id,
    contestId: raw.contestId ?? raw.problem.contestId ?? null,
    index: raw.problem.index,
    name: raw.problem.name,
    rating: raw.problem.rating ?? null,
    tags,
    verdict: raw.verdict ?? null,
    ts: raw.creationTimeSeconds,
    rel: raw.relativeTimeSeconds ?? null,
  };
}

function toIsoDate(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toISOString().slice(0, 10);
}

export function buildDigest(
  submissions: readonly DigestSubmission[],
  refRating?: number | null,
): Digest {
  const ceiling = bandCeiling(refRating);
  const bandList = bands(refRating);

  let counted = 0;
  let unrated = 0;
  let aboveRange = 0;
  let minTs = Infinity;
  let maxTs = -Infinity;

  const tagsSeen = new Set<string>();
  const cellAttempts = new Map<string, number>();

  for (const sub of submissions) {
    if (sub.ts < minTs) {
      minTs = sub.ts;
    }
    if (sub.ts > maxTs) {
      maxTs = sub.ts;
    }

    if (!isCountedSubmission(sub.verdict)) {
      continue;
    }
    counted++;

    for (const tag of sub.tags) {
      tagsSeen.add(tag);
    }

    if (sub.rating == null) {
      unrated++;
      continue;
    }
    if (sub.rating > ceiling) {
      aboveRange++;
      continue;
    }

    const band = assignBand(sub.rating, bandList);
    if (!band) {
      aboveRange++;
      continue;
    }

    for (const tag of sub.tags) {
      const cellKey = `${tag}\0${band.key}`;
      cellAttempts.set(cellKey, (cellAttempts.get(cellKey) ?? 0) + 1);
    }
  }

  let cells = 0;
  for (const attempts of cellAttempts.values()) {
    if (attempts >= MIN_ATTEMPTS) {
      cells++;
    }
  }

  return {
    ceiling,
    bands: bandList,
    submissions: [...submissions],
    coverage: {
      fetched: submissions.length,
      counted,
      unrated,
      aboveRange,
      tags: tagsSeen.size,
      cells,
      gridCells: cellAttempts.size,
      firstSubmissionAt: Number.isFinite(minTs) ? toIsoDate(minTs) : null,
      lastSubmissionAt: Number.isFinite(maxTs) ? toIsoDate(maxTs) : null,
    },
  };
}
