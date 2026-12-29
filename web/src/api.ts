import type { FullAnalysis, JobSnapshot, TargetPlan } from "./types.js";

export class ApiError extends Error {
  status: number;
  constructor(status: number) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}

export async function startAnalysis(
  handle: string,
): Promise<{ jobId: string; result?: FullAnalysis }> {
  const res = await fetch("/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ handle }),
  });
  if (!res.ok) {
    throw new ApiError(res.status);
  }
  return (await res.json()) as { jobId: string; result?: FullAnalysis };
}

export async function fetchJob(jobId: string): Promise<JobSnapshot> {
  const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`);
  if (!res.ok) {
    throw new ApiError(res.status);
  }
  return (await res.json()) as JobSnapshot;
}

export async function fetchTarget(
  handle: string,
  rating: number,
): Promise<{ ok: true; data: TargetPlan } | { ok: false; code: string; status: number }> {
  const res = await fetch(
    `/api/target/${encodeURIComponent(handle)}?rating=${encodeURIComponent(String(rating))}`,
  );
  if (!res.ok) {
    let code = "FETCH_FAILED";
    try {
      const body = (await res.json()) as { code?: string; error?: { code?: string } };
      code = body.error?.code ?? body.code ?? code;
    } catch {
      // keep default
    }
    return { ok: false, code, status: res.status };
  }
  return { ok: true, data: (await res.json()) as TargetPlan };
}
