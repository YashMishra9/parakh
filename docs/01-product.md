# 1. What this is

A page where you type a Codeforces handle and get one sentence naming what is actually wrong with that player, a map of where they lose, and twenty problems to fix it. Nothing else.

## What it is, in one line

Parakh reads a handle's entire Codeforces submission history and answers one question: which problem tags do you fail at, at which ratings, and what should you solve next.

## The single job of the page

Say something true and specific about a player that they did not already know, in one sentence, backed by numbers they can check. Everything on the page exists to support that sentence or to act on it. If a feature does not do one of those two things, it is not on the page.

## 1.1 One line

Parakh reads every submission a Codeforces handle has ever made and names the tags, at the ratings, where that player loses, then hands them twenty problems to fix it.

## 1.2 The single job

A rating graph tells you that you are stuck. This page tells you why, in one sentence, with a number you can go and check. That is the whole product. The heatmap is the evidence, the lists are the action, and both exist to make the sentence believable.

## 1.3 What it is not

| Not this | Because |
| --- | --- |
| A rating graph | Codeforces already draws that, better, on the profile page. A second one adds nothing. |
| A dashboard | No KPI tiles, no donut charts, no "insights" carousel. One page, read top to bottom. |
| A leaderboard or a profile site | No accounts, no users table, no sharing feed. The only stored thing is a cache of public data. |
| A coach | It does not plan your week, send reminders or track streaks. It says what is broken and what to solve next, then stops. |
| A CodeChef tool | CodeChef has no public API and a scraper breaks inside a month. Codeforces only, and the empty state says so if someone types a CodeChef handle. |
| A correctness oracle | Every number is derived from public data with a stated rule. Where the rule is a judgement call, the page says which rule it used. |

## 1.4 The name

Parakh is the name. It appears in exactly three places, all of them constants: the page title, the header wordmark and the share-card footer. It is set once as `APP_NAME` in `src/shared/config.ts` and the three places follow. Nothing else in the codebase hardcodes it.

## 1.5 Who it is for

First for you: one handle, your own, opened the night before a contest. Then for anyone who asks for the link, which is why the page has to survive a stranger's handle with three hundred submissions and a stranger's handle with thirty thousand. Both are in the acceptance run in [13-build-order](13-build-order.md#133-the-acceptance-run).

## The one thing that decides whether this is good

The diagnosis sentence. A page of charts that says "you fail graphs" is worthless. The sentence has to name a tag, a rating band, a rate and a sample, and it has to be the cell that is genuinely the worst rather than the one with the highest number of attempts. [04-analysis](04-analysis.md) is the part to read twice.

## Where the rest is

- The stack, and why each piece was chosen: [README](../README.md#stack).
- The page, top to bottom: [02-page](02-page.md).
- The order it gets built, and what to cut if it drags: [13-build-order](13-build-order.md).
