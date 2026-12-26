# 13. Build order

Seven phases. Each one ends in something you can open, run or read, and none of them depends on a phase that comes after it. If a phase is not done, the next one does not start.

## 13.1 The phases

| # | Phase | What lands | Acceptance check |
| --- | --- | --- | --- |
| 1 | Fetch and digest | The queue, the client, the SQLite cache, the digest, and a CLI | `npm run digest -- Fefer_Ivan` prints 1,919 fetched, 1,916 counted, 536 unrated, 189 above range. Run it twice: the second run finishes under 2 seconds and the server log shows zero outbound requests. |
| 2 | Analysis | Bands, cells, ranking, the diagnosis ladder, unit tests | `npm run analyze -- Fefer_Ivan` prints the sentence from 4.9 word for word and the six-row table. The tests pass, including one fixture with a deliberately thin cell and one with no cells at all. |
| 3 | Wired page | Express route, job polling, a React page that is allowed to be ugly | At `localhost:5173`, typing a handle shows the real sentence and the real numbers. No styling beyond legibility. |
| 4 | The interface | Layout, tokens, heatmap, lists, every state | Every state in [10-states](10-states.md) reachable with `?state=`, and the page at 390px wide is usable with no horizontal scroll outside the heatmap. |
| 5 | Cache, limits, deploy | Persistent cache, single flight, the public URL | Public URL live. A cold handle takes under 30 seconds and reports progress. A reload is under 1.5 seconds with no outbound call in the logs. Two browser tabs on the same cold handle produce one fetch, not two. |
| 6 | Target and card | The planner, the PNG route, the modal, the OG image | 2400 on Fefer_Ivan reproduces the block in [9.3](09-target-planner.md#93-the-copy). The card downloads at exactly 1080 x 1350 and is legible at 50% zoom. |
| 7 | Speed, baseline, polish | `baseline.json`, the slow flags, the acceptance run | The three handles in 13.3 all load, all numbers spot-check against the Codeforces site, and no console errors. |

## 13.2 The rule about order

Do not build the interface before the numbers are right. A beautiful page with a wrong sentence is worse than a terminal that prints the right one, because the wrong sentence is the part people will believe. Phases 1 and 2 are the product. Phases 3 to 7 are how it gets looked at.

The second rule: one block at a time, and read the done-when line before pasting the next. A coding agent that is allowed to run ahead will build the card before the cache and then rewrite both.

## 13.3 The acceptance run

Three handles, chosen to break different things:

| Handle | What it tests |
| --- | --- |
| `Fefer_Ivan` | A long, messy, inactive history. 1,919 submissions, 28% of them on unrated problems, and a trend section with nothing in it. |
| `tourist` | A heavy active history and a rating near the ceiling. Tests pagination, the ceiling clamp at 4000, and a diagnosis that should come out clean rather than dramatic. |
| your own handle | The only one whose numbers you can check by hand, and the only one you will actually use. |

The spot check, once per handle: pick the top weak cell, open `https://codeforces.com/submissions/{handle}`, filter to that tag by eye, and count ten submissions in that band. The rate on the page should be within a few points of what you count. If it is not, the band assignment or the verdict filter is wrong, and the fix belongs in phase 2, not in the page.

## 13.4 What it costs you

Phases 1 and 2 are one evening. Phases 3 and 4 are the second evening, and that is the one where it starts to look like the thing you described. Phase 5 is half an evening, mostly waiting for a deploy. Phases 6 and 7 are another half each. Two evenings of your attention, with the agent doing the typing, is a fair estimate and it is what the brief said.

## 13.5 What to cut if it drags

In this order, from the outside in: the share card, then the target planner, then the trend rows, then the speed section. What is left is the diagnosis, the heatmap and the twenty problems, and that is still a finished product. Do not cut the cache. Without it the page gets rate limited by Codeforces and stops working.
