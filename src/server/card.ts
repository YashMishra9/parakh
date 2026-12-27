import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import satori from "satori";
import { APP_NAME, MIN_ATTEMPTS } from "../shared/config.js";
import type { FullAnalysis } from "./jobs.js";

const CARD_CACHE_TTL_MS = 30 * 60 * 1000;

interface CachedCard {
  png: Buffer;
  generatedAtMs: number;
}

const cardCache = new Map<string, CachedCard>();

let cachedFonts: Array<{
  name: string;
  data: Buffer;
  weight: 400 | 500 | 600;
  style: "normal";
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
      name: "Inter",
      data: fs.readFileSync(path.join(dir, "Inter-SemiBold.ttf")),
      weight: 600,
      style: "normal",
    },
    {
      name: "JetBrains Mono",
      data: fs.readFileSync(path.join(dir, "JetBrainsMono-Regular.ttf")),
      weight: 400,
      style: "normal",
    },
    {
      name: "JetBrains Mono",
      data: fs.readFileSync(path.join(dir, "JetBrainsMono-Medium.ttf")),
      weight: 500,
      style: "normal",
    },
  ];
  return cachedFonts;
}

function heatFill(ratePct: number): { bg: string; color: string } {
  if (ratePct >= 80) return { bg: "#A81E1E", color: "#F2F3F4" };
  if (ratePct >= 60) return { bg: "#8F3418", color: "#E6E8EA" };
  if (ratePct >= 40) return { bg: "#6E4A16", color: "#E6E8EA" };
  if (ratePct >= 20) return { bg: "#3E4A1E", color: "#9AA1A9" };
  return { bg: "#1B3A2F", color: "#9AA1A9" };
}

function formatCardDate(iso: string): string {
  const date = new Date(iso);
  const months = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  return `${date.getUTCDate()} ${months[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

function bandEnDash(key: string): string {
  return key.replace("-", "\u2013");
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

function buildPortraitNode(data: FullAnalysis, shareLink: string) {
  const ratingText =
    data.user.rating != null
      ? `rating ${data.user.rating}${data.user.maxRating != null ? ` \u00b7 max ${data.user.maxRating}` : ""}`
      : "unrated";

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
    .slice(0, 6)
    .map(([tag]) => tag);

  const selectedBands = data.bands.slice(-6);
  const weakRows = data.weak.slice(0, 3);

  const heatmapRows = topTags.map((tag) => {
    const label = tag.length > 18 ? `${tag.slice(0, 17)}\u2026` : tag;
    const squares = selectedBands.map((band) => {
      const entry = cellMap.get(`${tag}\0${band}`);
      const attempts = entry?.attempts ?? 0;
      const failures = entry?.failures ?? 0;
      if (attempts < MIN_ATTEMPTS) {
        return el(
          "div",
          {
            display: "flex",
            width: 96,
            height: 64,
            borderRadius: 6,
            backgroundColor: "#14171A",
            border: "1px dashed #2A2F35",
            alignItems: "center",
            justifyContent: "center",
            color: "#5C636B",
            fontFamily: "JetBrains Mono",
            fontSize: 22,
          },
          "\u00b7",
        );
      }
      const ratePct = Math.round((failures / attempts) * 100);
      const { bg, color } = heatFill(ratePct);
      return el(
        "div",
        {
          display: "flex",
          width: 96,
          height: 64,
          borderRadius: 6,
          backgroundColor: bg,
          alignItems: "center",
          justifyContent: "center",
          color,
          fontFamily: "JetBrains Mono",
          fontSize: 22,
          fontWeight: 500,
        },
        String(ratePct),
      );
    });

    return el(
      "div",
      {
        display: "flex",
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
      },
      [
        el(
          "div",
          {
            display: "flex",
            width: 240,
            color: "#8A9199",
            fontFamily: "JetBrains Mono",
            fontSize: 18,
            paddingRight: 16,
          },
          label,
        ),
        ...squares,
      ],
    );
  });

  const weakElements = weakRows.map((row) =>
    el(
      "div",
      {
        display: "flex",
        flexDirection: "row",
        alignItems: "center",
        fontFamily: "JetBrains Mono",
        fontSize: 22,
        color: "#E6E8EA",
        gap: 12,
      },
      [
        el("div", { display: "flex", color: "#E6E8EA" }, row.tag),
        el("div", { display: "flex", color: "#5C636B" }, "\u00b7"),
        el("div", { display: "flex", color: "#8A9199" }, bandEnDash(row.band)),
        el("div", { display: "flex", color: "#5C636B" }, "\u00b7"),
        el(
          "div",
          { display: "flex", color: "#E6E8EA", fontWeight: 500 },
          `${Math.round(row.rate * 100)}%`,
        ),
      ],
    ),
  );

  return el(
    "div",
    {
      display: "flex",
      flexDirection: "column",
      width: 1080,
      height: 1350,
      backgroundColor: "#0B0C0E",
      color: "#E6E8EA",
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
              el(
                "div",
                {
                  display: "flex",
                  fontFamily: "JetBrains Mono",
                  fontWeight: 500,
                  fontSize: 40,
                  color: "#E6E8EA",
                  width: 936,
                },
                data.user.handle,
              ),
              el(
                "div",
                {
                  display: "flex",
                  fontFamily: "JetBrains Mono",
                  fontWeight: 400,
                  fontSize: 26,
                  color: "#8A9199",
                  marginTop: 12,
                  width: 936,
                },
                ratingText,
              ),
              el(
                "div",
                {
                  display: "flex",
                  flexWrap: "wrap",
                  marginTop: 96,
                  fontFamily: "Inter",
                  fontWeight: 600,
                  fontSize: 44,
                  lineHeight: 1.3,
                  color: "#E6E8EA",
                  width: 936,
                  maxHeight: 286,
                  overflow: "hidden",
                },
                clampSentence(data.diagnosis.sentence, 180),
              ),
              el(
                "div",
                {
                  display: "flex",
                  width: 936,
                  height: 1,
                  backgroundColor: "#1F2328",
                  marginTop: 48,
                  marginBottom: 48,
                },
                null,
              ),
              el(
                "div",
                {
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  width: 936,
                },
                heatmapRows,
              ),
              el(
                "div",
                {
                  display: "flex",
                  flexDirection: "column",
                  gap: 14,
                  marginTop: 48,
                  width: 936,
                },
                weakElements,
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
              width: 936,
              height: 28,
            },
            [
              el(
                "div",
                {
                  display: "flex",
                  fontFamily: "JetBrains Mono",
                  fontWeight: 400,
                  fontSize: 18,
                  color: "#5C636B",
                },
                shareLink,
              ),
              el(
                "div",
                {
                  display: "flex",
                  fontFamily: "JetBrains Mono",
                  fontWeight: 400,
                  fontSize: 18,
                  color: "#5C636B",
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
      ? `rating ${data.user.rating}${data.user.maxRating != null ? ` \u00b7 max ${data.user.maxRating}` : ""}`
      : "unrated";

  return el(
    "div",
    {
      display: "flex",
      flexDirection: "column",
      width: 1200,
      height: 630,
      backgroundColor: "#0B0C0E",
      color: "#E6E8EA",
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
                  fontFamily: "JetBrains Mono",
                  fontWeight: 500,
                  fontSize: 34,
                  color: "#E6E8EA",
                  width: 1072,
                },
                data.user.handle,
              ),
              el(
                "div",
                {
                  display: "flex",
                  fontFamily: "JetBrains Mono",
                  fontWeight: 400,
                  fontSize: 22,
                  color: "#8A9199",
                  marginTop: 10,
                  width: 1072,
                },
                ratingText,
              ),
              el(
                "div",
                {
                  display: "flex",
                  flexWrap: "wrap",
                  marginTop: 72,
                  fontFamily: "Inter",
                  fontWeight: 600,
                  fontSize: 40,
                  lineHeight: 1.28,
                  color: "#E6E8EA",
                  width: 1072,
                  maxHeight: 160,
                  overflow: "hidden",
                },
                clampSentence(data.diagnosis.sentence, 130),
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
              height: 28,
            },
            [
              el(
                "div",
                {
                  display: "flex",
                  fontFamily: "JetBrains Mono",
                  fontWeight: 400,
                  fontSize: 18,
                  color: "#5C636B",
                },
                shareLink,
              ),
              el(
                "div",
                {
                  display: "flex",
                  fontFamily: "JetBrains Mono",
                  fontWeight: 400,
                  fontSize: 18,
                  color: "#5C636B",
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
