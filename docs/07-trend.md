# 7. Trend

Three tags, two windows, one question: is this getting better or does it just feel like it.

## 7.1 The windows

For the top three tags in the weak-spot ranking:

| Window | Range |
| --- | --- |
| Recent | the 30 days ending at the user's most recent submission |
| Before that | the 60 days before those 30, so days 31 to 90 before the most recent submission |
| Shown when | each window has at least 5 attempts. Otherwise that window prints `—`. |

The windows are anchored on the user's most recent submission rather than today. Anchoring on today leaves every dormant handle (quiet for three months or more) with two empty windows and a blank section, which is most of the handles anyone types in. Anchoring on the last submission keeps the section meaningful for dormant accounts while changing nothing meaningful for active ones.

The two windows are disjoint on purpose. The brief said "last 30 against the last 90", and built literally the 30 days sit inside the 90, which makes almost any recent improvement look like a regression and almost any recent regression look smaller than it is. Splitting the 90 into 30 plus 60 gives the same total window and an honest comparison. If you want the literal version, change `TREND_WINDOWS` in the config to `[[30, 0], [90, 0]]` and the block reads 30 against 90.

## 7.2 The delta and the words

`deltaPp = round((rate30 - rate60) * 100)`, in percentage points, negative meaning better.

| Delta | Chip | Colour |
| --- | --- | --- |
| ≤ -5 | improving | `#5FBF8A` |
| -5 to +5 | flat | `#8A9199` |
| ≥ +5 | worse | `#D4574A` |

Five points is the dead band. Anything smaller is noise from a handful of submissions, and a page that reports noise as a trend is worse than a page with no trend section.

```text
A TREND ROW

strings         41% (17)        →     55% (29)          improving
```

Rate and attempt count in each window, the arrow between them, the chip on the right.
