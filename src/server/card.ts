import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import satori from "satori";
import { APP_NAME } from "../shared/config.js";
import type { FullAnalysis } from "./jobs.js";

const CARD_CACHE_TTL_MS = 30 * 60 * 1000;

const TOKENS = {
  bg: "#0A0A0C",
  ink: "#F4F1EA",
  muted: "#9A9AA3",
  dim: "#80808A",
  accent: "#7FD9C6",
  accentDim: "#2E7D6F",
  rule: "rgba(244, 241, 234, 0.13)",
  track: "rgba(244, 241, 234, 0.10)",
  glow:
    "radial-gradient(900px 480px at 78% 12%, rgba(127, 217, 198, 0.055), transparent 70%)",
};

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

function formatCardDate(iso: string): string {
  const date = new Date(iso);
  const months = [
    "JAN", "FEB", "MAR", "APR", "MAY", "JUN",
    "JUL", "AUG", "SEP", "OCT", "NOV", "DEC",
  ];
  return `${date.getUTCDate()} ${months[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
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
  accentWord: string | undefined,
  fontSize: number,
  width: number,
  maxHeight: number,
) {
  const text = clampSentence(sentence, 180);
  const tagIdx = accentWord
    ? text.toLowerCase().indexOf(accentWord.toLowerCase())
    : -1;
  const wordGap = Math.round(fontSize * 0.25);

  const tokens: Array<{ text: string; accent: boolean; trailingPunct?: string }> = [];

  const pushSegment = (segment: string, accent: boolean) => {
    const parts = segment.split(/\s+/).filter(Boolean);
    for (const part of parts) {
      tokens.push({ text: part, accent });
    }
  };

  if (accentWord && tagIdx !== -1) {
    const matched = text.slice(tagIdx, tagIdx + accentWord.length);
    const before = text.slice(0, tagIdx);
    const afterRaw = text.slice(tagIdx + accentWord.length);
    const punctMatch = afterRaw.match(/^([,.:;!?]+)/);
    const trailingPunct = punctMatch ? punctMatch[1] : undefined;
    const after = punctMatch ? afterRaw.slice(punctMatch[1].length) : afterRaw;

    pushSegment(before, false);
    const tagParts = matched.split(/\s+/).filter(Boolean);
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

function pctX(value: number, min: number, max: number, width: number): number {
  if (max <= min) return Math.round(width / 2);
  const ratio = Math.max(0, Math.min(1, (value - min) / (max - min)));
  return Math.round(ratio * width);
}

function buildPortraitNode(data: FullAnalysis, shareLink: string) {
  const ratingText =
    data.user.rating != null
      ? `RATING ${data.user.rating}${data.user.maxRating != null ? ` \u00b7 MAX ${data.user.maxRating}` : ""}`
      : "UNRATED";

  const solid = data.profile.tags.filter((t) => !t.lowConfidence);
  const topTags = solid.slice(0, 6);
  const weakest = solid[0] ?? null;
  const rx = data.prescription[0] ?? null;

  let minScale = data.profile.priorMean - 300;
  let maxScale = data.profile.priorMean + 250;
  for (const t of topTags) {
    if (t.low < minScale) minScale = t.low;
    if (t.high > maxScale) maxScale = t.high;
  }
  minScale -= 50;
  maxScale += 50;

  const trackW = 340;
  const profileRows = topTags.map((t, idx) => {
    const startX = pctX(t.low, minScale, maxScale, trackW);
    const endX = pctX(t.high, minScale, maxScale, trackW);
    const midX = pctX(t.ability, minScale, maxScale, trackW);
    const refX = pctX(data.profile.priorMean, minScale, maxScale, trackW);
    const isLast = idx === topTags.length - 1;

    return el(
      "div",
      {
        display: "flex",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        width: 936,
        paddingTop: 18,
        paddingBottom: 18,
        borderBottom: isLast ? "none" : `1px solid ${TOKENS.rule}`,
      },
      [
        el(
          "div",
          {
            display: "flex",
            width: 260,
            fontFamily: "Playfair Display",
            fontWeight: 400,
            fontSize: 25,
            color: TOKENS.ink,
          },
          t.tag,
        ),
        el(
          "div",
          {
            display: "flex",
            flexDirection: "row",
            alignItems: "baseline",
            width: 190,
            gap: 10,
          },
          [
            el(
              "div",
              {
                display: "flex",
                fontFamily: "Playfair Display",
                fontWeight: 400,
                fontSize: 30,
                color: TOKENS.ink,
              },
              String(t.ability),
            ),
            el(
              "div",
              {
                display: "flex",
                fontFamily: "Inter",
                fontWeight: 400,
                fontSize: 15,
                color: TOKENS.dim,
              },
              `\u00b1${t.interval}`,
            ),
          ],
        ),
        el(
          "div",
          {
            display: "flex",
            position: "relative",
            width: trackW,
            height: 20,
            alignItems: "center",
          },
          [
            el(
              "div",
              {
                display: "flex",
                width: trackW,
                height: 1,
                backgroundColor: TOKENS.track,
              },
              null,
            ),
            el(
              "div",
              {
                display: "flex",
                position: "absolute",
                left: refX,
                top: 2,
                width: 1,
                height: 16,
                backgroundColor: "rgba(127, 217, 198, 0.45)",
              },
              null,
            ),
            el(
              "div",
              {
                display: "flex",
                position: "absolute",
                left: startX,
                top: 9,
                width: Math.max(4, endX - startX),
                height: 2,
                backgroundColor: TOKENS.accentDim,
              },
              null,
            ),
            el(
              "div",
              {
                display: "flex",
                position: "absolute",
                left: midX - 1,
                top: 5,
                width: 2,
                height: 10,
                backgroundColor: TOKENS.ink,
              },
              null,
            ),
          ],
        ),
        el(
          "div",
          {
            display: "flex",
            width: 110,
            justifyContent: "flex-end",
            fontFamily: "Inter",
            fontWeight: 400,
            fontSize: 14,
            color: TOKENS.dim,
          },
          `${t.attempts} tries`,
        ),
      ],
    );
  });

  const gapText = weakest
    ? `${weakest.gap > 0 ? "+" : ""}${weakest.gap}`
    : "\u2014";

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
              // Profile sentence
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
                "ABILITY PROFILE",
              ),
              buildHeadlineNode(
                data.profile.sentence,
                weakest?.tag,
                46,
                936,
                210,
              ),
              // Ranked ability rows
              el(
                "div",
                {
                  display: "flex",
                  flexDirection: "column",
                  width: 936,
                  marginTop: 44,
                  borderTop: `1px solid ${TOKENS.rule}`,
                },
                profileRows,
              ),
              // Rating line callout
              el(
                "div",
                {
                  display: "flex",
                  flexDirection: "row",
                  alignItems: "center",
                  width: 936,
                  gap: 16,
                  marginTop: 8,
                },
                [
                  el(
                    "div",
                    {
                      display: "flex",
                      flex: 1,
                      height: 1,
                      backgroundColor: TOKENS.accent,
                    },
                    null,
                  ),
                  el(
                    "div",
                    {
                      display: "flex",
                      fontFamily: "Inter",
                      fontWeight: 500,
                      fontSize: 12,
                      letterSpacing: "0.22em",
                      color: TOKENS.accent,
                    },
                    `CONTEST RATING ${data.profile.priorMean}`,
                  ),
                ],
              ),
              // Biggest gap
              ...(weakest
                ? [
                    el(
                      "div",
                      {
                        display: "flex",
                        flexDirection: "row",
                        justifyContent: "space-between",
                        alignItems: "center",
                        width: 936,
                        marginTop: 48,
                        paddingTop: 28,
                        borderTop: `1px solid ${TOKENS.rule}`,
                      },
                      [
                        el(
                          "div",
                          {
                            display: "flex",
                            flexDirection: "column",
                            gap: 8,
                            width: 680,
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
                              "BIGGEST GAP",
                            ),
                            el(
                              "div",
                              {
                                display: "flex",
                                fontFamily: "Playfair Display",
                                fontWeight: 400,
                                fontSize: 32,
                                color: TOKENS.ink,
                              },
                              weakest.tag,
                            ),
                            el(
                              "div",
                              {
                                display: "flex",
                                fontFamily: "Inter",
                                fontWeight: 400,
                                fontSize: 15,
                                color: TOKENS.muted,
                              },
                              weakest.verdictMix.label,
                            ),
                          ],
                        ),
                        el(
                          "div",
                          {
                            display: "flex",
                            flexDirection: "row",
                            alignItems: "baseline",
                            gap: 10,
                          },
                          [
                            el(
                              "div",
                              {
                                display: "flex",
                                fontFamily: "Playfair Display",
                                fontWeight: 400,
                                fontSize: 42,
                                color: TOKENS.ink,
                              },
                              gapText,
                            ),
                            el(
                              "div",
                              {
                                display: "flex",
                                fontFamily: "Inter",
                                fontWeight: 400,
                                fontSize: 16,
                                color: TOKENS.dim,
                              },
                              `\u00b1${weakest.interval}`,
                            ),
                          ],
                        ),
                      ],
                    ),
                  ]
                : []),
              // One-line prescription
              ...(rx
                ? [
                    el(
                      "div",
                      {
                        display: "flex",
                        flexDirection: "column",
                        width: 936,
                        marginTop: 40,
                        paddingTop: 28,
                        borderTop: `1px solid ${TOKENS.rule}`,
                        gap: 10,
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
                          "NEXT PRESCRIBED PROBLEM",
                        ),
                        el(
                          "div",
                          {
                            display: "flex",
                            flexDirection: "row",
                            justifyContent: "space-between",
                            alignItems: "baseline",
                            width: 936,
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
                              `${rx.index}. ${rx.name}`,
                            ),
                            el(
                              "div",
                              {
                                display: "flex",
                                fontFamily: "Playfair Display",
                                fontWeight: 400,
                                fontSize: 28,
                                color: TOKENS.accent,
                              },
                              String(rx.rating),
                            ),
                          ],
                        ),
                        el(
                          "div",
                          {
                            display: "flex",
                            fontFamily: "Inter",
                            fontWeight: 400,
                            fontSize: 16,
                            color: TOKENS.muted,
                          },
                          rx.reason,
                        ),
                      ],
                    ),
                  ]
                : []),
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

function shortTagLabel(tag: string): string {
  if (tag === "constructive algorithms") return "constructive";
  if (tag === "binary search") return "binary search";
  if (tag === "chinese remainder theorem") return "CRT";
  if (tag === "string suffix structures") return "suffix struct.";
  if (tag === "expression parsing") return "parsing";
  if (tag === "divide and conquer") return "divide & conq.";
  return tag;
}

function buildOgNode(data: FullAnalysis, shareLink: string) {
  const ratingText =
    data.user.rating != null
      ? `RATING ${data.user.rating}${data.user.maxRating != null ? ` \u00b7 MAX ${data.user.maxRating}` : ""}`
      : "UNRATED";
  const solid = data.profile.tags.filter((t) => !t.lowConfidence);
  const topTags = solid.slice(0, 5);
  const weakest = solid[0] ?? null;
  const rx = data.prescription[0] ?? null;

  let minScale = data.profile.priorMean - 300;
  let maxScale = data.profile.priorMean + 250;
  for (const t of topTags) {
    if (t.low < minScale) minScale = t.low;
    if (t.high > maxScale) maxScale = t.high;
  }
  minScale -= 50;
  maxScale += 50;

  const trackW = 160;
  const ogRows = topTags.map((t, idx) => {
    const startX = pctX(t.low, minScale, maxScale, trackW);
    const endX = pctX(t.high, minScale, maxScale, trackW);
    const midX = pctX(t.ability, minScale, maxScale, trackW);
    const refX = pctX(data.profile.priorMean, minScale, maxScale, trackW);
    const isLast = idx === topTags.length - 1;
    const mapped = shortTagLabel(t.tag);
    const label = mapped.length > 20 ? `${mapped.slice(0, 19)}\u2026` : mapped;

    return el(
      "div",
      {
        display: "flex",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        width: 580,
        paddingTop: 11,
        paddingBottom: 11,
        borderBottom: isLast ? "none" : `1px solid ${TOKENS.rule}`,
      },
      [
        el(
          "div",
          {
            display: "flex",
            width: 220,
            fontFamily: "Playfair Display",
            fontWeight: 400,
            fontSize: 21,
            color: TOKENS.ink,
          },
          label,
        ),
        el(
          "div",
          {
            display: "flex",
            flexDirection: "row",
            alignItems: "baseline",
            width: 140,
            gap: 8,
          },
          [
            el(
              "div",
              {
                display: "flex",
                fontFamily: "Playfair Display",
                fontWeight: 400,
                fontSize: 24,
                color: TOKENS.ink,
              },
              String(t.ability),
            ),
            el(
              "div",
              {
                display: "flex",
                fontFamily: "Inter",
                fontWeight: 400,
                fontSize: 13,
                color: TOKENS.dim,
              },
              `\u00b1${t.interval}`,
            ),
          ],
        ),
        el(
          "div",
          {
            display: "flex",
            position: "relative",
            width: trackW,
            height: 16,
            alignItems: "center",
          },
          [
            el(
              "div",
              {
                display: "flex",
                width: trackW,
                height: 1,
                backgroundColor: TOKENS.track,
              },
              null,
            ),
            el(
              "div",
              {
                display: "flex",
                position: "absolute",
                left: refX,
                top: 1,
                width: 1,
                height: 14,
                backgroundColor: "rgba(127, 217, 198, 0.45)",
              },
              null,
            ),
            el(
              "div",
              {
                display: "flex",
                position: "absolute",
                left: startX,
                top: 7,
                width: Math.max(4, endX - startX),
                height: 2,
                backgroundColor: TOKENS.accentDim,
              },
              null,
            ),
            el(
              "div",
              {
                display: "flex",
                position: "absolute",
                left: midX - 1,
                top: 3,
                width: 2,
                height: 10,
                backgroundColor: TOKENS.ink,
              },
              null,
            ),
          ],
        ),
      ],
    );
  });

  const gapText = weakest
    ? `${weakest.gap > 0 ? "+" : ""}${weakest.gap}`
    : "\u2014";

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
          // Header
          el(
            "div",
            {
              display: "flex",
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "baseline",
              width: 1072,
              paddingBottom: 18,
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
                      fontSize: 30,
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
          // Main 2-column body
          el(
            "div",
            {
              display: "flex",
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "stretch",
              width: 1072,
              height: 332,
              marginTop: 28,
            },
            [
              // Left: 5 weakest tags + accent rating rule
              el(
                "div",
                {
                  display: "flex",
                  flexDirection: "column",
                  width: 580,
                },
                [
                  el(
                    "div",
                    {
                      display: "flex",
                      fontFamily: "Inter",
                      fontWeight: 500,
                      fontSize: 12,
                      letterSpacing: "0.22em",
                      color: TOKENS.dim,
                      marginBottom: 10,
                    },
                    "ABILITY PROFILE",
                  ),
                  ...ogRows,
                  el(
                    "div",
                    {
                      display: "flex",
                      flexDirection: "row",
                      alignItems: "center",
                      width: 580,
                      gap: 14,
                      marginTop: 10,
                    },
                    [
                      el(
                        "div",
                        {
                          display: "flex",
                          flex: 1,
                          height: 1,
                          backgroundColor: TOKENS.accent,
                        },
                        null,
                      ),
                      el(
                        "div",
                        {
                          display: "flex",
                          fontFamily: "Inter",
                          fontWeight: 500,
                          fontSize: 11,
                          letterSpacing: "0.22em",
                          color: TOKENS.accent,
                        },
                        `RATING ${data.profile.priorMean}`,
                      ),
                    ],
                  ),
                ],
              ),
              // Right: biggest gap + next prescribed problem
              el(
                "div",
                {
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  width: 444,
                  paddingLeft: 40,
                  borderLeft: `1px solid ${TOKENS.rule}`,
                },
                [
                  el(
                    "div",
                    {
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                    },
                    [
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
                        "BIGGEST GAP",
                      ),
                      el(
                        "div",
                        {
                          display: "flex",
                          fontFamily: "Playfair Display",
                          fontWeight: 400,
                          fontStyle: "italic",
                          fontSize: 34,
                          color: TOKENS.accent,
                        },
                        weakest?.tag ?? "none",
                      ),
                      el(
                        "div",
                        {
                          display: "flex",
                          flexDirection: "row",
                          alignItems: "baseline",
                          gap: 10,
                        },
                        [
                          el(
                            "div",
                            {
                              display: "flex",
                              fontFamily: "Playfair Display",
                              fontWeight: 400,
                              fontSize: 44,
                              color: TOKENS.ink,
                            },
                            gapText,
                          ),
                          weakest
                            ? el(
                                "div",
                                {
                                  display: "flex",
                                  fontFamily: "Inter",
                                  fontWeight: 400,
                                  fontSize: 15,
                                  color: TOKENS.dim,
                                },
                                `\u00b1${weakest.interval}`,
                              )
                            : null,
                        ],
                      ),
                      weakest
                        ? el(
                            "div",
                            {
                              display: "flex",
                              fontFamily: "Inter",
                              fontWeight: 400,
                              fontSize: 13,
                              color: TOKENS.muted,
                              marginTop: 2,
                            },
                            clampSentence(weakest.verdictMix.label, 52),
                          )
                        : null,
                    ],
                  ),
                  rx
                    ? el(
                        "div",
                        {
                          display: "flex",
                          flexDirection: "column",
                          paddingTop: 18,
                          borderTop: `1px solid ${TOKENS.rule}`,
                          gap: 6,
                        },
                        [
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
                            "PRESCRIPTION",
                          ),
                          el(
                            "div",
                            {
                              display: "flex",
                              flexDirection: "row",
                              justifyContent: "space-between",
                              alignItems: "baseline",
                              gap: 12,
                              width: 404,
                            },
                            [
                              el(
                                "div",
                                {
                                  display: "flex",
                                  fontFamily: "Playfair Display",
                                  fontWeight: 400,
                                  fontSize: 22,
                                  color: TOKENS.ink,
                                },
                                clampSentence(`${rx.index}. ${rx.name}`, 32),
                              ),
                              el(
                                "div",
                                {
                                  display: "flex",
                                  fontFamily: "Playfair Display",
                                  fontWeight: 400,
                                  fontSize: 24,
                                  color: TOKENS.accent,
                                },
                                String(rx.rating),
                              ),
                            ],
                          ),
                          el(
                            "div",
                            {
                              display: "flex",
                              fontFamily: "Inter",
                              fontWeight: 400,
                              fontSize: 13,
                              color: TOKENS.muted,
                            },
                            clampSentence(rx.reason, 78),
                          ),
                        ],
                      )
                    : el("div", { display: "flex" }, null),
                ],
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
              width: 1072,
              paddingTop: 16,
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
