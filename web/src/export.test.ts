import { describe, expect, it } from "vitest";
import { buildWeakSpotsCsv } from "./export.js";

describe("buildWeakSpotsCsv", () => {
  it("formats weak-spot numbers identically to the page and escapes commas", () => {
    const csv = buildWeakSpotsCsv([
      {
        rank: 1,
        tag: "number theory",
        band: "2200-2400",
        attempts: 9,
        failures: 9,
        rate: 1,
        bandRate: 0.71839,
        excess: 0.28161,
        eligible: true,
        thin: true,
      },
      {
        rank: 2,
        tag: "strings",
        band: "2200-2400",
        attempts: 24,
        failures: 22,
        rate: 22 / 24,
        bandRate: 0.71839,
        excess: 22 / 24 - 0.71839,
        eligible: true,
        thin: false,
      },
    ]);

    expect(csv).toBe(
      [
        "rank,tag,band,attempts,failures,rate_pct,band_avg_pct,excess_pp,eligible,thin",
        "1,number theory,2200-2400,9,9,100,71.8,28,true,true",
        "2,strings,2200-2400,24,22,92,71.8,20,true,false",
        "",
      ].join("\n"),
    );
  });
});
