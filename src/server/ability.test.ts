import { describe, expect, it } from "vitest";
import type { Contest, Verdict } from "../shared/types.js";
import type { ProblemsetPayload } from "./cache.js";
import type { DigestSubmission } from "./digest.js";
import {
  buildPrescription,
  buildProgressReport,
  buildTrainingPlan,
  fitAbilityProfile,
  PRESCRIPTION_MAX_P,
  PRESCRIPTION_MAX_PER_TAG,
  PRESCRIPTION_MIN_P,
  solveProbability,
} from "./ability.js";

let nextId = 1;
function makeSub(
  rating: number | null,
  tags: string[],
  verdict: Verdict = "OK",
  ts = 1_700_000_000,
  opts?: { contestId?: number; index?: string; rel?: number | null },
): DigestSubmission {
  const id = nextId++;
  return {
    id,
    contestId: opts?.contestId ?? 1000 + id,
    index: opts?.index ?? "A",
    name: `Problem ${id}`,
    rating,
    tags,
    verdict,
    ts,
    rel: opts?.rel ?? null,
  };
}

describe("Rasch ability model", () => {
  it("estimates higher ability for tags solved above prior and lower for failed tags", () => {
    const subs: DigestSubmission[] = [];
    // Strong in dp: solves 2200s and 2400s
    for (let i = 0; i < 20; i++) {
      subs.push(makeSub(2200, ["dp"], "OK"));
    }
    for (let i = 0; i < 10; i++) {
      subs.push(makeSub(2400, ["dp"], "OK"));
    }
    // Weak in strings: fails 1800s and 2000s, mostly WA
    for (let i = 0; i < 16; i++) {
      subs.push(makeSub(1900, ["strings"], "WRONG_ANSWER"));
    }
    for (let i = 0; i < 4; i++) {
      subs.push(makeSub(1900, ["strings"], "TIME_LIMIT_EXCEEDED"));
    }
    for (let i = 0; i < 4; i++) {
      subs.push(makeSub(1700, ["strings"], "OK"));
    }
    // Multi-tag problem counts in both
    for (let i = 0; i < 6; i++) {
      subs.push(makeSub(2000, ["dp", "trees"], "OK"));
    }
    // Sparse tag (< 5 attempts): shares prior and marked low confidence
    subs.push(makeSub(3000, ["fft"], "OK"));
    subs.push(makeSub(3000, ["fft"], "OK"));

    const profile = fitAbilityProfile(subs, 2000);
    const byTag = new Map(profile.tags.map((t) => [t.tag, t]));

    const strings = byTag.get("strings")!;
    const dp = byTag.get("dp")!;
    const trees = byTag.get("trees")!;
    const fft = byTag.get("fft")!;

    expect(strings.ability).toBeLessThan(2000);
    expect(dp.ability).toBeGreaterThan(2000);
    expect(trees.attempts).toBe(6);
    expect(trees.lowConfidence).toBe(false);

    // Regularised: 30 solves above prior should stay sane, not jump to 3400
    expect(dp.ability).toBeLessThan(2800);

    // Ordered ascending by ability
    expect(profile.tags[0].tag).toBe("strings");

    // Intervals are positive and tighten with more attempts
    expect(strings.interval).toBeGreaterThan(0);
    expect(dp.interval).toBeGreaterThan(0);
    expect(dp.interval).toBeLessThan(fft.interval);

    // Low confidence tag shares global prior
    expect(fft.lowConfidence).toBe(true);
    expect(fft.ability).toBe(2000);

    // Verdict mix preserved
    expect(strings.verdictMix.label).toContain("WA-heavy");
    expect(strings.verdictMix.wa).toBe(16);
    expect(strings.verdictMix.tle).toBe(4);
  });

  it("is deterministic across two runs on the same fixture", () => {
    const subs: DigestSubmission[] = [
      ...Array.from({ length: 12 }, () => makeSub(1900, ["graphs"], "WRONG_ANSWER")),
      ...Array.from({ length: 8 }, () => makeSub(1800, ["graphs"], "OK")),
    ];
    const a = fitAbilityProfile(subs, 2000);
    const b = fitAbilityProfile(subs, 2000);
    expect(a).toEqual(b);
  });

  it("flags contest vs practice split when more than 100 points apart", () => {
    const contests: Contest[] = [
      { id: 500, name: "Round 500", durationSeconds: 7200, phase: "FINISHED" },
    ];
    const subs: DigestSubmission[] = [
      ...Array.from({ length: 15 }, (_, i) =>
        makeSub(2200, ["dp"], "OK", 1_700_000_000 + i, {
          contestId: 500,
          index: `C${i}`,
          rel: 1200 + i * 60,
        }),
      ),
      ...Array.from({ length: 15 }, (_, i) =>
        makeSub(1700, ["dp"], "WRONG_ANSWER", 1_700_001_000 + i, {
          contestId: 900,
          index: `P${i}`,
          rel: null,
        }),
      ),
    ];
    const profile = fitAbilityProfile(subs, 1900, { contests });
    expect(profile.split.diff).not.toBeNull();
    expect(Math.abs(profile.split.diff!)).toBeGreaterThan(100);
    expect(profile.split.note).toContain("points apart");
  });

  it("fits 10,000 submissions well under 300ms", () => {
    const tagsPool = ["dp", "math", "greedy", "graphs", "strings", "trees", "geometry", "bitmasks"];
    const subs: DigestSubmission[] = Array.from({ length: 10_000 }, (_, i) =>
      makeSub(
        800 + (i % 15) * 200,
        [tagsPool[i % tagsPool.length], tagsPool[(i + 3) % tagsPool.length]],
        i % 3 === 0 ? "OK" : "WRONG_ANSWER",
        1_700_000_000 + i * 10,
      ),
    );
    const start = performance.now();
    const profile = fitAbilityProfile(subs, 2000);
    const elapsedMs = performance.now() - start;
    expect(profile.tags.length).toBe(8);
    expect(elapsedMs).toBeLessThan(300);
  });

  it("prescribes up to 10 unsolved problems in [0.55, 0.78], max 3 per tag, skipping fast tags", () => {
    const contests: Contest[] = [
      { id: 700, name: "Round 700", durationSeconds: 7200, phase: "FINISHED" },
    ];
    const subs: DigestSubmission[] = [
      // Weak in strings, graphs, trees, math; fast (<15m) in math
      ...Array.from({ length: 20 }, () => makeSub(1900, ["strings"], "WRONG_ANSWER")),
      ...Array.from({ length: 20 }, () => makeSub(1900, ["graphs"], "WRONG_ANSWER")),
      ...Array.from({ length: 20 }, () => makeSub(1900, ["trees"], "WRONG_ANSWER")),
      ...Array.from({ length: 20 }, () => makeSub(1900, ["dp"], "WRONG_ANSWER")),
      ...Array.from({ length: 15 }, () => makeSub(1900, ["math"], "WRONG_ANSWER")),
      // Fast median solve time in math (< 15 min)
      ...Array.from({ length: 3 }, (_, i) =>
        makeSub(1500, ["math"], "OK", 1_700_000_000, {
          contestId: 700,
          index: `M${i}`,
          rel: 480, // 8 minutes
        }),
      ),
      // Already attempted problem (should never be recommended)
      makeSub(1600, ["strings"], "WRONG_ANSWER", 1_700_000_000, {
        contestId: 9000,
        index: "A",
      }),
    ];

    const profile = fitAbilityProfile(subs, 2100, { contests });
    const problemset: ProblemsetPayload = {
      problems: [
        { contestId: 9000, index: "A", name: "Already Attempted", rating: 1600, tags: ["strings"] },
        ...["strings", "graphs", "trees", "dp", "math"].flatMap((tag, tIdx) =>
          Array.from({ length: 12 }, (_, i) => ({
            contestId: 9100 + tIdx * 20 + i,
            index: "B",
            name: `${tag} practice ${i}`,
            rating: 1400 + (i % 5) * 100,
            tags: [tag],
          })),
        ),
      ],
      problemStatistics: [],
    };

    const rx = buildPrescription(profile, subs, problemset);
    expect(rx.length).toBe(10);

    const perTag = new Map<string, number>();
    for (const item of rx) {
      expect(item.contestId).not.toBe(9000);
      expect(item.tag).not.toBe("math");
      expect(item.p).toBeGreaterThanOrEqual(PRESCRIPTION_MIN_P);
      expect(item.p).toBeLessThanOrEqual(PRESCRIPTION_MAX_P);
      expect(item.reason).toContain("below your rating");
      perTag.set(item.tag, (perTag.get(item.tag) ?? 0) + 1);
    }
    for (const count of perTag.values()) {
      expect(count).toBeLessThanOrEqual(PRESCRIPTION_MAX_PER_TAG);
    }

    const plan = buildTrainingPlan(profile, subs, problemset, 1_700_000_000);
    expect(plan.weeks.length).toBe(4);
    expect(plan.weeks[0].problems.length).toBeGreaterThan(0);
    expect(plan.weeks[0].startDate).toBe("2023-11-14");
    expect(plan.weeks[0].checkpoint.length).toBeLessThanOrEqual(3);
  });

  it("reports no measurable change when history has not moved in 30 days", () => {
    const subs: DigestSubmission[] = [
      ...Array.from({ length: 15 }, () =>
        makeSub(2000, ["strings"], "WRONG_ANSWER", 1_650_000_000),
      ),
    ];
    const current = fitAbilityProfile(subs, 2000);
    const report = buildProgressReport(current, subs, 2000, {
      nowSeconds: 1_700_000_000,
      hasPreviousFit: true,
      previousFitAt: "2023-11-14T00:00:00.000Z",
      upsolveSolved: 4,
      upsolveTotal: 10,
    });
    expect(report.moved).toEqual([]);
    expect(report.summary).toBe("no measurable change");
    expect(report.upsolveRate.pct).toBe(40);
  });

  it("computes solveProbability accurately at equal rating", () => {
    expect(solveProbability(2000, 2000)).toBeCloseTo(0.5, 6);
  });

  it("spreads ratings across a week ascending with no adjacent duplicates when a wide pool exists", () => {
    const subs: DigestSubmission[] = [
      ...Array.from({ length: 20 }, () => makeSub(1900, ["strings"], "WRONG_ANSWER")),
      ...Array.from({ length: 20 }, () => makeSub(1900, ["graphs"], "WRONG_ANSWER")),
    ];
    const profile = fitAbilityProfile(subs, 2100);
    // Fitted ability for 20 WA at 1900 (prior 2100) is ~1560; [0.55, 0.78] spans ~1060..1480.
    const ratings = [1100, 1150, 1200, 1250, 1300, 1350, 1400, 1450];
    const problems = [
      ...ratings.map((r, i) => ({
        contestId: 9500 + i,
        index: "A",
        name: `strings ${r}`,
        rating: r,
        tags: ["strings"],
      })),
      ...ratings.map((r, i) => ({
        contestId: 9600 + i,
        index: "B",
        name: `graphs ${r}`,
        rating: r,
        tags: ["graphs"],
      })),
      // Extra duplicates at the most central rating to ensure diversity beats arbitrary tie-break
      ...Array.from({ length: 10 }, (_, i) => ({
        contestId: 9700 + i,
        index: "C",
        name: `strings dup ${i}`,
        rating: 1300,
        tags: ["strings"],
      })),
    ];

    const problemset: ProblemsetPayload = { problems, problemStatistics: [] };
    const plan = buildTrainingPlan(profile, subs, problemset, 1_700_000_000);
    const w1 = plan.weeks[0].problems;
    expect(w1.length).toBe(8);
    for (let i = 1; i < w1.length; i++) {
      expect(w1[i].rating).toBeGreaterThanOrEqual(w1[i - 1].rating);
      expect(w1[i].rating).not.toBe(w1[i - 1].rating);
    }
  });

  it("returns only what the pool supports when fewer than 10 problems fit", () => {
    const subs: DigestSubmission[] = [
      ...Array.from({ length: 20 }, () => makeSub(1900, ["strings"], "WRONG_ANSWER")),
    ];
    const profile = fitAbilityProfile(subs, 2100);
    const problemset: ProblemsetPayload = {
      problems: [
        { contestId: 9800, index: "A", name: "only 1", rating: 1300, tags: ["strings"] },
        { contestId: 9801, index: "A", name: "only 2", rating: 1400, tags: ["strings"] },
        { contestId: 9802, index: "A", name: "too hard", rating: 2600, tags: ["strings"] },
      ],
      problemStatistics: [],
    };
    const rx = buildPrescription(profile, subs, problemset);
    expect(rx.length).toBe(2);
  });
});
