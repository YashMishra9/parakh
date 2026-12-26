# 15. Appendix: the API facts this document relies on

Checked against the live API and the official documentation on 26 December 2026, not from memory.

| Fact | What was verified | Source |
| --- | --- | --- |
| Base and envelope | `https://codeforces.com/api/{method}`, every response `{status, comment?, result?}` | codeforces.com/apiHelp |
| Rate limit | "API may be requested at most 1 time per two seconds", breach returns `FAILED` with "Call limit exceeded" | codeforces.com/apiHelp |
| No auth needed | All methods can be requested anonymously for public data | codeforces.com/apiHelp |
| `user.status` | params `handle`, `from` (1-based), `count`; returns submissions sorted by id descending | codeforces.com/apiHelp/methods |
| `problemset.problems` | returns a list of Problem and a list of ProblemStatistics | codeforces.com/apiHelp/methods |
| `contest.list` | param `gym`; returns Contest objects with `durationSeconds` and `startTimeSeconds` | codeforces.com/apiHelp/methods |
| Submission fields | `id`, `contestId`, `creationTimeSeconds`, `relativeTimeSeconds`, `problem`, `verdict`, and the rest we discard | codeforces.com/apiHelp/objects |
| Problem fields | `contestId`, `index`, `name`, `type`, `points`, `rating` (can be absent), `tags` | codeforces.com/apiHelp/objects |
| ProblemStatistics | `contestId`, `index`, `solvedCount` | codeforces.com/apiHelp/objects |
| Unknown handle | HTTP 400, `{"status":"FAILED","comment":"handles: User with handle zzzznotarealhandle not found"}` | live call, 26 Dec 2026 |
| History size | `tourist` 5,529 submissions, 3.1 MB; `Fefer_Ivan` 1,919 submissions, 1.1 MB; `contest.list` 2,185 contests, 0.4 MB | live calls, 26 Dec 2026 |
| Problem set size | 11,637 problems, 11,244 rated, 2.5 MB of JSON | live call, 26 Dec 2026 |
| Verdict enum | `FAILED`, `OK`, `PARTIAL`, `COMPILATION_ERROR`, `RUNTIME_ERROR`, `WRONG_ANSWER`, `TIME_LIMIT_EXCEEDED`, `MEMORY_LIMIT_EXCEEDED`, `IDLENESS_LIMIT_EXCEEDED`, `SECURITY_VIOLATED`, `CRASHED`, `INPUT_PREPARATION_CRASHED`, `CHALLENGED`, `SKIPPED`, `TESTING`, `REJECTED`, `SUBMITTED` | codeforces.com/apiHelp/objects |

Built from the public Codeforces API documentation and live calls made on 26 December 2026. The worked example in [4.9](04-analysis.md#49-the-worked-example-with-real-numbers) is real output from that day, not a mock-up. If Codeforces changes a field or a limit, [03-data](03-data.md) is the only part that has to be reread.

PRESENTATION_ERROR still appears on old submissions and is not in the usual verdict list. The counting rule is exclusion-based, so it counts without needing its own case.
