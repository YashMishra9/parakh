import { describe, expect, it, vi } from "vitest";
import { CfError, HandleNotFound, RateLimitedError } from "./cf/client.js";
import { mapAnalysisError } from "./jobs.js";

describe("mapAnalysisError", () => {
  it("maps HandleNotFound to 404 exact body", () => {
    const mapped = mapAnalysisError(
      new HandleNotFound("handles: User with handle x not found", "user.info", 400),
    );
    expect(mapped.status).toBe(404);
    expect(mapped.body).toEqual({ error: { code: "HANDLE_NOT_FOUND" } });
  });

  it("maps RateLimitedError and Call limit exceeded CfError to 503 RATE_LIMITED", () => {
    const a = mapAnalysisError(
      new RateLimitedError("Call limit exceeded", "user.status", 503),
    );
    const b = mapAnalysisError(
      new CfError("Call limit exceeded", "user.info", 400),
    );
    expect(a.status).toBe(503);
    expect(a.body).toEqual({
      error: { code: "RATE_LIMITED", retryAfterSeconds: 60 },
    });
    expect(b.status).toBe(503);
    expect(b.body).toEqual({
      error: { code: "RATE_LIMITED", retryAfterSeconds: 60 },
    });
  });

  it("maps other CfError to 503 FETCH_FAILED", () => {
    const mapped = mapAnalysisError(new CfError("HTTP 502", "user.status", 502));
    expect(mapped.status).toBe(503);
    expect(mapped.body).toEqual({ code: "FETCH_FAILED" });
  });

  it("maps unexpected errors to 500 INTERNAL with an 8-char id and logs stack", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const mapped = mapAnalysisError(new Error("boom"));
    expect(mapped.status).toBe(500);
    expect(mapped.code).toBe("INTERNAL");
    expect(typeof mapped.id).toBe("string");
    expect(mapped.id).toHaveLength(8);
    expect(mapped.body).toEqual({ code: "INTERNAL", id: mapped.id });
    expect(spy).toHaveBeenCalledOnce();
    spy.mockRestore();
  });
});
