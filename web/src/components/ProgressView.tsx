import type { ProgressReport } from "../types.js";

export function ProgressView(props: { progress: ProgressReport }) {
  const { progress } = props;

  return (
    <section className="block" id="progress">
      <div className="block-header">
        <div>
          <h2 className="block-title">Progress</h2>
          <p className="block-note next-sub">
            re-fit against submissions up to {progress.windowDays} days ago
          </p>
        </div>
      </div>

      {progress.moved.length > 0 ? (
        <>
          <div className="progress-list">
            {progress.moved.map((row) => {
              const sign = row.delta > 0 ? "+" : "";
              return (
                <div key={row.tag} className="progress-row">
                  <span className="progress-tag">{row.tag}</span>
                  <span className="progress-range">
                    {row.previous} &rarr; {row.current}
                  </span>
                  <span
                    className={`progress-delta${row.delta > 0 ? " is-up" : ""}`}
                  >
                    {sign}
                    {row.delta}
                  </span>
                  <span className="progress-window">
                    (last {progress.windowDays} days)
                  </span>
                </div>
              );
            })}
          </div>
          {progress.unchangedCount > 0 && (
            <p className="list-footnote">
              {progress.unchangedCount} other{" "}
              {progress.unchangedCount === 1 ? "tag" : "tags"} showed no
              measurable change within interval width.
            </p>
          )}
        </>
      ) : (
        <div className="progress-empty">
          <p className="progress-empty-head">{progress.summary}</p>
          <p className="block-note">
            {progress.hasPreviousFit
              ? `${progress.unchangedCount} measured ${progress.unchangedCount === 1 ? "tag" : "tags"} stayed within interval width over the last ${progress.windowDays} days.`
              : "Initial fit saved. From your next visit onward, this compares your ability vector against 30 days prior."}
          </p>
        </div>
      )}

      <p className="progress-upsolve">
        {progress.upsolveRate.total > 0 && progress.upsolveRate.pct != null
          ? `Upsolve rate: ${progress.upsolveRate.solved} of ${progress.upsolveRate.total} contest failures solved (${progress.upsolveRate.pct}%).`
          : "Upsolve rate: no in-contest failures recorded yet."}
      </p>
    </section>
  );
}
