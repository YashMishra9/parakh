# 12. Visual direction

Dark, quiet, and mostly text. The page has one loud element, the diagnosis, and one loud colour, the top of the heat scale. Everything else gets out of the way.

## 12.1 Palette

| Token | Value | Used for |
| --- | --- | --- |
| `--bg` | `#0B0C0E` | page |
| `--panel` | `#101216` | the card modal and nothing else |
| `--raised` | `#14171A` | input field, buttons |
| `--line` | `#1F2328` | every hairline |
| `--text` | `#E6E8EA` | body and numbers |
| `--muted` | `#8A9199` | labels, secondary numbers |
| `--dim` | `#5C636B` | the least important line on any block |
| `--accent` | `#C2410C` | the 3px rule above the diagnosis, focus rings, nothing else |
| `--good` | `#5FBF8A` | the improving chip |
| `--bad` | `#D4574A` | the worse chip |

## 12.2 The heatmap scale

Five steps of failure rate, flat fills, no gradient. The scale runs from a dark green that reads as "fine" to a deep red that reads as "this is the problem", and it is the only place on the page where colour carries meaning.

| Rate | Fill | Cell text |
| --- | --- | --- |
| 0 to 19% | `#1B3A2F` | `#9AA1A9` |
| 20 to 39% | `#3E4A1E` | `#9AA1A9` |
| 40 to 59% | `#6E4A16` | `#E6E8EA` |
| 60 to 79% | `#8F3418` | `#E6E8EA` |
| 80 to 100% | `#A81E1E` | `#F2F3F4` |
| under 5 attempts | `#14171A`, 1px dashed `#2A2F35` | `#5C636B`, prints `·` |

Cells are 72 x 44 with a 6px radius and a 4px gap, printing the rate as a bare integer: `62`, not `62%`. The legend above the grid says `0% ▁▂▃▄▅ 100%` and `hollow = under 5 attempts`, so the bare number is unambiguous. Rows are tags, sorted by total attempts descending, fourteen visible, with `show all 32` under the grid. The tag column is 180px wide, left aligned, mono at 12px.

## 12.3 Type

| Element | Spec |
| --- | --- |
| Interface | Inter, weights 400, 600, 700 only |
| Every number, handle, tag and band | JetBrains Mono 400 or 500 |
| Scale | 40 / 28 / 22 / 18 / 15 / 13 / 11 px |
| Diagnosis | 40px, weight 600, line height 1.25, max 2 lines on desktop, 4 on a phone |
| Block titles | 11px, weight 600, uppercase, 0.1em tracking, `--muted` |
| Body | 15px, line height 1.55, `--text` |
| Table and list numbers | 13px mono, tabular |

Mono for numbers is not a style choice: rates, attempts and ratings sit in columns and have to line up. Prose in mono would be a costume, so it never happens.

## 12.4 Spacing and shape

A 4px grid. 32px page gutters, 40px between blocks, 16px between a block title and its content, 8px between rows. Radius 6px on cells, 8px on inputs and buttons, 12px on the card modal. One hairline weight, 1px, always `--line`. No shadows anywhere: the page is dark and a shadow is invisible work.

## 12.5 What is banned

- Dashboard tiles, donut charts, sparklines, progress rings, "insights".
- Emoji anywhere, including the share card.
- Gradients, except the flat five-step heat scale, which is not a gradient.
- More than one accent colour per screen.
- Animation beyond a 120ms opacity fade on first paint and a 120ms hover on rows.
- Tooltips that hide the only copy of a number. The rate, the attempts and the failures are always visible.

## 12.6 Visual audit notes

- Banner elements use `--raised` and `1px solid var(--line)` (no off-palette amber).
- Primary button uses `--raised` / `--muted` / `--text`; `--accent` is strictly limited to the 3px rule above the diagnosis and input focus rings.
- Share card footer carries the shareable `/?handle={handle}` link in `--dim` (`#5C636B`), and diagnosis text uses `--text` (`#E6E8EA`).
- Loading stage indicator is a static `1px` ring (no spinning animation).
