# Parakh

A Codeforces ability model and training system. One handle in, an estimated ability rating per tag out, ten prescribed problems, and a four-week training plan.

Parakh reads every submission a Codeforces handle has ever made and fits a one-parameter logistic (Rasch) model per tag, regularised toward your contest rating. Instead of raw error counts, every tag gets an ability rating on the Codeforces scale with a 95% credible interval. From that vector come the gap map (with verdict mix), a ten-problem prescription inside the 0.55–0.78 solve-probability window, a four-week plan with checkpoints and local ticks, and a 30-day progress report with upsolve rate. The raw tag-by-band heatmap remains one click down under "raw results". No accounts, no leaderboard, no users table: the only stored state is a cache of public Codeforces data.

**Live:** [https://parakh-ffmq.onrender.com/](https://parakh-ffmq.onrender.com/) (Render free web service).

## What it does

- **The profile:** Tags ranked ascending by Rasch ability rating with 95% interval bars and an accent horizontal rule at your contest rating. Tags under 5 attempts share the global prior and are marked low confidence.
- **Contest vs practice split:** Reports when contest and practice histories imply abilities more than 100 points apart.
- **The gap map:** Tags ranked by `ability - rating` with WA/TLE/MLE/RE verdict mix.
- **The prescription:** Up to ten unsolved problems in `[0.55, 0.78]` solve probability, capped at 3 per tag, excluding tags with median solve time under 15 minutes, spread across difficulty.
- **The plan:** Four weeks with calendar dates, ascending difficulty per week, three target-rating checkpoints each week, and `localStorage` ticks.
- **Progress:** Re-fits on submissions up to 30 days ago and prints only tags that moved beyond their interval width, plus upsolve rate.
- **Proof cards:** `satori` + `@resvg/resvg-js` PNGs at `1080×1350` (portrait) and `1200×630` (OG link preview).

## What it does not do

| Not this | Because |
| --- | --- |
| A rating graph | Codeforces already draws that on the profile page. |
| A dashboard | No KPI tiles, no donut charts, no shadows or cards. One editorial page read top to bottom. |
| A leaderboard or accounts site | No users table, no logins, no social feed. Plan ticks stay in `localStorage`. |
| A CodeChef tool | Codeforces public API only. |

## Stack

| Piece | Choice | Why this one |
| --- | --- | --- |
| Server | Node 20, Express, TypeScript | Single long-running process for the 2.1s Codeforces rate-limit queue and SQLite cache. |
| Front end | React 18 + Vite, plain CSS | No UI kit, no Tailwind. Reverie editorial palette (`#0A0A0C`, `#F4F1EA`, `#7FD9C6`, `Playfair Display` + `Inter`). |
| Model | Plain TypeScript Rasch fit | MAP Newton-Raphson with Gaussian prior (`sd = 200`), Fisher-information 95% intervals, `< 50 ms` on 5,000+ submissions. |
| Cache | SQLite (`better-sqlite3`) | Gzipped parsed digests with fallback to a writable temp directory on ephemeral hosts. |
| Card image | `satori` + `@resvg/resvg-js` | Renders portrait (`1080×1350`) and OG (`1200×630`) PNGs without a headless browser. |

## How to run it

From the repo root (`parakh/`):

```bash
npm install
npm run dev                        # Vite on :5173, API server on :3000
curl localhost:3000/healthz        # {"ok":true}

npm run digest -- Fefer_Ivan       # fetch, paginate, cache, print counts
npm run analyze -- Fefer_Ivan      # run CLI analysis
npm run baseline                   # rebuild data/baseline.json
npm test                           # vitest
npm run build && npm start         # production build & serve
```

## Keeping the free Render instance warm

Render's free tier sleeps after inactivity and can take 1–2.5 minutes to cold-start (occasionally returning a transient `502` from the proxy while booting). The API exposes a cheap health endpoint:

```text
GET https://parakh-ffmq.onrender.com/healthz   ->   {"ok":true}
```

Point any free external uptime pinger (e.g. UptimeRobot or cron-job.org) at `/healthz` every 10–14 minutes to keep the process warm. Note that on Render's free tier, the filesystem is ephemeral, so restarting the instance clears `cache.db` (it rebuilds automatically on demand) and Render monthly free instance hours still apply.

## Original v1 specification archive

The files under `docs/` and `DECISIONS.md` document the original v1 build history (`01-product.md` through `15-api-facts.md`). The current implementation follows the v2 Rasch ability model and Reverie visual spec.
