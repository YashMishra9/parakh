# Decisions

Two things live here. First, every decision the brief left open and what this spec decided instead. Then the three places the spec deliberately disagrees with the brief, each with a one-line way back.

This is the file to read if you are wondering why a rule is what it is, or if you want to change one.

## Decisions the brief left open

| Question the brief left open | The decision, and why |
| --- | --- |
| What counts as an attempt | Every submission except `SKIPPED`, `TESTING` and `SUBMITTED`. Per submission, not per problem, because the page is about grinding. |
| Do compile errors count | Yes. You submitted it. One constant flips it if you disagree. |
| What happens above 1800 | 200-wide bands up to your rating plus 400. A single 1800+ band turns into a bin that is always the worst cell. |
| Which cells can drive the sentence | Bands below your rating plus 100, with at least 10 attempts. The list still shows everything from 5 attempts. |
| Ranking ties | Rate, then attempts, then tag. Deterministic, so two builds agree. |
| Already-attempted problems in next twenty | Excluded. They are debts, and they live in the upsolve queue. |
| Which failure a queued problem keeps | The most recent in-contest failure. One row per problem, dated by the latest. |
| Trend windows | 30 days against the previous 60, disjoint. See below. |
| What "time to solve" means | Contest start to first OK, in-contest only. Measured from the first attempt the median is zero. |
| What "slow for the band" compares to | A shipped baseline of 30 recent contests. Comparing a player to themselves only says harder problems take longer. |
| The target planner's "cost" | Raw failures in bands below the target, and problems-to-solve from `k = max(5, ceil(4Fc - Ac))` on that band's own numbers. No rating prediction. |

## Three deliberate deviations from the brief

| The brief said | What this spec does | Why |
| --- | --- | --- |
| Bands ending at 1800+ | 200-wide bands from 800 up to rating plus 400 | On a real 2174 handle the 1800+ band read 86% over 202 attempts, mixing 1800-rated and 3200-rated problems. The number is true and meaningless. The sentence has to be about a band a person can act on. |
| Failure rate over 30 days against 90 | 30 days against the 60 before them | The 30 days sit inside the 90, so the comparison flatters or punishes depending on which way the recent window leans. Disjoint windows cover the same quarter and answer the actual question. |
| Median minutes from start to accepted | Contest start to first OK, plus a field baseline | Measured from the first attempt the median is 0, because most solves are first try. And "slow for their rating" needs a field to be slow against, which is one offline job and a committed JSON file. |

Each one is a one-line change back if you prefer the literal version: the band ceiling in `bands()`, `TREND_WINDOWS`, and the `SPEED_MODE` constant. None of them changes the shape of the page.

Where each lives:

- Band ceiling: [docs/04-analysis.md](docs/04-analysis.md#43-rating-bands), and `bands(refRating)` in `src/shared/bands.ts` (Block 4).
- Trend windows: [docs/07-trend.md](docs/07-trend.md#71-the-windows), `TREND_WINDOWS` in `src/shared/config.ts`.
- Speed measurement: [docs/08-speed.md](docs/08-speed.md), `SPEED_MODE` in `src/shared/config.ts`.

## What this spec does not do

- It does not build anything. No code ships with it.
- It does not design the logo. The name is Parakh, and it lives in three constants: the page title, the header wordmark and the share-card footer.
- It does not create the Fly.io or Render account, or buy a domain.
- It does not cover CodeChef, LeetCode or AtCoder, for the reason in [docs/01-product.md](docs/01-product.md#13-what-it-is-not): no public API, and a scraper breaks inside a month.
- It does not predict rating. Every number is arithmetic on public submissions.

Built from the public Codeforces API documentation and live calls made on 26 December 2026. The worked example in [docs/04-analysis.md](docs/04-analysis.md#49-the-worked-example-with-real-numbers) is real output from that day, not a mock-up. If Codeforces changes a field or a limit, [docs/03-data.md](docs/03-data.md) is the only part that has to be reread.

## Cells and grid cells

The coverage line carries two numbers. `cells` is the count with at least five attempts, the cells the analysis is allowed to judge, 125 for Fefer_Ivan. `gridCells` is every non-empty cell the heatmap draws, 193. The earlier draft used 193 for both, which was wrong. The reason they differ: the analysis can only speak about a cell with enough attempts to mean something, but the heatmap still draws every cell that has any data.

## Trend window anchor

The trend windows are anchored on the user's most recent submission rather than today: recent is the 30 days ending at that submission, and before that is the 60 days preceding those 30. Anchoring on today leaves any handle that has been quiet for three months with two empty windows and a blank section, which is most handles someone tries. Anchoring on the last submission keeps dormant handles informative while remaining effectively identical for active handles.

## Grid payload alongside cells

Added `grid` (`{ tag, band, attempts, failures }` for all non-empty cells, `193` on Fefer_Ivan) alongside `cells` (`attempts >= 5`, `125`) so the heatmap can sort all tags by true total attempts and count `gridCells` without altering `cells`.

## Unrated upsolve rows hidden

`Fefer_Ivan` has 26 queued upsolve problems, 4 of which are unrated 2012–2013 gym problems (`rating: null`). The UI obeys Block 12's rule that rows with a null value are not drawn, so 22 rows render instead of 25 + `Show all 26`.

## Baseline standings parameters

`scripts/baseline.ts` calls `contest.standings?contestId=<id>` with no `from` or `count`, because Codeforces now rejects extra parameters on non-gym standings requests. It also filters to contests that already have rated problems in the cached problemset so the 30 sampled contests are not wasted on freshly finished unrated rounds.

## Shareable query URL

`/?handle=<handle>` loads the diagnosis on first paint (alongside `/h/<handle>`), and the share card footer displays the same shareable link.

## Compare mode

`?vs=<secondHandle>` reuses the exact same `DiagnosisBlocks` component in a two-column grid on desktop (stacking to one column at `<= 640px`) and triggers one `POST /api/analyze` job per handle.

## Upsolve done toggle

Upsolve rows store a client-only done toggle in `localStorage` under `parakh:upsolve:<handle>` so progress survives reloads without adding accounts or server writes.

## Export controls

Added `Export PNG` (reusing `/api/card/:handle.png`) and `Export CSV` (client-side RFC-4180 weak list export) in the Weak spots header so the mobile header stays unchanged.

## Keyboard shortcuts

`/` focuses the handle input (navigating home if on a result page), `Enter` submits the form, and `Esc` clears the handle and returns to `/` (closing the share-card modal first when open).
