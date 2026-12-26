# 11. The share card

One image of the diagnosis, dark, that someone can post. It is the only part of the product that leaves the page, so it carries the sentence and almost nothing else.

## 11.1 Format

| Rule | Value |
| --- | --- |
| Size | 1080 x 1350 px, 4:5 portrait, sRGB PNG |
| Route | `GET /api/card/:handle.png`, cached 30 minutes with the analysis |
| Renderer | satori to SVG, `@resvg/resvg-js` to PNG, no headless browser |
| Fonts | Inter 600 and JetBrains Mono 500, bundled as `.ttf` in `assets/fonts` (satori does not read woff2) |
| Second route | `/api/card/:handle.png?format=og` gives 1200 x 630 for the link preview |

## 11.2 What is on it

| Element | Spec |
| --- | --- |
| Background | `#0B0C0E`, 72px padding all round |
| Handle | JetBrains Mono 500, 40px, `#E6E8EA`, top left |
| Rating line | JetBrains Mono 400, 26px, `#8A9199`, 12px under the handle: `rating 2174 · max 2476` |
| Diagnosis | Inter 600, 44px, line height 1.3, `#F5F6F7`, maximum 5 lines, ellipsis beyond. Starts 96px below the rating line. |
| Rule | 1px `#1F2328`, full width, 48px above and below |
| Mini heatmap | 6 tags by 6 bands, cell 96 x 64, gap 6, radius 6, same scale as the page. Tag labels in the left column, 18px mono `#8A9199`. |
| Three rows | 22px mono, one per weak cell: `strings · 2200–2400 · 92%` |
| Footer | Left: `parakh`, 18px mono `#6B7280`. Right: the date, `26 Dec 2026`. |

No URL, no QR code, no avatar, no rating graph. The card is for someone scrolling past it, and the only thing that survives a two-second glance is the sentence and the reddest cell.

## 11.3 The OG image

1200 x 630, same colours, the handle at 34px, the diagnosis at 40px capped at three lines, the rating line under it, and the wordmark bottom left. Wired into `<meta property="og:image">` so the link unfurls with the sentence rather than a generic preview. It is generated from the same analysis, so it never disagrees with the page.
