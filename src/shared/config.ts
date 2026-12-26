export const APP_NAME = "Parakh";

export const MIN_ATTEMPTS = 5;
export const SOLID_ATTEMPTS = 10;
export const RANK_BY: "rate" | "excess" = "rate";

export const TREND_WINDOWS: readonly [
  readonly [number, number],
  readonly [number, number],
] = [
  [30, 0],
  [90, 30],
];
export const SPEED_MODE: "contest-start" | "first-attempt" = "contest-start";

export const PAGE_SIZE = 10000;
export const MAX_PAGES = 20;
export const REQUEST_GAP_MS = 2100;

export const CACHE_TTLS = {
  info: 6 * 60 * 60,
  status: 30 * 60,
  rating: 30 * 60,
  problemset: 24 * 60 * 60,
  contests: 6 * 60 * 60,
} as const;

export type CacheKind = keyof typeof CACHE_TTLS;
