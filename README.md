# Parakh

A Codeforces weakness analyzer. One handle in, one diagnosis out, twenty problems to fix it.

Parakh reads every submission a Codeforces handle has ever made and answers one question: which problem tags do you fail at, at which ratings, and what should you solve next. It says the answer in one sentence, shows the evidence as a heatmap of tags against rating bands, ranks the weak spots, and hands back twenty problems the player has never touched. Around that core sit the upsolve queue, the trend, the speed comparison and a target planner. No accounts, no leaderboard, no users table: the only thing stored is a cache of public data.

**Status:** specification only. No code ships with it yet; the build order and the sixteen paste-ready blocks are in the docs below.

**Live:** not deployed yet. When it is, the URL goes here (see [docs/13-build-order.md](docs/13-build-order.md), Block 16).

## What it does not do

| Not this | Because |
| --- | --- |
| A rating graph | Codeforces already draws that, better, on the profile page. A second one adds nothing. |
| A dashboard | No KPI tiles, no donut charts, no "insights" carousel. One page, read top to bottom. |
| A leaderboard or a profile site | No accounts, no users table, no sharing feed. The only stored thing is a cache of public data. |
| A coach | It does not plan your week, send reminders or track streaks. It says what is broken and what to solve next, then stops. |
| A CodeChef tool | CodeChef has no public API and a scraper breaks inside a month. Codeforces only, and the empty state says so if someone types a CodeChef handle. |
| A correctness oracle | Every number is derived from public data with a stated rule. Where the rule is a judgement call, the page says which rule it used. |

## Stack

| Piece | Choice | Why this one |
| --- | --- | --- |
| Server | Node 20, Express, TypeScript | One long-running process. The rate limit and the cache both need process memory that survives between requests, and a serverless function does not have it. |
| Front end | React 18 + Vite, plain CSS | No component library, no Tailwind. The design is 300 lines of CSS and a UI kit would fight it. |
| Cache | SQLite file, better-sqlite3 | Survives a restart, no account to create, no extra service. It stores a parsed digest, not raw JSON. |
| Card image | satori + @resvg/resvg-js | Draws the share card as HTML-like markup and rasterises it. No headless browser on the server. |
| Host | Fly.io, one small machine, one volume | Always-on process with a disk. Render's free web service also works if Fly asks for a card. |

## How to run it

Once the code exists, from the repo root:

```bash
npm install
npm run dev                        # vite on :5173, the API server on :3000
curl localhost:3000/healthz        # {"ok":true}

npm run digest -- Fefer_Ivan       # fetch, paginate, cache, print the counts
npm run analyze -- Fefer_Ivan      # print the diagnosis sentence and the weak list
npm run baseline                   # weekly job, writes data/baseline.json
npm test                           # vitest
```

Production: `npm run build && npm start`, the server on port 8080, with a volume mounted at `/data` so `cache.db` survives a restart. The full deploy step is Block 16 in [docs/14-blocks.md](docs/14-blocks.md).

## Docs

| File | What it covers |
| --- | --- |
| [docs/01-product.md](docs/01-product.md) | What it is, the single job, what it refuses to be, the name, who it is for |
| [docs/02-page.md](docs/02-page.md) | The page top to bottom: the wireframe, why each block sits where it does, width, phones |
| [docs/03-data.md](docs/03-data.md) | The five endpoints, pagination, the rate limit and the queue, the cache, the digest, failure handling |
| [docs/04-analysis.md](docs/04-analysis.md) | Failure, attempts, tags, bands, the minimum sample, the ranking, the diagnosis sentence, the worked example |
| [docs/05-next-twenty.md](docs/05-next-twenty.md) | How the twenty problems are chosen, the widening ladder, the order |
| [docs/06-upsolve.md](docs/06-upsolve.md) | What counts as a contest failure, and what counts as solved since |
| [docs/07-trend.md](docs/07-trend.md) | The two windows, the delta, the chips |
| [docs/08-speed.md](docs/08-speed.md) | What time-to-solve measures, the field baseline, the slow rule |
| [docs/09-target-planner.md](docs/09-target-planner.md) | The arithmetic behind "these two tags are costing you" |
| [docs/10-states.md](docs/10-states.md) | Eleven states, with the exact words on the page |
| [docs/11-share-card.md](docs/11-share-card.md) | 1080 x 1350, what is on it, how it is drawn |
| [docs/12-visual.md](docs/12-visual.md) | Palette, type, spacing, the heatmap scale, what is banned |
| [docs/13-build-order.md](docs/13-build-order.md) | Seven phases, each with an acceptance check, and the acceptance run |
| [docs/14-blocks.md](docs/14-blocks.md) | The sixteen self-contained prompts, one at a time |
| [docs/15-api-facts.md](docs/15-api-facts.md) | The verified API facts every rule above rests on |
| [DECISIONS.md](DECISIONS.md) | The three deliberate deviations, and every decision the brief left open |

## How to use these docs

| If you are | Read |
| --- | --- |
| About to paste blocks into the coding agent | [01-product](docs/01-product.md) and [13-build-order](docs/13-build-order.md), then go straight to [14-blocks](docs/14-blocks.md). The blocks carry their own context. |
| Reviewing whether the thing is right | [02-page](docs/02-page.md), [04-analysis](docs/04-analysis.md) and [10-states](docs/10-states.md). The layout, the arithmetic and the exact words are the whole design. |
| Changing something | [DECISIONS.md](DECISIONS.md) lists every decision the brief left open and the three places this spec deliberately disagrees with it. |

Built from the public Codeforces API documentation and live calls made on 26 December 2026. The worked example in [docs/04-analysis.md](docs/04-analysis.md#49-the-worked-example-with-real-numbers) is real output from that day, not a mock-up.
