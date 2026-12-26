# 4. The analysis

This is the part that decides whether the page is worth opening twice. Every rule below is written so that two people implementing it produce the same numbers, and so that a number on the page can be checked by hand against the Codeforces submissions page.

## 4.1 What counts as an attempt, and what counts as a failure

Every submission with one of these verdicts is an attempt. Every attempt whose verdict is not OK is a failure.

| Verdict | Attempt | Failure | Note |
| --- | --- | --- | --- |
| `OK` | yes | no | |
| `WRONG_ANSWER`, `TIME_LIMIT_EXCEEDED`, `MEMORY_LIMIT_EXCEEDED`, `RUNTIME_ERROR` | yes | yes | the ordinary four |
| `COMPILATION_ERROR` | yes | yes | you submitted it. Counting it keeps the number honest; flip `COUNT_COMPILE_ERRORS` to false if you disagree. |
| `CHALLENGED`, `REJECTED`, `FAILED`, `PARTIAL`, `CRASHED`, `SECURITY_VIOLATED`, `IDLENESS_LIMIT_EXCEEDED`, `INPUT_PREPARATION_CRASHED` | yes | yes | rare, all genuinely not solved |
| `SKIPPED` | no | no | you opened the problem and moved on. Not an attempt. |
| `TESTING`, `SUBMITTED` | no | no | in flight. The next refresh picks them up. |
| verdict absent | no | no | should not happen, guard anyway |

Attempts are counted per submission, not per problem. Five wrong answers on the same problem are five attempts and five failures, because that is the grinding this page is trying to expose. The problem-level view already exists in the upsolve queue.

## 4.2 Tags

A problem carries one or more tags. Each counted submission adds one attempt to every tag on its problem, so the attempts summed across tags exceed the number of submissions. That is intended: the page is a per-tag view, and a problem that is both `dp` and `graphs` counts as evidence in both.

One tag is dropped: `*special`. It marks experimental and output-only problems, it is not a topic, and leaving it in puts a meaningless row at the top of the heatmap. Every other tag Codeforces sends is kept as-is, lowercased only for sorting.

## 4.3 Rating bands

Bands are 200 points wide, starting at 800. How far up they go depends on the player, because a fixed top band turns into a bin:

| Rule | Value |
| --- | --- |
| Reference rating | the player's current rating, or 1200 if unrated, floored at 800 |
| Ceiling | reference + 400, rounded up to the next 200, clamped to 4000 |
| Bands | 800–1000, 1000–1200, … up to the ceiling, every band 200 wide |
| A submission's band | `lower ≤ rating < upper`, with the top band including its ceiling |
| Rating below 800 | folded into 800–1000 |
| Problem has no rating | excluded, counted in `coverage.unrated` |
| Problem above the ceiling | excluded, counted in `coverage.aboveRange` |

For a 2174 player the ceiling is 2600, so the columns are 800–1000 through 2400–2600. For a 1200 player the ceiling is 1600, so the columns are 800–1000 through 1400–1600, four columns, which is all that player needs.

> **A deliberate change from the brief**
>
> The brief listed the top band as `1800+`. Built literally, that band collects every attempt above 1800 in one cell, and for anyone above about 1800 it becomes the worst cell on the page no matter what they do. On a real handle (section 4.9) the top band read 86% failed over 202 attempts, and the same player's 2400–2600 band read 91.5% over 117. Neither number means anything: one mixes 1800-rated problems with 3200-rated ones. The ceiling and the 200-wide bands above 1800 fix it. Below 1800 nothing changes.

## 4.4 Cells, the minimum sample, and thin cells

A cell is one tag in one band. Two thresholds apply:

| Rule | Threshold |
| --- | --- |
| Cell exists | attempts ≥ 5. Below that the cell is drawn hollow and is excluded from the list and the ranking. |
| Cell is thin | attempts < 10. The cell is shown, ranked and marked, but the diagnosis sentence will not use it if any solid cell exists. |

Five is where a rate stops being pure noise for display. Ten is where it stops being noise for a claim you put in 40px type. The distinction is the reason the page can be confident and complete at the same time.

## 4.5 Which bands the diagnosis is allowed to talk about

Failure rate rises with rating for everyone. A 2174 player failing 90% of 2500-rated problems is not news, it is the definition of being 2174. So the sentence only considers cells in bands the player is expected to handle:

```text
eligible(cell) = cell.band.lower < referenceRating + 100
```

For a 2174 player that includes everything up to and including 2200–2400 and excludes 2400–2600 and above. For a 1200 player it includes 800–1000, 1000–1200 and 1200–1400. The heatmap still shows every band: the excluded ones are context, and the weak-spot list prints their band in dim grey, but the sentence does not blame you for problems above your level.

## 4.6 The ranking

Cells with attempts ≥ 5, sorted by:

1. failure rate, descending
2. attempts, descending
3. tag, alphabetically

Ranking is by rate and not by count, which is the point: a tag you have attempted 300 times at 40% is less broken than one you have attempted 30 times at 90%. The list shows ten rows, and the band average column next to each one.

### The band average, and the column beside the rate

For each band, compute the player's own failure rate across all tags in that band, weighted by attempts. The excess of a cell is its rate minus its band's rate. It answers "is this tag worse than my own average at this rating", which is often the more interesting question. On the worked example, strings at 1400–1600 fails at 84.6% against a band average of 49.3%, an excess of +35 points, the largest on the page, and it sits fourth in the list because three higher-rated cells have higher raw rates.

Ranking by excess instead is a one-line change and defensible. It ships off, because the brief asked for failure rate and because a rate is a number a person can check on their own submissions page without understanding an average. `RANK_BY = "rate" | "excess"` in `src/shared/config.ts`, default `"rate"`.

## 4.7 The diagnosis sentence

One sentence. It is chosen by walking this ladder and stopping at the first match.

| # | Condition | The sentence |
| --- | --- | --- |
| 1 | counted submissions < 30 | `{n} submissions is not enough to diagnose. Fifty is where it starts saying something.` |
| 2 | no eligible cell with attempts ≥ 5 | `No tag has five attempts in a band you are expected to handle yet. The map is what exists so far.` |
| 3 | no eligible cell with attempts ≥ 10 | `Your worst band is {tag} at {band}: {pct}% failed over {n} attempts, which is a small sample.` |
| 4 | top eligible solid cell has rate < 20% | `Nothing is failing badly. Your worst cell is {tag} at {band}, {pct}% over {n} attempts. The next gain is speed, not accuracy.` |
| 5 | otherwise | `Your worst band is {tag} at {band}: {pct}% failed over {n} attempts.` |

Rules for filling it:

- `{pct}` is `Math.round(failures / attempts * 100)`. A non-zero rate that rounds to 0 prints `<1%`; a full rate prints `100%`.
- `{band}` is the band label with an en dash: `2200–2400`. Data keys use a hyphen, display uses the dash.
- `{tag}` is the tag as Codeforces spells it, lowercased: `strings`, `dfs and similar`, `constructive algorithms`.
- The sentence never exceeds 120 characters. The longest real tag plus the longest band plus a two-digit rate lands at 96.
- Case 5 is the only one that matters for most active players, and it must name a real cell with a sample of at least ten.

## 4.8 The JSON the analysis returns

One object, computed once per handle, cached, and used by both the page and the share card. Field names are the contract; the front end reads nothing that is not here.

```json
{
  "handle": "Fefer_Ivan",
  "generatedAt": "2026-12-26T13:20:11.000Z",
  "cache": { "status": "fresh", "ageSeconds": 0 },
  "user": { "handle": "Fefer_Ivan", "rating": 2174, "maxRating": 2476,
            "rank": "master", "maxRank": "international master",
            "registeredAt": "2012-01-13", "lastSubmissionAt": "2022-05-15" },
  "coverage": { "submissions": 1919, "counted": 1916, "unrated": 536,
                "aboveRange": 189, "tags": 32, "cells": 125, "gridCells": 193 },
  "bands": ["800-1000", "1000-1200", "...", "2400-2600"],
  "diagnosis": { "kind": "standard",
                 "sentence": "Your worst band is strings at 2200–2400: 92% failed over 24 attempts.",
                 "cell": { "tag": "strings", "band": "2200-2400", "attempts": 24, "failures": 22,
                           "rate": 0.917 } },
  "cells": [ { "tag": "strings", "band": "2200-2400", "attempts": 24, "failures": 22,
               "rate": 0.917, "bandRate": 0.718, "excess": 0.199,
               "eligible": true, "thin": false } ],
  "weak": [ { "rank": 1, "tag": "strings", "band": "2200-2400", "...": "same shape as cells" } ],
  "next": [ { "contestId": 558, "index": "E", "name": "A Simple Task", "rating": 2300,
              "solvedCount": 8200, "url": "https://codeforces.com/problemset/problem/558/E" } ],
  "nextMeta": { "tag": "strings", "target": 2300, "widenedBy": 0, "candidates": 24 },
  "upsolve": [ { "contestId": 750, "index": "F", "name": "Korney Korneevich and XOR (hard version)",
                 "rating": 2400, "contest": "Codeforces Round 750 (Div. 2)", "contestDate": "2021-10-24",
                 "verdict": "TIME_LIMIT_EXCEEDED", "failedAt": "2021-10-24T16:35:00Z", "daysAgo": 34,
                 "url": "https://codeforces.com/problemset/problem/750/F" } ],
  "trend": [ { "tag": "strings", "last30": { "attempts": 17, "failures": 7, "rate": 0.412 },
               "prev60": { "attempts": 29, "failures": 16, "rate": 0.552 }, "deltaPp": -14 } ],
  "speed": [ { "band": "1400-1600", "solves": 44, "medianMinutes": 48.2,
               "fieldMinutes": 29.0, "multiple": 1.66, "slow": true } ],
  "target": null
}
```

## 4.9 The worked example, with real numbers

Everything below was computed from the live API on 26 December 2026 for `Fefer_Ivan`, the handle Codeforces uses in its own API documentation. It is a good test case: 1,919 submissions, a rating of 2174, a peak of 2476, and no activity since May 2022.

| Measure | Value |
| --- | --- |
| Submissions | 1,919 fetched, 1,916 counted |
| Excluded, unrated problems | 536 (28%, all of them from 2012 to 2015, before Codeforces rated problems) |
| Excluded, above the ceiling of 2600 | 189 |
| Tags / cells with at least 5 attempts | 32 / 125 |
| Non-empty cells on the grid | 193 |
| Diagnosis | Your worst band is strings at 2200–2400: 92% failed over 24 attempts. |

The top six eligible cells, as the weak-spot list draws them:

| # | Tag | Band | Att | Fail | Rate | Band avg | Excess |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | number theory | 2200–2400 | 9 | 9 | 100% | 71.8% | +28.2 |
| 2 | strings | 2200–2400 | 24 | 22 | 91.7% | 71.8% | +19.8 |
| 3 | sortings | 2200–2400 | 39 | 34 | 87.2% | 71.8% | +15.3 |
| 4 | strings | 1400–1600 | 13 | 11 | 84.6% | 49.3% | +35.4 |
| 5 | hashing | 2200–2400 | 25 | 21 | 84.0% | 71.8% | +12.2 |
| 6 | graphs | 2200–2400 | 33 | 27 | 81.8% | 71.8% | +10.0 |

Two things to notice, because they are the reason several rules above exist. Row 1 has nine attempts, so it tops the list and is skipped by the sentence, which is exactly the thin-cell rule doing its job. Row 4 has the largest excess on the page and sits fourth, which is the rate ranking doing its job, and the reason the excess column is on screen at all.

His twenty problems, tag strings at 2300, were 24 candidates wide at the exact rating, no widening needed: A Simple Task (558/E, 8,200 solvers), Anthem of Berland (808/G, 4,351), Cases (1995/D, 3,138), Pattern Matching (1476/E, 2,927), Martian Strings (149/E, 2,678).
