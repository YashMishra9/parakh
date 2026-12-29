import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { MIN_ATTEMPTS } from "../../../src/shared/config.js";
import type { AnalysisCell, GridCell } from "../types.js";

const INITIAL_ROWS = 14;

function heatClass(ratePct: number): string {
  if (ratePct >= 80) return "heat-4";
  if (ratePct >= 60) return "heat-3";
  if (ratePct >= 40) return "heat-2";
  if (ratePct >= 20) return "heat-1";
  return "heat-0";
}

const SHORT_TAG_LABELS: Record<string, string> = {
  "constructive algorithms": "constructive",
  "chinese remainder theorem": "CRT",
  "string suffix structures": "suffix struct.",
  "divide and conquer": "divide & conq.",
  "expression parsing": "parsing",
  "data structures": "data struct.",
  "dfs and similar": "dfs & similar",
  "binary search": "binary search",
};

function displayHeatmapTag(tag: string): string {
  return SHORT_TAG_LABELS[tag] ?? tag;
}

function bandShortLabel(key: string): string {
  const parts = key.split("-");
  return parts[0] ?? key;
}

function bandEnDash(key: string): string {
  return key.replace("-", "\u2013");
}

interface TooltipData {
  tag: string;
  band: string;
  attempts: number;
  failures: number;
  ratePct: number;
  x: number;
  y: number;
}

export function Heatmap(props: {
  bands: string[];
  cells: AnalysisCell[];
  grid?: GridCell[];
}) {
  const [expanded, setExpanded] = useState(false);
  const [tooltip, setTooltip] = useState<TooltipData | null>(null);
  const [activeCoord, setActiveCoord] = useState<{ row: number; col: number }>({
    row: 0,
    col: 0,
  });
  const cellRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const { rows, lookup } = useMemo(() => {
    const source: Array<{ tag: string; band: string; attempts: number; failures: number }> =
      props.grid && props.grid.length > 0
        ? props.grid
        : props.cells.map((c) => ({
            tag: c.tag,
            band: c.band,
            attempts: c.attempts,
            failures: c.failures,
          }));

    const totals = new Map<string, number>();
    const cellMap = new Map<
      string,
      { tag: string; band: string; attempts: number; failures: number }
    >();

    for (const item of source) {
      totals.set(item.tag, (totals.get(item.tag) ?? 0) + item.attempts);
      cellMap.set(`${item.tag}\0${item.band}`, item);
    }

    const sortedTags = [...totals.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].toLowerCase().localeCompare(b[0].toLowerCase()))
      .map(([tag]) => tag);

    return { rows: sortedTags, lookup: cellMap };
  }, [props.cells, props.grid]);

  if (rows.length === 0 || props.bands.length === 0) {
    return null;
  }

  const visibleRows = expanded ? rows : rows.slice(0, INITIAL_ROWS);
  const hiddenCount = rows.length - INITIAL_ROWS;
  const gridTemplate = `auto repeat(${props.bands.length}, 32px)`;

  const showTooltipFor = (
    el: HTMLElement,
    tag: string,
    band: string,
    attempts: number,
    failures: number,
    ratePct: number,
  ) => {
    if (attempts === 0) {
      setTooltip(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    setTooltip({
      tag,
      band,
      attempts,
      failures,
      ratePct,
      x: Math.min(rect.left + rect.width / 2, window.innerWidth - 110),
      y: rect.top - 8,
    });
  };

  const handleCellKeyDown = (
    e: KeyboardEvent<HTMLDivElement>,
    rowIdx: number,
    colIdx: number,
  ) => {
    let nextRow = rowIdx;
    let nextCol = colIdx;
    if (e.key === "ArrowRight") nextCol = Math.min(props.bands.length - 1, colIdx + 1);
    else if (e.key === "ArrowLeft") nextCol = Math.max(0, colIdx - 1);
    else if (e.key === "ArrowDown") nextRow = Math.min(visibleRows.length - 1, rowIdx + 1);
    else if (e.key === "ArrowUp") nextRow = Math.max(0, rowIdx - 1);
    else if (e.key === "Home") nextCol = 0;
    else if (e.key === "End") nextCol = props.bands.length - 1;
    else return;

    e.preventDefault();
    setActiveCoord({ row: nextRow, col: nextCol });
    const nextEl = cellRefs.current.get(`${nextRow}:${nextCol}`);
    nextEl?.focus();
  };

  return (
    <section className="block" id="heatmap">
      <div className="block-header">
        <h2 className="block-title">Raw results</h2>
        <span className="heatmap-legend">
          integer = failure % &middot; dot = under 5 attempts
        </span>
      </div>

      <div
        className="heatmap-scroll"
        onScroll={() => setTooltip(null)}
        onMouseLeave={() => setTooltip(null)}
      >
        <div
          className="heatmap-grid"
          role="grid"
          aria-label="Raw submission results by tag and rating band"
          style={{ gridTemplateColumns: gridTemplate }}
        >
          {visibleRows.map((tag, rowIdx) => (
            <div key={tag} className="heatmap-row-group" role="row">
              <div className="heatmap-tag" role="rowheader" title={tag}>
                {displayHeatmapTag(tag)}
              </div>
              {props.bands.map((band, colIdx) => {
                const entry = lookup.get(`${tag}\0${band}`);
                const attempts = entry?.attempts ?? 0;
                const failures = entry?.failures ?? 0;
                const isSolid = attempts >= MIN_ATTEMPTS;
                const isHollow = attempts > 0 && !isSolid;
                const ratePct = attempts > 0 ? Math.round((failures / attempts) * 100) : 0;
                const ariaLabel = isSolid
                  ? `${tag}, ${bandEnDash(band)}: ${ratePct}% failed, ${failures} of ${attempts} attempts`
                  : isHollow
                    ? `${tag}, ${bandEnDash(band)}: under 5 attempts, ${failures} of ${attempts} failed`
                    : `${tag}, ${bandEnDash(band)}: no attempts`;
                const isActive =
                  activeCoord.row === rowIdx && activeCoord.col === colIdx;

                return (
                  <div
                    key={band}
                    ref={(node) => {
                      const refKey = `${rowIdx}:${colIdx}`;
                      if (node) cellRefs.current.set(refKey, node);
                      else cellRefs.current.delete(refKey);
                    }}
                    role="gridcell"
                    tabIndex={isActive ? 0 : -1}
                    aria-label={ariaLabel}
                    className={`heatmap-cell ${
                      isSolid ? heatClass(ratePct) : isHollow ? "heat-hollow" : "heat-empty"
                    }`}
                    data-grid-cell={attempts > 0 ? "true" : undefined}
                    data-tag={tag}
                    data-band={band}
                    data-attempts={attempts}
                    data-failures={failures}
                    data-rate={isSolid ? ratePct : undefined}
                    onKeyDown={(e) => handleCellKeyDown(e, rowIdx, colIdx)}
                    onFocus={(e) => {
                      setActiveCoord({ row: rowIdx, col: colIdx });
                      showTooltipFor(e.currentTarget, tag, band, attempts, failures, ratePct);
                    }}
                    onBlur={() => setTooltip(null)}
                    onMouseEnter={(e) =>
                      showTooltipFor(e.currentTarget, tag, band, attempts, failures, ratePct)
                    }
                  >
                    {isSolid ? String(ratePct) : isHollow ? "\u00b7" : ""}
                  </div>
                );
              })}
            </div>
          ))}

          <div className="heatmap-row-group" role="row">
            <div className="heatmap-corner" role="presentation" />
            {props.bands.map((band) => (
              <div
                key={band}
                className="heatmap-col-head"
                role="columnheader"
                title={bandEnDash(band)}
              >
                {bandShortLabel(band)}
              </div>
            ))}
          </div>
        </div>
      </div>

      {hiddenCount > 0 && (
        <div className="heatmap-toggle-wrap">
          <button
            type="button"
            className="btn-link heatmap-toggle"
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? "show fewer" : `show all ${rows.length}`}
          </button>
        </div>
      )}

      {tooltip && (
        <div
          className="heatmap-tooltip"
          style={{
            left: `${Math.max(100, tooltip.x)}px`,
            top: `${Math.max(8, tooltip.y)}px`,
          }}
          role="tooltip"
        >
          <div className="tooltip-tag">{tooltip.tag}</div>
          <div className="tooltip-row">
            <span>{bandEnDash(tooltip.band)}</span>
            <span>{tooltip.ratePct}%</span>
          </div>
          <div className="tooltip-sub">
            {tooltip.failures} of {tooltip.attempts} failed
          </div>
        </div>
      )}
    </section>
  );
}
