# 9. Target planner

They type a rating they want. The page names the two tags costing them the most and the number of problems it takes to fix each one. Every number here is arithmetic on their own submissions, not a promise about rating.

## 9.1 The input

An integer field, 800 to 4000, placeholder `current + 200`. A rating at or below the current one gets the copy in [10.9](10-states.md#109-target-planner-states) rather than a plan. Above 4000 is refused with a line, because nobody has been there and the plan would be fiction.

## 9.2 The arithmetic, step by step

Given a target `T` and the player's current rating `R`:

1. **The bands that matter.** Every band whose lower bound is below `T`. To reach 2400 you do not need to fix 2400-rated problems, you need to stop losing at 2200 and below.
2. **Failures per tag in those bands.** `A(t)` attempts and `F(t)` failures for each tag, summed across the relevant bands. Tags with `A(t) < 5` are dropped.
3. **Rank by failures.** Descending `F(t)`, ties broken by rate. The top two tags are the ones costing the most, measured in submissions you spent and lost, which is the only currency the API gives us.
4. **Their share.** `(F1 + F2) / sum(F over all qualifying tags)`, as a percentage.
5. **The band to fix, per tag.** That tag's worst cell among the relevant bands with at least 5 attempts, by rate.
6. **The number of problems.** Using that band's own numbers, `Fc` failures over `Ac` attempts, to bring the band down to a 25% failure rate, solving `k` more problems at one submission each gives `Fc / (Ac + k) ≤ 0.25`, so:

```text
k = max(5, ceil(4 * Fc - Ac))
```

7. **The contests line.** From `user.rating`, take the last ten rated contests, compute each `newRating - oldRating`, and take the median. If there are fewer than three contests, or the median is zero or negative, the line is omitted. Otherwise `contestsNeeded = ceil((T - R) / medianGain)`.

Twenty-five per cent is the line where a tag stops being a weakness and becomes a grind you can win. The `max(5, …)` floor stops a nearly-clean cell from printing a silly number like 1.

## 9.3 The copy

```text
THE PLANNER, FILLED IN

To reach 2400 you need implementation and math to stop costing you. They are 277 of the 1,075 failures you have
below 2400, 26%.
implementation · 151 failures over 292 attempts below 2400
Worst band 2200–2400: 16 of 22 failed, 73%. Solve 42 problems there at one submission each and it
goes to 25%.
math · 126 failures over 228 attempts below 2400
Worst band 2200–2400: 16 of 22 failed, 73%. Solve 42 problems there at one submission each and it
goes to 25%.

At your last ten contests you gained a median of +21. That is 11 contests.
```

The last line is a rate of progress, not a forecast. If the median gain is zero or negative, replace it with: `Your last ten contests gained nothing on average. A rating target is the wrong lever until the failures above come down.`

## 9.4 What it will not say

No rating prediction, no "you could be 1900 in three months", no confidence intervals. The API gives submissions, not a model of how Codeforces rating responds to practice, and inventing one would make the most confident number on the page the only one nobody can check.
