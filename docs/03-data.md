# 3. The data

Five public endpoints, no key, no auth, no scraping. The hard part is not the data, it is not hammering Codeforces while fetching it, and not computing a diagnosis from half a history.

## 3.1 The endpoints

| Method | Parameters | Returns | Size, measured | Cache |
| --- | --- | --- | --- | --- |
| `user.info` | `handles` | One User object: `handle`, `rating`, `maxRating`, `rank`, `maxRank`, `registrationTimeSeconds` | about 1 KB | 6h |
| `user.status` | `handle`, `from`, `count` | Submission objects, newest first by id | about 600 bytes each: 1,919 submissions is 1.1 MB, 5,529 is 3.1 MB | 30 min |
| `problemset.problems` | none | `problems[]` with `rating` and `tags`, plus `problemStatistics[]` with `solvedCount` | 2.5 MB, 11,637 problems, 11,244 of them rated | 24 h |
| `contest.list` | `gym=false` | Contest objects: `id`, `name`, `durationSeconds`, `startTimeSeconds`, `phase` | 0.4 MB, 2,185 contests | 6h |
| `user.rating` | `handle` | RatingChange objects: `contestName`, `oldRating`, `newRating`, `ratingUpdateTimeSeconds` | a few KB | 30 min |

Sizes are from live calls on 26 December 2026. Base URL `https://codeforces.com/api/`. Every response is `{status, comment?, result?}` with `status` either `OK` or `FAILED`.

## 3.2 Pagination

`user.status` is the only paged endpoint we use. `from` is a 1-based index into the submission list and `count` is the page size.

```text
page = 1
submissions = []
loop:
  chunk = user.status(handle, from=page, count=10000)
  submissions += chunk
  if len(chunk) < 10000: break
  page += 10000
  if page > 200001: break        // 20 pages, a guard, never reached in practice
```

Treat a page shorter than the request as the last page. A heavy account is three pages; a typical one is one. Log the page count and the total so the digest step can show it.

## 3.3 The rate limit, and the queue

Codeforces documents the limit as one request every two seconds, and answers a breach with `status: FAILED` and `comment: "Call limit exceeded"`. A cold analysis of a three-page history is seven requests, so without a queue it breaches the limit immediately and the page fails on its first real user.

Every outbound call goes through one module, `src/server/cf/queue.ts`, with these rules:

| Rule | Value |
| --- | --- |
| Minimum gap between requests | 2100 ms, globally, not per handle |
| Concurrency | 1. Requests are serialised through a promise chain. There is no parallel fetch anywhere. |
| Retries on "Call limit exceeded" | 3 attempts, waiting 3 s then 9 s |
| Retries on 5xx or network error | 3 attempts, same backoff |
| Per-request timeout | 20 s |
| Single flight | Two requests for the same endpoint and handle in the same process share one promise |

2100 rather than 2000 because the two clocks that matter are not the same clock: ours starts when we send, theirs when they receive. The extra 100 ms is free insurance against a 20 s fetch being thrown away.

## 3.4 The cache

SQLite at `data/cache.db`, one table, no ORM:

```sql
CREATE TABLE cache (
   key        TEXT PRIMARY KEY,             -- 'status:fefer_ivan' | 'problemset' | 'contests' | 'info:fefer_ivan'
   fetched_at INTEGER NOT NULL,             -- unix seconds
   payload    BLOB NOT NULL                 -- gzip of the parsed digest, never the raw JSON
);
```

The cache stores what the analysis needs, not what Codeforces sent. A submission is reduced to nine fields before it is written (section 3.5), so a 3 MB response becomes roughly 250 KB on disk. Two hundred handles fit in 50 MB.

| Key | TTL | Stale is served when |
| --- | --- | --- |
| `info:{handle}` | 6h | always, with a banner |
| `status:{handle}` | 30 min | always, with a banner |
| `problemset` | 24 h | always |
| `contests` | 6h | always |
| `rating:{handle}` | 30 min | always |

Fresh cache hit: answer in under 100 ms with no outbound request. Expired cache: refetch, and if the refetch fails, serve the old row and set `cache.status = "stale"` with its age. Handles are lowercased for the key because Codeforces handles are case-insensitive, but the display handle keeps the casing the user typed.

## 3.5 The digest, field by field

One submission becomes this, and nothing else is kept:

```json
{ "id": 0, "contestId": 0, "index": "A", "name": "", "rating": 0, "tags": [], "verdict": "OK", "ts": 0, "rel": 0 }
```

| Field | What it is |
| --- | --- |
| `id` | submission id, used for ordering and for spot-checking against the site |
| `contestId`, `index` | the problem key, `"2286/H"` when joined |
| `name` | problem name, for the lists |
| `rating` | problem rating or `null` |
| `tags` | tag array with `"*special"` removed |
| `verdict` | as sent |
| `ts` | `creationTimeSeconds` |
| `rel` | `relativeTimeSeconds`, the seconds after contest start, negative or absent for practice |

Not kept: source code, memory, time consumed, testset, passed test count, programming language, the author party. None of them change a number on the page, and the language one is a temptation to add a chart nobody asked for.

## 3.6 When a fetch fails

The rule that matters: never compute a diagnosis from a partial history. A history that is missing its third page has fewer attempts per tag, which changes the minimum-sample filter, which changes the ranking, which changes the sentence. A wrong sentence delivered confidently is worse than an error page.

| What happened | What the server does | What the page says |
| --- | --- | --- |
| Unknown handle (HTTP 400, `"handles: User with handle X not found"`) | 404, no retry | "No such handle. Codeforces has no user called X." |
| "Call limit exceeded" | 3 attempts, then stale cache, then 503 | "Codeforces is rate limiting us. Wait a minute and try again." |
| Timeout or network error | 3 attempts, then stale cache, then 503 | "Codeforces did not answer. Nothing was computed from a partial history, because a partial history gives a wrong diagnosis." |
| Page 2 of 3 fails | Abort the whole job, keep the previous cache row | The 503 copy above, with a Retry button |
| Valid response, zero submissions | 200, computed with `coverage.counted = 0` | The thin-history state, section 10.5 in [10-states](10-states.md#105-thin-history) |
| Anything else | 500 with a short error id in the log | "Something broke on our side. The error id is {id}." |

## 3.7 What we do not fetch

No `contest.standings` at request time (it is 10 to 20 MB per contest; the speed baseline uses it offline, section 8.2 in [08-speed](08-speed.md#82-the-field-baseline)). No `contest.status`, no `contest.hacks`, no blogs, no `user.ratedList`. Nothing scraped from the website itself. If a number is not derivable from the five endpoints above, it is not on the page.
