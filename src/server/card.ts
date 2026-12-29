import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import satori from "satori";
import { APP_NAME, MIN_ATTEMPTS } from "../shared/config.js";
import type { FullAnalysis } from "./jobs.js";

const CARD_CACHE_TTL_MS = 30 * 60 * 1000;

const TOKENS = {
  bg: "#0A0A0C",
  ink: "#F4F1EA",
  muted: "#8C8C95",
  dim: "#5C5C66",
  accent: "#7FD9C6",
  accentDim: "#2E7D6F",
  rule: "rgba(244, 241, 234, 0.13)",
  track: "rgba(244, 241, 234, 0.10)",
  glow:
    "radial-gradient(900px 480px at 78% 12%, rgba(127, 217, 198, 0.055), transparent 70%)",
};

const HEAT_FILL = ["#1B2A27", "#23413A", "#2F5D46", "#7A6A34", "#A34A34"] as const;

interface CachedCard {
  png: Buffer;
  generatedAtMs: number;
}

const cardCache = new Map<string, CachedCard>();

let cachedFonts: Array<{
  name: string;
  data: Buffer;
  weight: 400 | 500;
  style: "normal" | "italic";
}> | null = null;

function resolveFontsDir(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidate = path.resolve(currentDir, "../../assets/fonts");
  if (fs.existsSync(candidate)) {
    return candidate;
  }
  return path.resolve(process.cwd(), "assets/fonts");
}

function loadFonts() {
  if (cachedFonts) {
    return cachedFonts;
  }
  const dir = resolveFontsDir();
  cachedFonts = [
    {
      name: "Playfair Display",
      data: fs.readFileSync(path.join(dir, "PlayfairDisplay-Regular.ttf")),
      weight: 400,
      style: "normal",
    },
    {
      name: "Playfair Display",
      data: fs.readFileSync(path.join(dir, "PlayfairDisplay-Italic.ttf")),
      weight: 400,
      style: "italic",
    },
    {
      name: "Inter",
      data: fs.readFileSync(path.join(dir, "Inter-400.ttf")),
      weight: 400,
      style: "normal",
    },
    {
      name: "Inter",
      data: fs.readFileSync(path.join(dir, "Inter-500.ttf")),
      weight: 500,
      style: "normal",
    },
  ];
  return cachedFonts;
}

function heatFill(ratePct: number): string {
  if (ratePct >= 80) return HEAT_FILL[4];
  if (ratePct >= 60) return HEAT_FILL[3];
  if (ratePct >= 40) return HEAT_FILL[2];
  if (ratePct >= 20) return HEAT_FILL[1];
  return HEAT_FILL[0];
}

function formatCardDate(iso: string): string {
  const date = new Date(iso);
  const months = [
    "JAN", "FEB", "MAR", "APR", "MAY", "JUN",
    "JUL", "AUG", "SEP", "OCT", "NOV", "DEC",
  ];
  return `${date.getUTCDate()} ${months[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

function bandEnDash(key: string): string {
  return key.replace("-", "\u2013");
}

function bandShortLabel(key: string): string {
  return key.split("-")[0] ?? key;
}

function clampSentence(sentence: string, maxChars: number): string {
  if (sentence.length <= maxChars) {
    return sentence;
  }
  return `${sentence.slice(0, maxChars - 1).trimEnd()}\u2026`;
}

function el(
  type: string,
  style: Record<string, string | number>,
  children: unknown,
) {
  return {
    type,
    props: {
      style,
      children,
    },
  };
}

function buildHeadlineNode(
  sentence: string,
  tag: string | undefined,
  fontSize: number,
  width: number,
  maxHeight: number,
) {
  const text = clampSentence(sentence, 180);
  const tagIdx = tag ? text.indexOf(tag) : -1;
  const wordGap = Math.round(fontSize * 0.25);

  const tokens: Array<{ text: string; accent: boolean; trailingPunct?: string }> = [];

  const pushSegment = (segment: string, accent: boolean) => {
    const parts = segment.split(/\s+/).filter(Boolean);
    for (const part of parts) {
      tokens.push({ text: part, accent });
    }
  };

  if (tag && tagIdx !== -1) {
    const before = text.slice(0, tagIdx);
    const afterRaw = text.slice(tagIdx + tag.length);
    const punctMatch = afterRaw.match(/^([,.:;!?]+)/);
    const trailingPunct = punctMatch ? punctMatch[1] : undefined;
    const after = punctMatch ? afterRaw.slice(punctMatch[1].length) : afterRaw;

    pushSegment(before, false);
    const tagParts = tag.split(/\s+/).filter(Boolean);
    for (let i = 0; i < tagParts.length; i++) {
      tokens.push({
        text: tagParts[i],
        accent: true,
        trailingPunct: i === tagParts.length - 1 ? trailingPunct : undefined,
      });
    }
    pushSegment(after, false);
  } else {
    pushSegment(text, false);
  }

  return el(
    "div",
    {
      display: "flex",
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "baseline",
      width,
      maxHeight,
      overflow: "hidden",
      rowGap: 4,
    },
    tokens.map((tok, i) => {
      const hasGap = i < tokens.length - 1;
      const wordEl = el(
        "div",
        {
          display: "flex",
          fontFamily: "Playfair Display",
          fontWeight: 400,
          fontStyle: tok.accent ? "italic" : "normal",
          fontSize,
          lineHeight: 1.18,
          letterSpacing: "-0.01em",
          color: tok.accent ? TOKENS.accent : TOKENS.ink,
        },
        tok.text,
      );

      if (!tok.trailingPunct) {
        return el(
          "div",
          {
            display: "flex",
            marginRight: hasGap ? wordGap : 0,
          },
          wordEl,
        );
      }

      return el(
        "div",
        {
          display: "flex",
          flexDirection: "row",
          alignItems: "baseline",
          marginRight: hasGap ? wordGap : 0,
        },
        [
          wordEl,
          el(
            "div",
            {
              display: "flex",
              fontFamily: "Playfair Display",
              fontWeight: 400,
              fontStyle: "normal",
              fontSize,
              lineHeight: 1.18,
              color: TOKENS.ink,
            },
            tok.trailingPunct,
          ),
        ],
      );
    }),
  );
}

function buildPortraitNode(data: FullAnalysis, shareLink: string) {
  const ratingText =
    data.user.rating != null
      ? `RATING ${data.user.rating}${data.user.maxRating != null ? ` \u00b7 MAX ${data.user.maxRating}` : ""}`
      : "UNRATED";

  const source =
    data.grid && data.grid.length > 0
      ? data.grid
      : data.cells.map((c) => ({
          tag: c.tag,
          band: c.band,
          attempts: c.attempts,
          failures: c.failures,
        }));

  const tagTotals = new Map<string, number>();
  const cellMap = new Map<string, { attempts: number; failures: number }>();
  for (const item of source) {
    tagTotals.set(item.tag, (tagTotals.get(item.tag) ?? 0) + item.attempts);
    cellMap.set(`${item.tag}\0${item.band}`, {
      attempts: item.attempts,
      failures: item.failures,
    });
  }

  const topTags = [...tagTotals.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 7)
    .map(([tag]) => tag);

  const selectedBands = data.bands.slice(-9);
  const weakRows = data.weak.slice(0, 3);

  const tagColWidth = 228;
  const cellGap = 6;
  const bandCount = Math.max(1, selectedBands.length);
  const maxGridWidth = 936 - tagColWidth - 20;
  const cellW = Math.min(64, Math.floor((maxGridWidth - (bandCount - 1) * cellGap) / bandCount));
  const cellH = Math.round(cellW * (19 / 26));

  const heatmapRows = topTags.map((tag) => {
    const label = tag.length > 22 ? `${tag.slice(0, 21)}\u2026` : tag;
    const squares = selectedBands.map((band) => {
      const entry = cellMap.get(`${tag}\0${band}`);
      const attempts = entry?.attempts ?? 0;
      const failures = entry?.failures ?? 0;
      const isSolid = attempts >= MIN_ATTEMPTS;
      const ratePct = attempts > 0 ? Math.round((failures / attempts) * 100) : 0;
      const fill = isSolid ? heatFill(ratePct) : HEAT_FILL[0];
      return el(
        "div",
        {
          display: "flex",
          width: cellW,
          height: cellH,
          borderRadius: 2,
          backgroundColor: fill,
        },
        null,
      );
    });

    return el(
      "div",
      {
        display: "flex",
        flexDirection: "row",
        alignItems: "center",
        gap: cellGap,
      },
      [
        el(
          "div",
          {
            display: "flex",
            justifyContent: "flex-end",
            width: tagColWidth,
            paddingRight: 18,
            color: TOKENS.muted,
            fontFamily: "Inter",
            fontWeight: 400,
            fontSize: 15,
          },
          label,
        ),
        ...squares,
      ],
    );
  });

  const bandLabelsRow = el(
    "div",
    {
      display: "flex",
      flexDirection: "row",
      alignItems: "center",
      gap: cellGap,
      marginTop: 8,
    },
    [
      el("div", { display: "flex", width: tagColWidth, paddingRight: 18 }, null),
      ...selectedBands.map((band) =>
        el(
          "div",
          {
            display: "flex",
            width: cellW,
            justifyContent: "center",
            fontFamily: "Inter",
            fontWeight: 400,
            fontSize: 12,
            color: TOKENS.dim,
          },
          bandShortLabel(band),
        ),
      ),
    ],
  );

  const weakElements = weakRows.map((row, idx) => {
    const pct = Math.round(row.rate * 100);
    const isLast = idx === weakRows.length - 1;
    return el(
      "div",
      {
        display: "flex",
        flexDirection: "column",
        width: 936,
        paddingTop: 16,
        paddingBottom: isLast ? 4 : 16,
        borderBottom: isLast ? "none" : `1px solid ${TOKENS.rule}`,
      },
      [
        el(
          "div",
          {
            display: "flex",
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            width: 936,
          },
          [
            el(
              "div",
              {
                display: "flex",
                flexDirection: "column",
              },
              [
                el(
                  "div",
                  {
                    display: "flex",
                    fontFamily: "Playfair Display",
                    fontWeight: 400,
                    fontSize: 28,
                    color: TOKENS.ink,
                    lineHeight: 1.2,
                  },
                  row.tag,
                ),
                el(
                  "div",
                  {
                    display: "flex",
                    fontFamily: "Inter",
                    fontWeight: 400,
                    fontSize: 15,
                    color: TOKENS.dim,
                    marginTop: 4,
                    letterSpacing: "0.03em",
                  },
                  `${bandEnDash(row.band)} \u00b7 ${row.attempts} attempts`,
                ),
              ],
            ),
            el(
              "div",
              {
                display: "flex",
                fontFamily: "Playfair Display",
                fontWeight: 400,
                fontSize: 34,
                color: TOKENS.ink,
              },
              `${pct}%`,
            ),
          ],
        ),
        el(
          "div",
          {
            display: "flex",
            width: 936,
            height: 2,
            backgroundColor: TOKENS.track,
            marginTop: 12,
          },
          el(
            "div",
            {
              display: "flex",
              width: Math.max(0, Math.min(936, Math.round((pct / 100) * 936))),
              height: 2,
              backgroundColor: TOKENS.accentDim,
            },
            null,
          ),
        ),
      ],
    );
  });

  return el(
    "div",
    {
      display: "flex",
      flexDirection: "column",
      width: 1080,
      height: 1350,
      backgroundColor: TOKENS.bg,
      backgroundImage: TOKENS.glow,
      color: TOKENS.ink,
      fontFamily: "Inter",
    },
    [
      el(
        "div",
        {
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: 936,
          height: 1206,
          marginTop: 72,
          marginLeft: 72,
        },
        [
          el(
            "div",
            {
              display: "flex",
              flexDirection: "column",
              width: 936,
            },
            [
              // Header
              el(
                "div",
                {
                  display: "flex",
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "baseline",
                  width: 936,
                  paddingBottom: 24,
                  borderBottom: `1px solid ${TOKENS.rule}`,
                },
                [
                  el(
                    "div",
                    {
                      display: "flex",
                      fontFamily: "Inter",
                      fontWeight: 500,
                      fontSize: 14,
                      letterSpacing: "0.22em",
                      color: TOKENS.dim,
                    },
                    APP_NAME.toUpperCase(),
                  ),
                  el(
                    "div",
                    {
                      display: "flex",
                      flexDirection: "row",
                      alignItems: "baseline",
                      gap: 20,
                    },
                    [
                      el(
                        "div",
                        {
                          display: "flex",
                          fontFamily: "Playfair Display",
                          fontWeight: 400,
                          fontSize: 32,
                          color: TOKENS.ink,
                        },
                        data.user.handle,
                      ),
                      el(
                        "div",
                        {
                          display: "flex",
                          fontFamily: "Inter",
                          fontWeight: 500,
                          fontSize: 13,
                          letterSpacing: "0.22em",
                          color: TOKENS.dim,
                        },
                        ratingText,
                      ),
                    ],
                  ),
                ],
              ),
              // Diagnosis
              el(
                "div",
                {
                  display: "flex",
                  fontFamily: "Inter",
                  fontWeight: 500,
                  fontSize: 13,
                  letterSpacing: "0.22em",
                  color: TOKENS.dim,
                  marginTop: 52,
                  marginBottom: 18,
                },
                "THE DIAGNOSIS",
              ),
              buildHeadlineNode(
                data.diagnosis.sentence,
                data.diagnosis.cell?.tag,
                50,
                936,
                220,
              ),
              // Top rule before analysis
              el(
                "div",
                {
                  display: "flex",
                  width: 936,
                  height: 1,
                  backgroundColor: TOKENS.rule,
                  marginTop: 48,
                  marginBottom: 32,
                },
                null,
              ),
              // Heatmap
              el(
                "div",
                {
                  display: "flex",
                  fontFamily: "Inter",
                  fontWeight: 500,
                  fontSize: 13,
                  letterSpacing: "0.22em",
                  color: TOKENS.dim,
                  marginBottom: 20,
                },
                "WHERE YOU LOSE",
              ),
              el(
                "div",
                {
                  display: "flex",
                  flexDirection: "column",
                  gap: cellGap,
                  width: 936,
                },
                [...heatmapRows, bandLabelsRow],
              ),
              // Weak spots
              el(
                "div",
                {
                  display: "flex",
                  fontFamily: "Inter",
                  fontWeight: 500,
                  fontSize: 13,
                  letterSpacing: "0.22em",
                  color: TOKENS.dim,
                  marginTop: 44,
                  marginBottom: 8,
                },
                "WEAK SPOTS",
              ),
              el(
                "div",
                {
                  display: "flex",
                  flexDirection: "column",
                  width: 936,
                },
                weakElements,
              ),
            ],
          ),
          // Footer
          el(
            "div",
            {
              display: "flex",
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              width: 936,
              paddingTop: 20,
              borderTop: `1px solid ${TOKENS.rule}`,
            },
            [
              el(
                "div",
                {
                  display: "flex",
                  fontFamily: "Inter",
                  fontWeight: 400,
                  fontSize: 13,
                  letterSpacing: "0.03em",
                  color: TOKENS.dim,
                },
                shareLink,
              ),
              el(
                "div",
                {
                  display: "flex",
                  fontFamily: "Inter",
                  fontWeight: 400,
                  fontSize: 13,
                  letterSpacing: "0.14em",
                  color: TOKENS.dim,
                },
                formatCardDate(data.generatedAt),
              ),
            ],
          ),
        ],
      ),
    ],
  );
}

function buildOgNode(data: FullAnalysis, shareLink: string) {
  const ratingText =
    data.user.rating != null
      ? `RATING ${data.user.rating}${data.user.maxRating != null ? ` \u00b7 MAX ${data.user.maxRating}` : ""}`
      : "UNRATED";

  return el(
    "div",
    {
      display: "flex",
      flexDirection: "column",
      width: 1200,
      height: 630,
      backgroundColor: TOKENS.bg,
      backgroundImage: TOKENS.glow,
      color: TOKENS.ink,
      fontFamily: "Inter",
    },
    [
      el(
        "div",
        {
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: 1072,
          height: 502,
          marginTop: 64,
          marginLeft: 64,
        },
        [
          el(
            "div",
            {
              display: "flex",
              flexDirection: "column",
              width: 1072,
            },
            [
              el(
                "div",
                {
                  display: "flex",
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "baseline",
                  width: 1072,
                  paddingBottom: 20,
                  borderBottom: `1px solid ${TOKENS.rule}`,
                },
                [
                  el(
                    "div",
                    {
                      display: "flex",
                      fontFamily: "Inter",
                      fontWeight: 500,
                      fontSize: 13,
                      letterSpacing: "0.22em",
                      color: TOKENS.dim,
                    },
                    APP_NAME.toUpperCase(),
                  ),
                  el(
                    "div",
                    {
                      display: "flex",
                      flexDirection: "row",
                      alignItems: "baseline",
                      gap: 20,
                    },
                    [
                      el(
                        "div",
                        {
                          display: "flex",
                          fontFamily: "Playfair Display",
                          fontWeight: 400,
                          fontSize: 28,
                          color: TOKENS.ink,
                        },
                        data.user.handle,
                      ),
                      el(
                        "div",
                        {
                          display: "flex",
                          fontFamily: "Inter",
                          fontWeight: 500,
                          fontSize: 12,
                          letterSpacing: "0.22em",
                          color: TOKENS.dim,
                        },
                        ratingText,
                      ),
                    ],
                  ),
                ],
              ),
              el(
                "div",
                {
                  display: "flex",
                  fontFamily: "Inter",
                  fontWeight: 500,
                  fontSize: 13,
                  letterSpacing: "0.22em",
                  color: TOKENS.dim,
                  marginTop: 64,
                  marginBottom: 18,
                },
                "THE DIAGNOSIS",
              ),
              buildHeadlineNode(
                data.diagnosis.sentence,
                data.diagnosis.cell?.tag,
                48,
                1072,
                200,
              ),
            ],
          ),
          el(
            "div",
            {
              display: "flex",
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              width: 1072,
              paddingTop: 18,
              borderTop: `1px solid ${TOKENS.rule}`,
            },
            [
              el(
                "div",
                {
                  display: "flex",
                  fontFamily: "Inter",
                  fontWeight: 400,
                  fontSize: 13,
                  letterSpacing: "0.03em",
                  color: TOKENS.dim,
                },
                shareLink,
              ),
              el(
                "div",
                {
                  display: "flex",
                  fontFamily: "Inter",
                  fontWeight: 400,
                  fontSize: 13,
                  letterSpacing: "0.14em",
                  color: TOKENS.dim,
                },
                formatCardDate(data.generatedAt),
              ),
            ],
          ),
        ],
      ),
    ],
  );
}

export async function renderCardPng(
  data: FullAnalysis,
  format: "card" | "og",
  shareLink?: string,
): Promise<Buffer> {
  const footerLink =
    shareLink ??
    `${APP_NAME.toLowerCase()} \u00b7 ?handle=${encodeURIComponent(data.user.handle)}`;
  const cacheKey = `${data.user.handle.toLowerCase()}:${format}:${data.generatedAt}:${footerLink}`;
  const cached = cardCache.get(cacheKey);
  if (cached && Date.now() - cached.generatedAtMs < CARD_CACHE_TTL_MS) {
    return cached.png;
  }

  const width = format === "og" ? 1200 : 1080;
  const height = format === "og" ? 630 : 1350;
  const node =
    format === "og"
      ? buildOgNode(data, footerLink)
      : buildPortraitNode(data, footerLink);

  const svg = await satori(node as Parameters<typeof satori>[0], {
    width,
    height,
    fonts: loadFonts(),
  });

  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: width },
  });
  const png = Buffer.from(resvg.render().asPng());

  cardCache.set(cacheKey, { png, generatedAtMs: Date.now() });
  return png;
}
