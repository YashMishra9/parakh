import { useMemo, useState } from "react";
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

  const gridTemplate = `var(--tag-col-width, 180px) repeat(${props.bands.length}, 72px)`;

  return (
    <section className="block" id="heatmap">
      <div className="block-header">
        <h2 className="block-title">Where you lose</h2>
        <div className="heatmap-legend">
          <span className="mono">
            0% <span className="legend-steps" aria-hidden="true">&#x2581;&#x2582;&#x2583;&#x2584;&#x2585;</span> 100%
          </span>
          <span className="legend-hollow">hollow = under 5 attempts</span>
        </div>
      </div>

      <div
        className="heatmap-scroll"
        onScroll={() => setTooltip(null)}
        onMouseLeave={() => setTooltip(null)}
      >
        <div className="heatmap-grid" style={{ gridTemplateColumns: gridTemplate }}>
          <div className="heatmap-corner" />
          {props.bands.map((band) => (
            <div key={band} className="heatmap-col-head mono" title={bandEnDash(band)}>
              {bandShortLabel(band)}
            </div>
          ))}

          {visibleRows.map((tag) => (
            <div key={tag} className="heatmap-row-group">
              <div className="heatmap-tag mono" title={tag}>
                {tag}
              </div>
              {props.bands.map((band) => {
                const entry = lookup.get(`${tag}\0${band}`);
                const attempts = entry?.attempts ?? 0;
                const failures = entry?.failures ?? 0;
                const isSolid = attempts >= MIN_ATTEMPTS;
                const ratePct = attempts > 0 ? Math.round((failures / attempts) * 100) : 0;

                return (
                  <div
                    key={band}
                    className={`heatmap-cell mono ${isSolid ? heatClass(ratePct) : "heat-hollow"}`}
                    data-grid-cell={attempts > 0 ? "true" : undefined}
                    data-tag={tag}
                    data-band={band}
                    data-attempts={attempts}
                    data-failures={failures}
                    data-rate={isSolid ? ratePct : undefined}
                    onMouseEnter={(e) => {
                      if (attempts === 0) {
                        setTooltip(null);
                        return;
                      }
                      const rect = e.currentTarget.getBoundingClientRect();
                      setTooltip({
                        tag,
                        band,
                        attempts,
                        failures,
                        ratePct,
                        x: Math.min(rect.left + rect.width / 2, window.innerWidth - 116),
                        y: rect.top - 8,
                      });
                    }}
                  >
                    {isSolid ? ratePct : "\u00b7"}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {hiddenCount > 0 && (
        <div className="heatmap-toggle-wrap">
          <button
            type="button"
            className="btn-link mono heatmap-toggle"
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? `show fewer` : `show all ${rows.length}`}
          </button>
        </div>
      )}

      {tooltip && (
        <div
          className="heatmap-tooltip"
          style={{
            left: `${Math.max(116, tooltip.x)}px`,
            top: `${Math.max(8, tooltip.y)}px`,
          }}
          role="tooltip"
        >
          <div className="tooltip-tag mono">{tooltip.tag}</div>
          <div className="tooltip-row mono">
            <span>{bandEnDash(tooltip.band)}</span>
            <span>{tooltip.ratePct}%</span>
          </div>
          <div className="tooltip-sub mono">
            {tooltip.failures} of {tooltip.attempts} failed
          </div>
        </div>
      )}
    </section>
  );
}
