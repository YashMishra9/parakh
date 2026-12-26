import { delay, enqueue, singleFlight } from "./queue.js";

const BASE_URL = "https://codeforces.com/api/";
const USER_AGENT = "parakh/0.1";
const TIMEOUT_MS = 20_000;
const RETRY_DELAYS_MS = [3_000, 9_000] as const;

export type CfParams = Record<string, string | number | boolean>;

interface CfResponse<T> {
  status: "OK" | "FAILED";
  comment?: string;
  result?: T;
}

export class CfError extends Error {
  readonly comment: string;
  readonly method: string;
  readonly httpStatus?: number;

  constructor(comment: string, method: string, httpStatus?: number) {
    super(comment || `Codeforces API error on ${method}`);
    this.name = "CfError";
    this.comment = comment;
    this.method = method;
    this.httpStatus = httpStatus;
  }
}

export class HandleNotFound extends CfError {
  constructor(comment: string, method: string, httpStatus?: number) {
    super(comment, method, httpStatus);
    this.name = "HandleNotFound";
  }
}

export class RateLimitedError extends CfError {
  constructor(comment: string, method: string, httpStatus?: number) {
    super(comment, method, httpStatus);
    this.name = "RateLimitedError";
  }
}

function buildQuery(params?: CfParams): string {
  if (!params) {
    return "";
  }
  const search = new URLSearchParams();
  const keys = Object.keys(params).sort();
  for (const key of keys) {
    search.set(key, String(params[key]));
  }
  return search.toString();
}

function formatParams(query: string): string {
  return query.length > 0 ? query : "-";
}

function logRequest(
  method: string,
  query: string,
  ms: number,
  status: string,
): void {
  console.log(`[cf] ${method} ${formatParams(query)} ${ms}ms ${status}`);
}

export async function cf<T>(method: string, params?: CfParams): Promise<T> {
  const query = buildQuery(params);
  const key = query.length > 0 ? `${method}?${query}` : method;
  const url = `${BASE_URL}${key}`;
  const maxAttempts = RETRY_DELAYS_MS.length + 1;

  return singleFlight(key, async () => {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      let shouldRetry = false;
      let retryError: unknown;

      const value = await enqueue(async (): Promise<{ ok: true; result: T } | { ok: false }> => {
        const startedAt = Date.now();
        let res: Response;
        try {
          res = await fetch(url, {
            headers: {
              "User-Agent": USER_AGENT,
              Accept: "application/json",
            },
            signal: AbortSignal.timeout(TIMEOUT_MS),
          });
        } catch (err) {
          const ms = Date.now() - startedAt;
          const message = err instanceof Error ? err.message : String(err);
          logRequest(method, query, ms, `ERROR ${message}`);
          shouldRetry = true;
          retryError = new CfError(message, method);
          return { ok: false };
        }

        const ms = Date.now() - startedAt;
        const text = await res.text();
        let body: CfResponse<T> | null = null;
        try {
          body = JSON.parse(text) as CfResponse<T>;
        } catch {
          body = null;
        }

        if (body && body.status === "OK") {
          logRequest(method, query, ms, `${res.status} OK`);
          return { ok: true, result: body.result as T };
        }

        if (body && body.status === "FAILED") {
          const comment = body.comment ?? "Codeforces API request failed";
          logRequest(method, query, ms, `${res.status} FAILED ${comment}`);
          const lower = comment.toLowerCase();

          if (lower.includes("call limit exceeded")) {
            shouldRetry = true;
            retryError = new RateLimitedError(comment, method, res.status);
            return { ok: false };
          }
          if (lower.includes("not found")) {
            throw new HandleNotFound(comment, method, res.status);
          }
          throw new CfError(comment, method, res.status);
        }

        if (res.status >= 500) {
          logRequest(method, query, ms, `${res.status} HTTP_ERROR`);
          shouldRetry = true;
          retryError = new CfError(`HTTP ${res.status}`, method, res.status);
          return { ok: false };
        }

        logRequest(method, query, ms, `${res.status} INVALID_RESPONSE`);
        throw new CfError(`HTTP ${res.status}: unexpected response`, method, res.status);
      });

      if (value.ok) {
        return value.result;
      }

      if (!shouldRetry || attempt === maxAttempts) {
        throw retryError instanceof Error
          ? retryError
          : new CfError(`Request failed for ${method}`, method);
      }

      await delay(RETRY_DELAYS_MS[attempt - 1]);
    }

    throw new CfError(`Request failed for ${method}`, method);
  });
}
