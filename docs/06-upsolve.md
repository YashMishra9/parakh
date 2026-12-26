# 6. Upsolve queue

Every problem failed during a contest and never solved afterwards. It is the pile everyone ignores, and for most people it is larger than they think.

## 6.1 What counts as a contest failure

A submission is an in-contest attempt when all of these hold:

- its verdict is a counted failure ([4.1](04-analysis.md#41-what-counts-as-an-attempt-and-what-counts-as-a-failure))
- `relativeTimeSeconds` is present and ≥ 0
- `relativeTimeSeconds` ≤ `contest.durationSeconds` + 300, or ≤ 10,800 when the contest is missing from `contest.list`

The 300 second grace covers submissions made in the seconds after the round officially ends. Practice submissions have a `relativeTimeSeconds` measured from the contest start too, but far outside the window: on the worked example one practice submission sits at 480,841 seconds, five and a half days after the round began. The duration test is what separates the two, and it is the only reliable separator.

## 6.2 Solved since

A queued problem leaves the queue when the player has an OK submission on the same problem key with a timestamp later than the failure. Solving it in the same contest after a wrong answer counts, and correctly: that is the behaviour we want more of. The key is `(contestId, index)`, so a gym version and a regular version of the same problem are two different problems, which is right, because they are.

One row per problem: the most recent in-contest failure on it. A problem failed in three different contests is one row, dated by the latest failure, because the queue is a list of debts and not a list of events.

## 6.3 The row and the order

```text
UPSOLVE ROW

Korney Korneevich and XOR (hard version)                     2400     TLE   Round 750 (Div. 2)   34d ago
```

Newest first by failure date. Twenty-five rows, then a Show all 26 control. The verdict is abbreviated to three or four letters (`WA`, `TLE`, `MLE`, `RE`, `CE`) and the full name is in the tooltip. Days ago is computed against the moment of the request, not against the cache time.

## 6.4 Empty and thin cases

No contest history at all, or every contest failure since solved: `Nothing to upsolve. Every problem you failed in a contest, you have since solved.` A handle with practice submissions but no contests gets the same block with a different line: `No rated contests yet. The map works from practice submissions; this queue needs contests and stays empty.`
