# 2. The page, top to bottom

One column, one scroll. The order is not decoration: each block answers the question the block above it raises.

## 2.1 The wireframe

```text
──────────────────────────────────────────────────────────────────────────
  Fefer_Ivan          rating 2174 · max 2476      2 min ago   refresh   card
──────────────────────────────────────────────────────────────────────────
  THE DIAGNOSIS

  Your worst band is strings at 2200–2400: 92% failed over 24 attempts.
──────────────────────────────────────────────────────────────────────────
  WHERE YOU LOSE                        0% ▁▂▃▄▅ 100%      ○ under 5

             800   1000 1200 1400 1600 1800 2000 2200 2400
  implementation ·     14    22    38    51    63    71    78    84
  graphs          ·     ·     9    24    40    55    62    66    71
  strings         ·     ·    11    85    44    52    60    92    88
  dp              ·    18    27    41    57    61    69    74    79
  … 28 more rows                                     show all 32 →
──────────────────────────────────────────────────────────────────────────
  WEAK SPOTS                   ranked by failure rate, bands you are
                               expected to handle decide the sentence

  1 number theory 2200–2400      9   9   100%   ████████████   +28pp   thin
  2 strings         2200–2400   24 22     92%   ███████████    +20pp
  3 sortings        2200–2400   39 34     87%   ██████████     +15pp
  … 7 more
──────────────────────────────────────────────────────────────────────────
  NEXT TWENTY        strings at 2300, unsolved, easiest first    [copy]

  2300 E. A Simple Task           strings, data structures        →
  2300 G. Anthem of Berland       strings, dp                     →
  … 18 more
──────────────────────────────────────────────────────────────────────────
  UPSOLVE        26 problems you failed in a contest and never came back
                 to. Newest first.

  Korney Korneevich and XOR   2400 TLE Round 750 (Div. 2)     34d ago
──────────────────────────────────────────────────────────────────────────
  TREND          last 30 days against the 60 before it

  strings      41% (17)   →   55% (29)   improving
──────────────────────────────────────────────────────────────────────────
  SPEED          minutes from contest start to accepted

  1400–1600    48 min (44)   field 29 min   1.7x   slow
──────────────────────────────────────────────────────────────────────────
  TARGET         type a rating you want

  [ 2400 ]   To reach 2400 you need implementation and math to stop
             costing you. They are 277 of the 1,075 failures you have
             below 2400, 26%.
──────────────────────────────────────────────────────────────────────────
```

## 2.2 Why this order

| Block | The question it answers |
| --- | --- |
| Header | Whose page is this, what are they rated, and how old is the data. |
| Diagnosis | What is wrong, in one sentence. If they read nothing else, they read this. |
| Heatmap | Is the sentence true? Here is every tag against every band, so it can be checked by eye. |
| Weak spots | What else is wrong, ranked, with the sample size next to the rate. |
| Next twenty | What do I do about it tonight. |
| Upsolve | What am I already behind on. This is the pile everyone ignores. |
| Trend | Is it getting better or does it just feel like it. |
| Speed | Am I losing to accuracy or to the clock. |
| Target | What does the number I actually want require. |

Everything below the fold is optional reading. The diagnosis, the heatmap and the next twenty are the product; the rest is depth for someone who has already decided the page is right about them.

## 2.3 Width and rhythm

Content column 1120px maximum, 32px gutters, centred, with 64px of air above the header and 96px below the last block. On a laptop the heatmap and the weak-spot list both fit without horizontal scrolling at 1280px wide. Nothing is a card with a shadow. Blocks are separated by a 1px hairline at `#1F2328` and 40px of vertical space, and that is the only structure the page needs.

## 2.4 On a phone

One column, same order. The heatmap scrolls horizontally inside its own block, with the tag labels pinned to the left edge. The diagnosis drops from 40px to 28px and is allowed four lines. The header collapses to handle plus rating, with the refresh and card buttons as 40px icon buttons on the right. Everything else stacks without changes. This matters more than it sounds: the first person to open the link will be on a phone, in a queue somewhere.

## 2.5 Shareable URLs

`/?handle={handle}` loads and renders that handle's diagnosis on first paint without touching the input (`/h/{handle}` also remains supported). The share-card footer carries the same `/?handle={handle}` link.

## 2.6 Compare mode

Adding `&vs={secondHandle}` (or `?vs={secondHandle}` on `/h/{handle}`) renders both diagnoses side by side in the same blocks and order with no new page and no new chart. On a phone (390px) the two columns stack vertically so every weaker cell stays legible.

## 2.7 Upsolve progress

Each upsolve row has a local done toggle persisted in `localStorage` under `parakh:upsolve:{handle}` (lowercased). No accounts, no server writes.

## 2.8 Export

The Weak spots header provides two compact exports: `Export PNG` (the existing 1080×1350 satori card) and `Export CSV` (the weak list generated client-side).

## 2.9 Keyboard

`/` focuses the handle field (returning to `/` when on a result page), `Enter` submits, and `Esc` clears the input and returns to the empty landing state (or closes the share-card modal first if open).
