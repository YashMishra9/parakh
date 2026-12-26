import { describe, expect, it } from "vitest";
import type { Contest, User, Verdict } from "../shared/types.js";
import {
  analyze,
  buildNextTwenty,
  buildSpeed,
  buildTargetPlan,
  buildTrend,
  buildUpsolve,
  formatPct,
  type Baseline,
} from "./analysis.js";
import type { ProblemsetPayload } from "./cache.js";
import { buildDigest, type DigestSubmission } from "./digest.js";

function makeUser(rating?: number): User {
  return rating === undefined
    ? { handle: "tester" }
    : { handle: "tester", rating };
}

let nextId = 1;
function makeSub(
  rating: number | null,
  tags: string[],
  verdict: Verdict | null = "WRONG_ANSWER",
  ts = 1_700_000_000,
): DigestSubmission {
  const id = nextId++;
  return {
    id,
    contestId: 1000,
    index: "A",
    name: `Problem ${id}`,
    rating,
    tags,
    verdict,
    ts,
    rel: null,
  };
}

function makeMany(
  count: number,
  rating: number | null,
  tags: string[],
  verdict: Verdict | null,
): DigestSubmission[] {
  return Array.from({ length: count }, () => makeSub(rating, tags, verdict));
}

describe("formatPct", () => {
  it("formats zero, tiny non-zero, normal, and full rates", () => {
    expect(formatPct(0)).toBe("0%");
    expect(formatPct(0.004)).toBe("<1%");
    expect(formatPct(22 / 24)).toBe("92%");
    expect(formatPct(1)).toBe("100%");
  });
});

describe("analyze", () => {
  it("skips a thin cell when a solid eligible cell exists", () => {
    const subs: DigestSubmission[] = [
      // Thin cell: 9/9 failures (100%)
      ...makeMany(9, 1200, ["number theory"], "WRONG_ANSWER"),
      // Solid cell: 11/12 failures (92%)
      ...makeMany(11, 1200, ["strings"], "WRONG_ANSWER"),
      ...makeMany(1, 1200, ["strings"], "OK"),
      // Filler counted submissions so total >= 30
      ...makeMany(10, 1000, ["dp"], "OK"),
    ];

    const digest = buildDigest(subs, 1400);
    const result = analyze(digest, makeUser(1400));

    expect(result.weak[0].tag).toBe("number theory");
    expect(result.weak[0].thin).toBe(true);
    expect(result.weak[1].tag).toBe("strings");
    expect(result.weak[1].thin).toBe(false);
    expect(result.diagnosis.kind).toBe("standard");
    expect(result.diagnosis.cell?.tag).toBe("strings");
    expect(result.diagnosis.sentence).toBe(
      "Your worst band is strings at 1200\u20131400: 92% failed over 12 attempts.",
    );
    expect(result.diagnosis.sentence.length).toBeLessThanOrEqual(120);
  });

  it("reports empty when no eligible cell has at least 5 attempts", () => {
    const subs: DigestSubmission[] = [
      ...makeMany(4, 800, ["implementation"], "WRONG_ANSWER"),
      ...makeMany(4, 1000, ["math"], "WRONG_ANSWER"),
      ...makeMany(4, 1200, ["greedy"], "WRONG_ANSWER"),
      ...makeMany(4, 1200, ["dp"], "WRONG_ANSWER"),
      // Solid cell above eligible cutoff (ref=1200, cutoff=1300, band 1400-1600 ineligible)
      ...makeMany(14, 1400, ["graphs"], "WRONG_ANSWER"),
    ];

    const digest = buildDigest(subs, 1200);
    const result = analyze(digest, makeUser(1200));

    expect(result.diagnosis.kind).toBe("empty");
    expect(result.diagnosis.cell).toBeNull();
    expect(result.diagnosis.sentence).toBe(
      "No tag has five attempts in a band you are expected to handle yet. The map is what exists so far.",
    );
    // Ineligible cell still appears in cells and weak list
    expect(result.weak[0].tag).toBe("graphs");
    expect(result.weak[0].eligible).toBe(false);
  });

  it("reports thin-history when counted submissions are under 30", () => {
    const subs: DigestSubmission[] = [
      ...makeMany(12, 1000, ["dp"], "WRONG_ANSWER"),
      ...makeMany(3, 1000, ["dp"], "SKIPPED"),
    ];

    const digest = buildDigest(subs, 1200);
    const result = analyze(digest, makeUser(1200));

    expect(result.coverage.submissions).toBe(15);
    expect(result.coverage.counted).toBe(12);
    expect(result.diagnosis.kind).toBe("thin-history");
    expect(result.diagnosis.cell).toBeNull();
    expect(result.diagnosis.sentence).toBe(
      "12 submissions is not enough to diagnose. Fifty is where it starts saying something.",
    );
  });

  it("reports small-sample when eligible cells exist but none has 10 attempts", () => {
    const subs: DigestSubmission[] = [
      ...makeMany(6, 1200, ["strings"], "WRONG_ANSWER"),
      ...makeMany(2, 1200, ["strings"], "OK"),
      // Unrated counted filler to pass the 30-submission threshold
      ...makeMany(22, null, ["implementation"], "OK"),
    ];

    const digest = buildDigest(subs, 1400);
    const result = analyze(digest, makeUser(1400));

    expect(result.diagnosis.kind).toBe("small-sample");
    expect(result.diagnosis.cell?.tag).toBe("strings");
    expect(result.diagnosis.sentence).toBe(
      "Your worst band is strings at 1200\u20131400: 75% failed over 8 attempts, which is a small sample.",
    );
  });

  it("reports clean when the top eligible solid cell has rate under 20%", () => {
    const subs: DigestSubmission[] = [
      ...makeMany(1, 1200, ["greedy"], "WRONG_ANSWER"),
      ...makeMany(9, 1200, ["greedy"], "OK"),
      ...makeMany(20, 1000, ["implementation"], "OK"),
    ];

    const digest = buildDigest(subs, 1400);
    const result = analyze(digest, makeUser(1400));

    expect(result.diagnosis.kind).toBe("clean");
    expect(result.diagnosis.cell?.tag).toBe("greedy");
    expect(result.diagnosis.sentence).toBe(
      "Nothing is failing badly. Your worst cell is greedy at 1200\u20131400, 10% over 10 attempts. The next gain is speed, not accuracy.",
    );
  });

  it("supports ranking by excess via options.rankBy", () => {
    const subs: DigestSubmission[] = [
      // Band 1000-1200: overall band rate low, strings very high excess
      ...makeMany(8, 1000, ["strings"], "WRONG_ANSWER"),
      ...makeMany(2, 1000, ["strings"], "OK"),
      ...makeMany(20, 1000, ["implementation"], "OK"),
      // Band 1200-1400: overall band rate very high, dp slightly above it
      ...makeMany(9, 1200, ["dp"], "WRONG_ANSWER"),
      ...makeMany(1, 1200, ["dp"], "OK"),
      ...makeMany(8, 1200, ["math"], "WRONG_ANSWER"),
      ...makeMany(2, 1200, ["math"], "OK"),
    ];

    const digest = buildDigest(subs, 1400);
    const byRate = analyze(digest, makeUser(1400), { rankBy: "rate" });
    const byExcess = analyze(digest, makeUser(1400), { rankBy: "excess" });

    expect(byRate.weak[0].tag).toBe("dp");
    expect(byExcess.weak[0].tag).toBe("strings");
  });

  it("sorts ties by attempts descending, then tag alphabetically", () => {
    const subs: DigestSubmission[] = [
      ...makeMany(10, 1000, ["graphs"], "WRONG_ANSWER"),
      ...makeMany(10, 1000, ["dp"], "WRONG_ANSWER"),
      ...makeMany(12, 1000, ["math"], "WRONG_ANSWER"),
    ];

    const digest = buildDigest(subs, 1400);
    const result = analyze(digest, makeUser(1400));

    expect(result.weak.map((c) => c.tag)).toEqual(["math", "dp", "graphs"]);
  });
});

describe("buildNextTwenty", () => {
  it("excludes touched problems, widens through rungs, and sorts deterministically", () => {
    const subs: DigestSubmission[] = [
      // Touched problem (even uncounted SKIPPED must exclude it)
      {
        id: 1,
        contestId: 100,
        index: "A",
        name: "Touched",
        rating: 2300,
        tags: ["strings"],
        verdict: "SKIPPED",
        ts: 1_700_000_000,
        rel: null,
      },
    ];
    const digest = buildDigest(subs, 2174);
    const problemset: ProblemsetPayload = {
      problems: [
        { contestId: 100, index: "A", name: "Touched", rating: 2300, tags: ["strings"] },
        { contestId: 200, index: "B", name: "Exact low", rating: 2300, tags: ["strings"] },
        { contestId: 150, index: "C", name: "Exact high", rating: 2300, tags: ["strings"] },
        { contestId: 300, index: "D", name: "Wider lower", rating: 2200, tags: ["strings"] },
        { contestId: 400, index: "E", name: "Other tag", rating: 2300, tags: ["dp"] },
        { contestId: 500, index: "F", name: "Unrated", tags: ["strings"] },
      ],
      problemStatistics: [
        { contestId: 200, index: "B", solvedCount: 100 },
        { contestId: 150, index: "C", solvedCount: 500 },
        { contestId: 300, index: "D", solvedCount: 999 },
      ],
    };

    const result = buildNextTwenty(
      digest,
      makeUser(2174),
      {
        kind: "standard",
        sentence: "",
        cell: { tag: "strings", band: "2200-2400", attempts: 24, failures: 22, rate: 22 / 24 },
      },
      problemset,
    );

    expect(result.nextMeta).toEqual({
      tag: "strings",
      target: 2300,
      widenedBy: 300,
      candidates: 3,
    });
    expect(result.next.map((p) => `${p.contestId}/${p.index}`)).toEqual([
      "300/D",
      "150/C",
      "200/B",
    ]);
    expect(result.next[0].url).toBe("https://codeforces.com/problemset/problem/300/D");
  });

  it("stops at the first rung with 20 candidates and uses 1300 for unrated handles", () => {
    const digest = buildDigest([], null);
    const problems = Array.from({ length: 22 }, (_, i) => ({
      contestId: 10 + i,
      index: "A",
      name: `P${i}`,
      rating: 1300,
      tags: ["math"],
    }));
    const stats = problems.map((p, i) => ({
      contestId: p.contestId,
      index: p.index,
      solvedCount: 1000 + i,
    }));
    const extra = { contestId: 999, index: "B", name: "Near", rating: 1200, tags: ["math"] };

    const result = buildNextTwenty(
      digest,
      makeUser(),
      {
        kind: "standard",
        sentence: "",
        cell: { tag: "math", band: "1200-1400", attempts: 10, failures: 8, rate: 0.8 },
      },
      { problems: [...problems, extra], problemStatistics: stats },
    );

    expect(result.nextMeta).toEqual({
      tag: "math",
      target: 1300,
      widenedBy: 0,
      candidates: 22,
    });
    expect(result.next).toHaveLength(20);
    expect(result.next[0].contestId).toBe(31);
  });

  it("returns empty list for empty and thin-history diagnoses", () => {
    const digest = buildDigest([], 1500);
    const empty = buildNextTwenty(
      digest,
      makeUser(1500),
      { kind: "empty", sentence: "", cell: null },
      { problems: [], problemStatistics: [] },
    );
    const thin = buildNextTwenty(
      digest,
      makeUser(1500),
      { kind: "thin-history", sentence: "", cell: null },
      { problems: [], problemStatistics: [] },
    );
    expect(empty).toEqual({ next: [], nextMeta: null });
    expect(thin).toEqual({ next: [], nextMeta: null });
  });
});

describe("buildUpsolve", () => {
  it("keeps latest unsolved in-contest failure, ignores practice, and drops solved-since problems", () => {
    const contests: Contest[] = [
      { id: 1, name: "Round 1", durationSeconds: 7200, startTimeSeconds: 1_700_000_000, phase: "FINISHED" },
    ];
    const now = 1_700_000_000 + 10 * 86_400;
    const subs: DigestSubmission[] = [
      // Unsolved in-contest failure with two attempts (keep most recent)
      { id: 1, contestId: 1, index: "C", name: "Unsolved", rating: 1800, tags: ["dp"], verdict: "WRONG_ANSWER", ts: 1_700_001_000, rel: 1000 },
      { id: 2, contestId: 1, index: "C", name: "Unsolved", rating: 1800, tags: ["dp"], verdict: "TIME_LIMIT_EXCEEDED", ts: 1_700_007_400, rel: 7400 },
      // Grace boundary exceeded (> 7200 + 300): practice failure, ignored
      { id: 3, contestId: 1, index: "D", name: "Practice", rating: 2000, tags: ["graphs"], verdict: "WRONG_ANSWER", ts: 1_700_007_600, rel: 7600 },
      // Failed in contest then solved later: excluded
      { id: 4, contestId: 1, index: "B", name: "Solved Later", rating: 1200, tags: ["math"], verdict: "WRONG_ANSWER", ts: 1_700_001_200, rel: 1200 },
      { id: 5, contestId: 1, index: "B", name: "Solved Later", rating: 1200, tags: ["math"], verdict: "OK", ts: 1_700_002_000, rel: 2000 },
      // Missing contest falls back to 10,800s duration
      { id: 6, contestId: 999, index: "A", name: "Missing Contest", rating: 1500, tags: ["greedy"], verdict: "RUNTIME_ERROR", ts: 1_700_010_000, rel: 10_900 },
    ];
    const digest = buildDigest(subs, 1800);
    const summary = buildUpsolve(digest, contests, now);

    expect(summary.inContestFailures).toBe(4);
    expect(summary.inContestProblems).toBe(3);
    expect(summary.rows.map((r) => `${r.contestId}/${r.index}`)).toEqual(["999/A", "1/C"]);
    expect(summary.rows[1].verdict).toBe("TIME_LIMIT_EXCEEDED");
    expect(summary.rows[1].contest).toBe("Round 1");
    expect(summary.rows[1].daysAgo).toBe(9);
  });
});

describe("buildTrend", () => {
  it("anchors disjoint 30d vs prev 60d windows on the user's most recent submission", () => {
    const lastSub = 1_652_600_000; // dormant account from May 2022
    const day = 86_400;
    const subs: DigestSubmission[] = [
      // strings: recent 2/5 = 40%, prev 4/5 = 80% -> -40pp (improving)
      ...makeMany(2, 1200, ["strings"], "WRONG_ANSWER").map((s) => ({ ...s, ts: lastSub - 5 * day })),
      ...makeMany(3, 1200, ["strings"], "OK").map((s, i) => ({ ...s, ts: i === 0 ? lastSub : lastSub - 10 * day })),
      ...makeMany(4, 1200, ["strings"], "WRONG_ANSWER").map((s) => ({ ...s, ts: lastSub - 40 * day })),
      ...makeMany(1, 1200, ["strings"], "OK").map((s) => ({ ...s, ts: lastSub - 60 * day })),
      // dp: recent < 5 attempts -> null rate & null chip
      ...makeMany(3, 1200, ["dp"], "WRONG_ANSWER").map((s) => ({ ...s, ts: lastSub - 5 * day })),
      ...makeMany(5, 1200, ["dp"], "OK").map((s) => ({ ...s, ts: lastSub - 50 * day })),
    ];
    const digest = buildDigest(subs, 1400);
    const weak = [
      { rank: 1, tag: "strings", band: "1200-1400", attempts: 10, failures: 6, rate: 0.6, bandRate: 0.5, excess: 0.1, eligible: true, thin: false },
      { rank: 2, tag: "strings", band: "1000-1200", attempts: 10, failures: 5, rate: 0.5, bandRate: 0.5, excess: 0, eligible: true, thin: false },
      { rank: 3, tag: "dp", band: "1200-1400", attempts: 8, failures: 3, rate: 0.375, bandRate: 0.5, excess: -0.125, eligible: true, thin: true },
    ];

    const trend = buildTrend(digest, weak);
    expect(trend).toHaveLength(2);
    expect(trend[0].tag).toBe("strings");
    expect(trend[0].deltaPp).toBe(-40);
    expect(trend[0].chip).toBe("improving");
    expect(trend[1].tag).toBe("dp");
    expect(trend[1].last30.rate).toBeNull();
    expect(trend[1].prev60.rate).toBe(0);
    expect(trend[1].deltaPp).toBeNull();
    expect(trend[1].chip).toBeNull();
  });
});

describe("buildSpeed", () => {
  it("computes median minutes from contest start and flags slow bands only with baseline and >= 8 solves", () => {
    const contests: Contest[] = [
      { id: 1, name: "Round 1", durationSeconds: 7200, phase: "FINISHED" },
    ];
    const subs: DigestSubmission[] = [];
    // 8 solves in 1200-1400 with rel = 60*10, 20, ..., 80 -> median = 45 min
    for (let i = 1; i <= 8; i++) {
      subs.push({
        id: i,
        contestId: 1,
        index: String(i),
        name: `P${i}`,
        rating: 1200,
        tags: ["implementation"],
        verdict: "OK",
        ts: 1_700_000_000 + i * 600,
        rel: i * 600,
      });
    }
    // Practice OK (rel > duration) and second OK on same problem must be ignored
    subs.push({
      id: 99,
      contestId: 1,
      index: "1",
      name: "P1 retry",
      rating: 1200,
      tags: ["implementation"],
      verdict: "OK",
      ts: 1_700_005_000,
      rel: 5000,
    });
    subs.push({
      id: 100,
      contestId: 1,
      index: "P",
      name: "Practice",
      rating: 1200,
      tags: ["implementation"],
      verdict: "OK",
      ts: 1_700_010_000,
      rel: 9000,
    });

    const digest = buildDigest(subs, 1400);
    const noBaseline = buildSpeed(digest, contests, null);
    expect(noBaseline).toEqual([
      {
        band: "1200-1400",
        solves: 8,
        medianMinutes: 45,
        fieldMinutes: null,
        multiple: null,
        slow: null,
      },
    ]);

    const baseline: Baseline = {
      generatedAt: "2026-12-26T00:00:00Z",
      contests: [1],
      bands: { "1200-1400": { minutes: 30, problems: 10, solves: 100 } },
    };
    const withBaseline = buildSpeed(digest, contests, baseline);
    expect(withBaseline[0].fieldMinutes).toBe(30);
    expect(withBaseline[0].multiple).toBe(1.5);
    expect(withBaseline[0].slow).toBe(true);
  });
});

describe("buildTargetPlan", () => {
  it("ranks tags below target by failures, computes needed problems, and uses last 10 contest gains", () => {
    const subs: DigestSubmission[] = [
      ...makeMany(16, 2200, ["implementation"], "WRONG_ANSWER"),
      ...makeMany(6, 2200, ["implementation"], "OK"),
      ...makeMany(10, 2000, ["math"], "WRONG_ANSWER"),
      ...makeMany(10, 2000, ["math"], "OK"),
      // Above target band (2400-2600) must be excluded
      ...makeMany(20, 2400, ["geometry"], "WRONG_ANSWER"),
    ];
    const digest = buildDigest(subs, 2174);
    const changes = Array.from({ length: 12 }, (_, i) => ({
      contestName: `R${i}`,
      oldRating: 2000,
      newRating: i < 2 ? 1800 : 2021,
      ratingUpdateTimeSeconds: 1_700_000_000 + i * 86_400,
    }));

    const plan = buildTargetPlan(digest, makeUser(2174), 2400, changes);
    expect(plan.failuresBelow).toBe(26);
    expect(plan.combinedFailures).toBe(26);
    expect(plan.tags.map((t) => t.tag)).toEqual(["implementation", "math"]);
    expect(plan.tags[0].needed).toBe(42);
    expect(plan.tags[1].needed).toBe(20);
    expect(plan.medianGain).toBe(21);
    expect(plan.contestsNeeded).toBe(11);
  });

  it("omits contestsNeeded when fewer than 3 rated contests or median gain <= 0", () => {
    const digest = buildDigest(makeMany(6, 1200, ["dp"], "WRONG_ANSWER"), 1200);
    const few = buildTargetPlan(digest, makeUser(1200), 1400, [
      { contestName: "R1", oldRating: 1200, newRating: 1250, ratingUpdateTimeSeconds: 100 },
    ]);
    expect(few.medianGain).toBeNull();
    expect(few.contestsNeeded).toBeNull();

    const flat = buildTargetPlan(digest, makeUser(1200), 1400, [
      { contestName: "R1", oldRating: 1200, newRating: 1190, ratingUpdateTimeSeconds: 100 },
      { contestName: "R2", oldRating: 1190, newRating: 1190, ratingUpdateTimeSeconds: 200 },
      { contestName: "R3", oldRating: 1190, newRating: 1200, ratingUpdateTimeSeconds: 300 },
    ]);
    expect(flat.medianGain).toBe(0);
    expect(flat.contestsNeeded).toBeNull();
  });
});
