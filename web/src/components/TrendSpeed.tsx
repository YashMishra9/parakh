import type { SpeedRow, TrendRow } from "../types.js";

function bandEnDash(key: string): string {
  return key.replace("-", "\u2013");
}

function formatTrendWindow(win: { attempts: number; rate: number | null }): string {
  if (win.rate == null) {
    return "\u2014";
  }
  return `${Math.round(win.rate * 100)}% (${win.attempts})`;
}

export function TrendSection(props: { rows: TrendRow[]; thin?: boolean }) {
  if (props.rows.length === 0) {
    return null;
  }

  return (
    <section className="block" id="trend">
      <div className="block-header">
        <div>
          <h2 className="block-title">Trend</h2>
          <p className="block-note next-sub">
            last 30 days ending at your most recent submission against the 60 before it
          </p>
        </div>
      </div>

      {props.thin ? (
        <p className="block-note">Not enough submissions yet to compare windows.</p>
      ) : (
        <div className="trend-list">
          {props.rows.map((row) => (
            <div key={row.tag} className="trend-row">
              <span className="trend-tag mono">{row.tag}</span>
              <span className="trend-win mono">{formatTrendWindow(row.last30)}</span>
              <span className="trend-arrow" aria-hidden="true">
                &#x2192;
              </span>
              <span className="trend-win mono">{formatTrendWindow(row.prev60)}</span>
              <span
                className={`trend-chip mono${row.chip ? ` chip-${row.chip}` : ""}`}
              >
                {row.chip ?? "\u2014"}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function SpeedSection(props: {
  rows: SpeedRow[];
  bands: string[];
  noContests: boolean;
  thin?: boolean;
}) {
  const hasBaseline = props.rows.some((row) => row.fieldMinutes != null);

  return (
    <section className="block" id="speed">
      <div className="block-header">
        <div>
          <h2 className="block-title">Speed</h2>
          <p className="block-note next-sub">minutes from contest start to accepted</p>
        </div>
      </div>

      {props.noContests ? (
        <div className="speed-list">
          {props.bands.map((band) => (
            <div key={band} className="speed-row">
              <span className="speed-band mono">{bandEnDash(band)}</span>
              <span className="speed-val mono">&mdash;</span>
            </div>
          ))}
        </div>
      ) : props.rows.length === 0 ? (
        <p className="block-note">
          {props.thin
            ? "No in-contest solves yet."
            : "No in-contest solves recorded in these bands."}
        </p>
      ) : (
        <>
          <div className="speed-list">
            {props.rows.map((row) => (
              <div key={row.band} className="speed-row">
                <span className="speed-band mono">{bandEnDash(row.band)}</span>
                <span className="speed-val mono">
                  {row.medianMinutes.toFixed(1)} min ({row.solves} solves)
                </span>
                {row.fieldMinutes != null && row.multiple != null && (
                  <>
                    <span className="speed-field mono">
                      field {row.fieldMinutes.toFixed(1)} min
                    </span>
                    <span className="speed-mult mono">{row.multiple.toFixed(1)}x</span>
                    <span className="speed-flag">
                      {row.slow === true && <span className="slow-chip mono">slow</span>}
                    </span>
                  </>
                )}
              </div>
            ))}
          </div>
          {!hasBaseline && (
            <p className="list-footnote">
              No field baseline loaded. Run <span className="mono">npm run baseline</span> to compare against other people.
            </p>
          )}
        </>
      )}
    </section>
  );
}
