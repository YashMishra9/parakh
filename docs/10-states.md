# 10. Every screen and state

Eleven states. The words below are the words on the page, not a description of them. Build them all in phase 4 and reach each one with `?state=` so they can be checked without waiting for Codeforces to misbehave.

## 10.1 Landing, nothing typed yet

```text
COPY

Find out what you actually fail at.
A Codeforces handle in. The tags and the ratings where you lose, and twenty problems to fix it.
[ handle ]         [ Analyze ]
Public data only. No login. Cached for 30 minutes.
Try tourist, Fefer_Ivan, or your own.
Built on the public Codeforces API. Not affiliated with Codeforces.
```

Vertically centred in the viewport, 640px column, the input 56px tall with a 1px hairline border that turns `#C2410C` on focus. The three example handles are buttons that fill the field and submit. The footer line sits at the bottom of the viewport, not under the form.

## 10.2 Loading

```text
COPY

Reading submissions 8,412
First run takes about 20 seconds. That is one request every two seconds, which is Codeforces' rule, not ours.
```

Four stage lines replace each other in place, each with a 14px spinner to the left and the running count on the right: `Reading submissions`, `Reading the problem set`, `Scoring 41 tags`, `Picking 20 problems`. The count comes from the pagination callback, so it climbs while page one loads. Under the stage line, the skeleton of the real page: a 40px grey bar where the diagnosis goes, an 8 by 6 grid of empty cells where the heatmap goes. Nothing else moves. A warm cache skips this entirely: the stage line never renders and the page appears in under 100 ms.

## 10.3 The populated page

[02-page](02-page.md). The only thing worth repeating: the diagnosis renders first, at 40px, before any network-dependent block below it. If the heatmap fails to draw, the sentence still stands on its own.

## 10.4 Handle not found

```text
COPY

No such handle.
Codeforces has no user called {handle}.
Handles are case-insensitive, but the spelling has to match. Copy it from the profile URL of your last contest.
[ Try another handle ]
```

Full page, centred, no header. The button clears the field and focuses it.

## 10.5 Thin history

```text
COPY, FEWER THAN 30 COUNTED SUBMISSIONS

{n} submissions is not enough to diagnose.
Fifty is where it starts saying something. Everything below is real, there is just not enough of it.
```

The heatmap and the weak-spot list render normally, because they are real. The next-twenty block is hidden (there is no cell to build from), the target planner is hidden, and the trend and speed blocks show their own thin states. This is the state a brand new account lands in, and it must not look broken: it should look like a page waiting for more data.

## 10.6 No contests

```text
COPY, UNDER THE HEADER

No rated contests yet. The map works from practice submissions; the upsolve queue needs contests and stays empty.
```

An amber hairline banner, full width, 44px tall. The upsolve block is replaced by the same sentence at body size, and the speed block prints `—` for every band.

## 10.7 Codeforces did not answer

```text
COPY, 503

Codeforces did not answer.
Nothing was computed from a partial history, because a partial history gives a wrong diagnosis.
[ Try again ]             retrying in 30s
```

```text
COPY, RATE LIMITED

Codeforces is rate limiting us.
Wait a minute and try again. The page is fine; their API is asking us to slow down.
```

Both replace the page below the header, which stays so the handle is still visible. The retry button re-issues the same job; the countdown runs on the button and disables it.

## 10.8 Stale cache

```text
COPY, BANNER ABOVE THE DIAGNOSIS

Showing data from {age} ago. Codeforces is not answering right now.
```

The age is humanised: `2 hours`, `3 days`. Amber hairline, with a Refresh link on the right that re-runs the job. The page otherwise renders exactly as normal, because the numbers are real, just old.

## 10.9 Target planner states

| State | Copy |
| --- | --- |
| Nothing typed | `Type a rating you want.` |
| Target at or below current | `That is behind you. You are 2174.` |
| Target above 4000 | `Above 4000 nobody has been. Pick something below.` |
| Target above current, no qualifying failures | `No tag has five failures below 2400. The plan is to keep doing what you are doing.` |
| Fewer than three rated contests | Plan shown without the contests line |
| Median contest gain of zero or less | `Your last ten contests gained nothing on average. A rating target is the wrong lever until the failures above come down.` |

## 10.10 Share card modal

```text
COPY

Share card
1080 x 1350. Your diagnosis, your three worst cells, and nothing else.
[ Download PNG ]             [ Close ]
```

The preview is the real image at 320px wide, drawn from the same route the download uses, so what is previewed is what downloads. On a phone the preview is full width and the buttons stack. When the diagnosis kind is `empty` or `thin-history`, the button is disabled and the line under the preview reads: `There is no diagnosis to put on a card yet.`

## 10.11 Something broke on our side

```text
COPY, 500

Something broke on our side.
The error id is {id}. Send it to whoever runs this.
```

The id is eight characters, printed to the server log with the stack trace. Never show a stack trace in the page.
