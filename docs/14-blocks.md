# 14. The blocks

Sixteen prompts. Each one is self-contained: it repeats the context it needs, because the agent you paste it into may not remember the last one. Paste one, wait for the done-when line to be true, then paste the next.

Where a block says "section 4.8" or "the spec", it means the matching file in this folder:

| Section | File |
| --- | --- |
| 3, the data | [03-data](03-data.md) |
| 4, the analysis | [04-analysis](04-analysis.md) |
| 5, next twenty | [05-next-twenty](05-next-twenty.md) |
| 6, upsolve | [06-upsolve](06-upsolve.md) |
| 8, speed | [08-speed](08-speed.md) |
| 9, target planner | [09-target-planner](09-target-planner.md) |
| 10, every screen and state | [10-states](10-states.md) |
| 11, the share card | [11-share-card](11-share-card.md) |
| 12, visual direction | [12-visual](12-visual.md) |
| 13, build order | [13-build-order](13-build-order.md) |

## Block 1 · The skeleton

````text
We are building a small web app called Parakh: type a Codeforces handle, get a diagnosis of which problem tags you fail at and at which ratings. Node 20, TypeScript strict, Express for the API, React 18 with Vite for the page, plain CSS, no UI library, no Tailwind, no database library except better-sqlite3.

Set up the repo now, and nothing else:

1. One package.json at the root. Scripts: dev (vite and the server together), server (tsx watch src/server/index.ts), build (tsc and vite build), start (node dist/server/index.js), test (vitest), digest, analyze.

2. This structure: src/server/index.ts, src/server/cf/queue.ts, src/server/cf/client.ts, src/server/cache.ts, src/server/digest.ts, src/server/analysis.ts, src/server/jobs.ts, src/shared/config.ts, src/shared/types.ts, web/ as the Vite root, scripts/, data/ (gitignored except baseline.json).

3. src/shared/config.ts exporting APP_NAME, MIN_ATTEMPTS = 5, SOLID_ATTEMPTS = 10, RANK_BY = "rate", PAGE_SIZE = 10000, REQUEST_GAP_MS = 2100, and the cache TTLs as a map.

4. The Express app serving GET /healthz returning {"ok":true}, and in production serving the built web/dist as static files.

5. A page at / that says "Parakh" and nothing else.

Done when: npm run dev serves a page at :5173 showing the wordmark, and curl localhost:3000/healthz returns {"ok":true}.
````

## Block 2 · The Codeforces client

````text
Build src/server/cf/queue.ts and src/server/cf/client.ts for the Parakh project. Nothing else changes.

The queue enforces one global rule: no two outbound requests to codeforces.com closer than 2100 ms, with a maximum concurrency of 1. Implement it as a promise chain, not a timer, so ordering is guaranteed. Two calls for the same key while one is in flight share the same promise (single flight).

The client exposes cf(method, params) returning the parsed result field. Base URL https://codeforces.com/api/. Send a User-Agent of parakh/0.1. Timeout 20 seconds per request. On status: "FAILED": if the comment contains "Call limit exceeded", retry up to 3 times waiting 3s then 9s; if it contains "not found", throw a typed HandleNotFound error with no retry; otherwise throw a typed CfError carrying the comment. On a 5xx or a network error, retry 3 times with the same backoff. Log every request as one line: method, params, ms, status.

Type the five responses we need in src/shared/types.ts: User, Submission, Problem, ProblemStatistics, Contest, RatingChange. Only the fields we use.

Done when: a script that calls cf("user.info", {handles: "tourist"}) twice in a row prints the rating and takes at least 2.1 seconds between the two log lines, and cf("user.info", {handles: "zzzznotarealhandle"}) throws HandleNotFound with the comment Codeforces actually sent.
````

## Block 3 · Fetch, paginate, cache

````text
Add src/server/cache.ts and the fetch layer for Parakh.

Cache: better-sqlite3 at data/cache.db, table cache(key TEXT PRIMARY KEY, fetched_at INTEGER, payload BLOB). Payload is gzipped JSON of the parsed digest, never the raw response. TTLs: status:{handle} 30 min, info:{handle} 6 h, rating:{handle} 30 min, problemset 24 h, contests 6 h. Keys use the lowercased handle. A read returns {payload, fetchedAt, stale} and never throws on a miss.

Fetch layer, four functions: getUser(handle), getSubmissions(handle), getProblems(), getContests(). getSubmissions pages user.status with from=1, count=10000, appending until a page comes back shorter than the request, with a hard stop at 20 pages. It takes an onProgress(n) callback so the job can report a climbing count.

Rules: a fresh cache hit returns without touching the network. An expired entry triggers a refetch; if the refetch throws, return the stale payload with stale: true and the age, and never a partial result. If any page of the pagination fails, throw: a partial history must never reach the analysis.

Done when: npm run digest -- Fefer_Ivan writes a digest to data/cache.db, prints the submission count, and a second identical run finishes in under 2 seconds with no outbound log lines.
````

## Block 4 · The digest

````text
Add src/server/digest.ts to Parakh. It turns raw submissions into the compact form the analysis uses, and it is the only place that decides what a submission means.

Each submission becomes { id, contestId, index, name, rating, tags, verdict, ts, rel }. Drop "*special" from tags. Keep everything else. Nothing else from the raw object is stored.

Counting rules: a submission is counted unless its verdict is SKIPPED, TESTING, SUBMITTED or absent. It is a failure if it is counted and its verdict is not OK. Expose both as constants so they can be changed in one place.

The digest object also carries coverage: submissions fetched, counted, unrated (problem had no rating), aboveRange (problem rated above the ceiling in the next block), tags seen, cells with at least five attempts (cells), non-empty grid cells (gridCells), first and last submission dates. Compute the band assignment here using a bands(refRating) helper exported from src/shared/bands.ts: 200-wide bands from 800 up to ceil((ref + 400)/200)*200, clamped to 1200..4000, where ref is the current rating or 1200 when unrated. A rating below 800 folds into 800-1000. Anything above the ceiling is excluded and counted.

Done when: the digest for Fefer_Ivan reports 1,919 fetched, 1,916 counted, 536 unrated, 189 above range, 32 tags, 125 cells with at least five attempts, 193 non-empty grid cells, and the ceiling it chose is 2600.
````

## Block 5 · The analysis and the sentence

````text
Add src/server/analysis.ts to Parakh. Input: the digest plus the user object. Output: the JSON object in section 4.8 of the spec, for the fields coverage, bands, diagnosis, cells, weak.

Cells: one per (tag, band). Each counted submission adds an attempt to every tag on its problem, and a failure when the verdict is not OK. A cell exists at 5 attempts. A cell is thin under 10.

Band average per band: total failures over total attempts across all tags in that band. Cell excess = rate minus band rate. Cell eligible = band lower bound below ref + 100.

Ranking: attempts >= 5, sorted by rate descending, then attempts descending, then tag. The top ten go in weak with a rank. A config flag RANK_BY = "rate" | "excess" switches the first key.

The sentence: walk the five-case ladder in section 4.7 of the spec and stop at the first match. Percentages use Math.round, a non-zero rate that rounds to zero prints <1%. Band labels print with an en dash, data keys keep a hyphen. Never exceed 120 characters.

Write vitest tests on small fixtures: a thin cell that must not become the sentence, a case with no cells at all, a case under 30 counted submissions, and one where the top rate is under 20%.

Done when: npm run analyze -- Fefer_Ivan prints "Your worst band is strings at 2200–2400: 92% failed over 24 attempts." and the six-row weak list from section 4.9, and the tests pass.
````

## Block 6 · Next twenty

````text
Add the next and nextMeta fields to the Parakh analysis.

Tag: the tag of the diagnosis cell. Target rating: ceil((rating + 100)/100)*100, or 1300 when unrated. Return an empty list when the diagnosis kind is empty or thin-history.

A problem qualifies when the tag is in its tags, it has a rating, the player has no submission on it at all (solved or attempted), and abs(rating - target) <= widenedBy. Widen through 0, 100, 200, 300 and take the first rung with at least 20 candidates; at rung 300 take whatever exists.

Sort by rating ascending, then solvedCount descending, then contestId ascending. Slice to 20. Build the URL as https://codeforces.com/problemset/problem/{contestId}/{index}. Record widenedBy and the candidate count in nextMeta.

Done when: for Fefer_Ivan the list is 20 strings problems at 2300 with widenedBy 0, none of them appears in his submissions, and the first three are A Simple Task (558/E), Anthem of Berland (808/G), Cases (1995/D).
````

## Block 7 · The upsolve queue

````text
Add upsolve to the Parakh analysis.

An in-contest attempt is a counted failure with rel >= 0 and rel <= contest.durationSeconds + 300, using the duration from the cached contest list, or 10,800 when the contest is missing. Practice submissions fall outside that window and must not enter the queue.

Key every problem by (contestId, index) and keep one row per problem: the most recent in-contest failure. A problem leaves the queue when any OK submission on the same key has a timestamp later than the failure.

Order newest first. Each row carries name, rating, contestId, index, contest name, contest date, verdict, failedAt, daysAgo and url.

Done when: Fefer_Ivan returns 26 queued problems from 236 in-contest failures, the newest is "Korney Korneevich and XOR (hard version)" with TIME_LIMIT_EXCEEDED, and five rows spot-checked against his Codeforces submissions page match.
````

## Block 8 · Trend and speed

````text
Add trend and speed to the Parakh analysis.

Trend: the top three tags from the weak list. Two disjoint windows, the last 30 days and the 60 days before that, each needing 5 attempts to print a rate. deltaPp = round((rate30 - rate60) * 100). Chips: improving at <= -5, flat between, worse at >= +5.

Speed: for each problem solved inside a contest, minutes from contest start to the first OK, using rel / 60, only when 0 <= rel <= contest.durationSeconds. Per band: solve count and median minutes. fieldMinutes comes from data/baseline.json when it exists; multiple = median / field and slow = solves >= 8 and multiple >= 1.4. When the file is missing, leave fieldMinutes and slow null and let the page show medians only.

Done when: on Fefer_Ivan the speed block shows 800-1000 at 15.8 minutes over 12 solves and 2200-2400 at 81.8 over 28, and the trend block prints dashes because his last submission was in May 2022.
````

## Block 9 · The API and the job

````text
Wire the analysis into the server for Parakh.

POST /api/analyze with {handle} returns {jobId} immediately and starts the work in the background. GET /api/jobs/:id returns {state: "queued"|"running"|"done"|"error", stage, fetched, result?, error?}. Jobs live in a Map in process memory with a 10 minute TTL, and two requests for the same handle while one is running share the same job.

Stages, in order: submissions (with the climbing count from the pagination callback), problems, tags, picking.

Error mapping, exact: HandleNotFound gives 404 {error:{code:"HANDLE_NOT_FOUND"}}. "Call limit exceeded" gives 503 {error:{code:"RATE_LIMITED", retryAfterSeconds:60}}. Any other fetch failure gives 503 {code:"FETCH_FAILED"}. Anything else gives 500 {code:"INTERNAL", id} where id is eight characters, also written to the log with the stack.

Also GET /api/analyze/:handle as a synchronous shortcut for curl, capped at 60 seconds, returning the analysis object directly. That one is for testing, not for the page.

Done when: curl -s localhost:3000/api/analyze/Fefer_Ivan | jq .diagnosis.sentence prints the sentence, an unknown handle returns 404 with that exact body, and a cold job reports the fetched count climbing past 1,000.
````

## Block 10 · The shell and every state

````text
Build the page shell for Parakh. Dark, quiet, one column, no component library.

Tokens in web/src/tokens.css: bg #0B0C0E, panel #101216, raised #14171A, line #1F2328, text #E6E8EA, muted #8A9199, dim #5C636B, accent #C2410C, good #5FBF8A, bad #D4574A. Inter for prose, JetBrains Mono for every number, handle, tag and band. Scale 40/28/22/18/15/13/11. Content column 1120px, 32px gutters, 40px between blocks, 1px hairlines, no shadows, radius 8px on inputs and buttons.

Routes: / is the landing state, /h/:handle is the result. A ?state= parameter forces any state for review: landing, loading, notfound, thin, nofetch, ratelimited, stale, error.

Build all eleven states from section 10 of the spec with the exact copy given there. The landing state is vertically centred with a 56px input and an Analyze button. Loading shows the four stage lines and the skeleton. Every error state keeps the header so the handle stays visible.

Responsive: at 390px the diagnosis drops to 28px, the header collapses to handle plus rating with two icon buttons, and the heatmap scrolls horizontally inside its own block with the tag column pinned.

Done when: all eight ?state= values render their copy word for word, and at 390px wide nothing scrolls horizontally except the heatmap.
````

## Block 11 · The heatmap

````text
Build the heatmap for Parakh. It is the evidence for the sentence, so it has to be readable at a glance and checkable by eye.

Rows are tags sorted by total attempts descending, fourteen visible with a "show all 32" control. Columns are the bands from the analysis, in order. The tag column is 180px, left aligned, 12px mono. Cells are 72 x 44, radius 6, gap 4.

Fill by rate: 0-19% #1B3A2F, 20-39% #3E4A1E, 40-59% #6E4A16, 60-79% #8F3418, 80-100% #A81E1E. Cell text is the rate as a bare integer, #9AA1A9 below 40% and #E6E8EA above it. A cell under five attempts is #14171A with a 1px dashed #2A2F35 border and prints a middot.

Above the grid: the block title "WHERE YOU LOSE", a legend reading "0% ▁▂▃▄▅ 100%" and "hollow = under 5 attempts". Cells outside the eligible set get no special treatment; the weak-spot list is where eligibility is explained.

Hovering a cell shows a 200px tooltip with the tag, the band, attempts, failures and rate. The same numbers must already be visible in the weak-spot list, so the tooltip never holds the only copy.

Done when: the grid for Fefer_Ivan has 193 cells across 9 columns, the strings/2200-2400 cell reads 92 in the darkest red, number theory at 2200-2400 reads 100, and the whole grid fits without horizontal scroll at 1280px.
````

## Block 12 · The three lists

````text
Build the weak-spot list, the next-twenty list and the upsolve queue for Parakh.

Weak spots: ten rows. Rank, tag, band, attempts, failures, rate, and a bar whose width is the rate, then the excess against the band average as "+20pp" in muted text. Rows with fewer than ten attempts carry a small "thin" marker after the rate. Rows whose band is not eligible print the band in --dim. Above the list, one line: "ranked by failure rate. Bands at or below your rating decide the diagnosis; the rest is context."

Next twenty: rows of rating, index letter and name, up to three tags, whole row links to the problem in a new tab. A "Copy list" button writes twenty lines of {rating} {index}. {name} - {url} to the clipboard, plain text, no markdown.

Upsolve: 25 rows then "Show all 26". Each row is name, rating, an abbreviated verdict (WA, TLE, MLE, RE, CE), contest name and days ago. The name links to the problem.

Empty states come from section 6.4 and 10 of the spec. No row ever renders with a missing number: if a value is null the row is not drawn.

Done when: the copy button puts twenty lines on the clipboard with working URLs, clicking a problem opens Codeforces in a new tab, and the upsolve block collapses to 25 rows with a working expand.
````

## Block 13 · The target planner

````text
Add the target planner to Parakh, server and page.

GET /api/target/:handle?rating=2400 returns the target object: rating, current, gap, medianGain, contestsNeeded, failuresBelow, and two tags with failures, attempts, rate, band, bandRate, needed and share.

Arithmetic, exactly: relevant bands are those whose lower bound is below the target. Sum attempts and failures per tag across them, drop tags under 5 attempts, rank by failures descending with rate as the tiebreak, take two. Share is their failures over the total. For each tag, its worst band by rate among the relevant bands with 5 or more attempts, and needed = max(5, ceil(4*Fc - Ac)) using that cell's own failures and attempts. Median gain is the median of newRating - oldRating over the last ten rated contests; below three contests, or a median of zero or less, omit the contests line.

The page: a 120px input with placeholder current + 200, a Show me button, then the sentence and the two rows exactly as in section 9.3 of the spec. Every edge case in section 10.9 has its copy already written; use it.

Done when: 2400 on Fefer_Ivan names implementation and math, prints 277 of 1,075 failures, and shows 42 problems for each at 2200–2400 (16 of 22 failed), all three of which match the numbers in the spec.
````

## Block 14 · The share card

````text
Add the share card to Parakh with satori and @resvg/resvg-js. No headless browser.

GET /api/card/:handle.png returns a 1080 x 1350 PNG, cached 30 minutes with the analysis. ?format=og returns 1200 x 630 instead.

Layout on the card: #0B0C0E background, 72px padding. Handle in JetBrains Mono 500 at 40px, #E6E8EA. Under it, 26px mono #8A9199: "rating 2174 · max 2476". Then 96px of space, then the diagnosis in Inter 600 at 44px, line height 1.3, #F5F6F7, maximum five lines with an ellipsis. A 1px #1F2328 rule 48px below. Then a mini heatmap, 6 tags by 6 bands, cells 96 x 64 with a 6px gap and 6px radius, using the same five fills as the page. Then three rows at 22px mono: tag, band, rate. Footer at the bottom: "parakh" left and the date right, 18px mono #6B7280.

Bundle Inter 600 and JetBrains Mono 500 as .ttf in assets/fonts; satori will not read woff2.

The page gets a "Share card" button that opens a modal showing the real image at 320px wide, a Download PNG button and a Close button. When the diagnosis kind is empty or thin-history, disable the download and print the line from section 10.10.

Done when: the PNG is exactly 1080 x 1350, the sentence is legible at 50% zoom, and the OG image is wired into the page head so the link previews with the sentence.
````

## Block 15 · The baseline job

````text
Add scripts/baseline.ts, run as npm run baseline, for Parakh. It builds data/baseline.json and is the only code that ever calls contest.standings.

Pick the 30 most recent contests from the cached contest list that are finished, not gyms, and 3 hours or shorter. For each, fetch contest.standings?contestId=X&from=1&count=5000 through the existing queue, so the 2100 ms rule applies. For every problem in the standings, collect bestSubmissionTimeSeconds from rows where it is greater than zero, and keep problems with 30 or more solvers: the value is the median of those seconds divided by 60. Then per band, the median of the problem medians, kept only when the band has 8 or more problems.

Write {generatedAt, contests: [...ids], bands: {"1400-1600": {minutes, problems, solves}}}. Commit the file. The app reads it at boot and never fetches standings at request time.

Done when: npm run baseline writes the file in under five minutes, at least six bands have data, and the speed block on a handle with in-contest solves shows a field median and a multiple.
````

## Block 16 · Deploy and the acceptance run

````text
Deploy Parakh and run the acceptance pass.

Deploy: a Dockerfile on node:20-slim, npm ci && npm run build, the server on port 8080, a volume mounted at /data so cache.db survives a restart, and one always-on machine. Fly.io first; Render's free web service is an acceptable substitute if Fly asks for a card. The only hard requirement is one long-running process with a writable disk.

Then the acceptance run, on the public URL:

1. Fefer_Ivan, tourist, and your own handle all load without an error state.
2. Cold load under 30 seconds with a climbing count; reload under 1.5 seconds with no outbound request in the logs.
3. Two tabs opened on the same cold handle produce one fetch, not two.
4. Spot-check the top weak cell of each handle against codeforces.com/submissions/{handle}: count ten submissions in that tag and band by eye and compare with the rate on the page.
5. A nonsense handle shows the not-found copy; the browser console has no errors on any state.
6. The share card downloads at 1080 x 1350 and the link preview shows the sentence.

Done when: all six pass on the public URL, and the URL is written at the top of the README.
````
