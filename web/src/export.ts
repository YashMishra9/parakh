import type { WeakCell } from "./types.js";

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildWeakSpotsCsv(weak: readonly WeakCell[]): string {
  const header = [
    "rank",
    "tag",
    "band",
    "attempts",
    "failures",
    "rate_pct",
    "band_avg_pct",
    "excess_pp",
    "eligible",
    "thin",
  ];

  const lines = [header.join(",")];
  for (const row of weak) {
    const ratePct = Math.round(row.rate * 100);
    const bandAvgPct = Number((row.bandRate * 100).toFixed(1));
    const excessPp = Math.round(row.excess * 100);
    lines.push(
      [
        row.rank,
        row.tag,
        row.band,
        row.attempts,
        row.failures,
        ratePct,
        bandAvgPct,
        excessPp,
        row.eligible,
        row.thin,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}

export function downloadWeakSpotsCsv(
  handle: string,
  weak: readonly WeakCell[],
): void {
  const csv = buildWeakSpotsCsv(weak);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${handle}-weak-spots.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
