export interface Band {
  key: string;
  label: string;
  lower: number;
  upper: number;
}

const BAND_WIDTH = 200;
const BAND_FLOOR = 800;
const MIN_CEILING = 1200;
const MAX_CEILING = 4000;
const DEFAULT_REF_RATING = 1200;

export function bandCeiling(refRating?: number | null): number {
  const ref = refRating ?? DEFAULT_REF_RATING;
  const raw = Math.ceil((ref + 400) / BAND_WIDTH) * BAND_WIDTH;
  return Math.min(MAX_CEILING, Math.max(MIN_CEILING, raw));
}

export function bands(refRating?: number | null): Band[] {
  const ceiling = bandCeiling(refRating);
  const result: Band[] = [];
  for (let lower = BAND_FLOOR; lower < ceiling; lower += BAND_WIDTH) {
    const upper = lower + BAND_WIDTH;
    result.push({
      key: `${lower}-${upper}`,
      label: `${lower}\u2013${upper}`,
      lower,
      upper,
    });
  }
  return result;
}

export function assignBand(
  rating: number | null | undefined,
  bandList: readonly Band[],
): Band | null {
  if (rating == null || bandList.length === 0) {
    return null;
  }
  const first = bandList[0];
  const last = bandList[bandList.length - 1];
  if (rating > last.upper) {
    return null;
  }
  if (rating < first.lower) {
    return first;
  }
  if (rating === last.upper) {
    return last;
  }
  const index = Math.floor((rating - first.lower) / BAND_WIDTH);
  return bandList[index] ?? null;
}
