# 5. Next twenty

The sentence says what is broken. This block says what to do about it tonight, and it has to be twenty problems the person has genuinely never touched.

## 5.1 Which tag, which rating

| Rule | Value |
| --- | --- |
| Tag | the tag of the diagnosis cell (the top solid eligible cell), not necessarily rank 1 in the list |
| Target rating | `ceil((currentRating + 100) / 100) * 100`; 1300 for an unrated handle |
| Hidden when | the diagnosis kind is `empty` or `thin-history`: there is no cell to build from |

Plus 100 rather than "the next band" because the band above your rating is often 200 points up, and a 200 point jump is where people quit. One hundred is a stretch, not a wall.

## 5.2 The candidate set

From the cached `problemset.problems`, a problem qualifies when all of these hold:

```text
the diagnosis tag is in its tags
it has a rating
the player has no submission on it at all, solved or not
abs(rating - target) <= widenedBy
```

Excluding attempted problems as well as solved ones keeps this list and the upsolve queue disjoint. A problem you have already failed twice is not a new problem, it is a debt, and it belongs in the other list. The brief said "not already solved"; this is stricter, on purpose, and it is the reason the two lists never show the same row.

## 5.3 The widening ladder

Some tag and rating combinations are thin. Geometry at 2300 had 15 unsolved candidates; strings at 2300 had 24; some tags at 3500 have none at all.

| Rung | Window | Take it when |
| --- | --- | --- |
| 0 | rating = target | at least 20 candidates |
| 1 | target ± 100 | at least 20 candidates |
| 2 | target ± 200 | at least 20 candidates |
| 3 | target ± 300 | always, and show however many exist |

Take the first rung with 20 or more, sort, slice to 20. If rung 3 still has fewer than 20, show what exists and add one line under the list: `Only {n} unsolved problems exist in {tag} within 300 of {target}.` Never pad with a different tag: the list is the prescription and a mixed list is not a prescription.

## 5.4 The order

Sorted by rating ascending, then by `solvedCount` descending, then by contest id ascending. Within one rating, more solvers means easier, which is the closest thing to a difficulty order that public data gives us. The result is a list that starts at the easiest thing that is still a stretch.

## 5.5 The row

```text
ROW LAYOUT, ONE LINE EACH

2300      E. A Simple Task            strings, data structures              ↗
```

Rating in mono on the left, index letter and name next, up to three tags in muted text, and the whole row is the link to `https://codeforces.com/problemset/problem/{contestId}/{index}`, opening in a new tab.

The Copy list button puts this on the clipboard, one problem per line, ready to paste into a notes app:

```text
2300 E. A Simple Task - https://codeforces.com/problemset/problem/558/E
2300 G. Anthem of Berland - https://codeforces.com/problemset/problem/808/G
```

No markdown, no bullets, no numbering: the person pasting it into their own notes will add their own structure, and the URLs have to survive the paste.
