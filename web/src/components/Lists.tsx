import { useEffect, useState } from "react";
import { downloadWeakSpotsCsv } from "../export.js";
import type { NextMeta, NextProblem, UpsolveItem, WeakCell } from "../types.js";
import {
  loadUpsolveDone,
  saveUpsolveDone,
  toggleUpsolveDone,
} from "../upsolveProgress.js";

const UPSOLVE_INITIAL = 25;

const VERDICT_ABBR: Record<string, string> = {
  WRONG_ANSWER: "WA",
  TIME_LIMIT_EXCEEDED: "TLE",
  MEMORY_LIMIT_EXCEEDED: "MLE",
  RUNTIME_ERROR: "RE",
  COMPILATION_ERROR: "CE",
  IDLENESS_LIMIT_EXCEEDED: "ILE",
  CHALLENGED: "CHAL",
  CRASHED: "CRSH",
  PRESENTATION_ERROR: "PE",
  FAILED: "FAIL",
  PARTIAL: "PART",
  REJECTED: "REJ",
  SECURITY_VIOLATED: "SEC",
  INPUT_PREPARATION_CRASHED: "IPC",
};

function bandEnDash(key: string): string {
  return key.replace("-", "\u2013");
}

function formatExcessPp(excess: number): string {
  const pp = Math.round(excess * 100);
  return pp >= 0 ? `+${pp}pp` : `${pp}pp`;
}

export function WeakSpots(props: {
  handle: string;
  weak: WeakCell[];
  canExportPng?: boolean;
}) {
  if (props.weak.length === 0) {
    return null;
  }

  return (
    <section className="block" id="weak-spots">
      <div className="block-header">
        <div>
          <h2 className="block-title">Weak spots</h2>
          <p className="block-note next-sub">
            ranked by failure rate. Bands at or below your rating decide the diagnosis; the rest is context.
          </p>
        </div>
        <div className="export-actions">
          {props.canExportPng !== false && (
            <a
              href={`/api/card/${encodeURIComponent(props.handle)}.png`}
              download={`${props.handle}-parakh.png`}
              className="btn btn-compact export-link"
            >
              Export PNG
            </a>
          )}
          <button
            type="button"
            className="btn btn-compact"
            onClick={() => downloadWeakSpotsCsv(props.handle, props.weak)}
          >
            Export CSV
          </button>
        </div>
      </div>

      <div className="weak-list">
        {props.weak.map((row) => {
          const pct = Math.round(row.rate * 100);
          return (
            <div key={`${row.tag}-${row.band}`} className="weak-row">
              <span className="weak-rank mono">{row.rank}</span>
              <span className="weak-tag mono" title={row.tag}>
                {row.tag}
              </span>
              <span className={`weak-band mono${row.eligible ? "" : " is-dim"}`}>
                {bandEnDash(row.band)}
              </span>
              <span className="weak-count mono">{row.attempts}</span>
              <span className="weak-count mono">{row.failures}</span>
              <span className="weak-rate mono">
                <span className="weak-rate-num">{pct}%</span>
                <span className="weak-thin-slot">
                  {row.thin && <span className="thin-badge">thin</span>}
                </span>
              </span>
              <span className="weak-bar-track" aria-hidden="true">
                <span
                  className="weak-bar-fill"
                  style={{ width: `${Math.max(0, Math.min(100, row.rate * 100))}%` }}
                />
              </span>
              <span className="weak-excess mono">{formatExcessPp(row.excess)}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function NextTwenty(props: {
  items: NextProblem[];
  meta: NextMeta | null;
  hidden: boolean;
}) {
  const [copied, setCopied] = useState(false);

  if (props.hidden || !props.meta) {
    return null;
  }

  const validItems = props.items.filter((item) => item.rating != null);

  const handleCopy = async () => {
    const text = validItems
      .map((p) => `${p.rating} ${p.index}. ${p.name} - ${p.url}`)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <section className="block" id="next-twenty">
      <div className="block-header">
        <div>
          <h2 className="block-title">Next twenty</h2>
          <p className="block-note next-sub">
            <span className="mono">{props.meta.tag}</span> at{" "}
            <span className="mono">{props.meta.target}</span>, unsolved, easiest first
            {props.meta.widenedBy > 0 ? ` (within \u00b1${props.meta.widenedBy})` : ""}
          </p>
        </div>
        {validItems.length > 0 && (
          <button
            type="button"
            className="btn btn-compact"
            onClick={() => void handleCopy()}
          >
            {copied ? "Copied" : "Copy list"}
          </button>
        )}
      </div>

      <div className="problem-list">
        {validItems.map((p) => (
          <a
            key={`${p.contestId}/${p.index}`}
            href={p.url}
            target="_blank"
            rel="noopener noreferrer"
            className="problem-row"
          >
            <span className="problem-rating mono">{p.rating}</span>
            <span className="problem-name">
              <span className="mono">{p.index}.</span> {p.name}
            </span>
            <span className="problem-tags mono">
              {p.tags.slice(0, 3).join(", ")}
            </span>
            <span className="problem-arrow mono" aria-hidden="true">
              &#x2197;
            </span>
          </a>
        ))}
      </div>

      {validItems.length < 20 && (
        <p className="list-footnote">
          Only {validItems.length} unsolved problems exist in{" "}
          <span className="mono">{props.meta.tag}</span> within 300 of{" "}
          <span className="mono">{props.meta.target}</span>.
        </p>
      )}
    </section>
  );
}

export function UpsolveQueue(props: {
  handle: string;
  items: UpsolveItem[];
  noContests: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [done, setDone] = useState<Set<string>>(() => loadUpsolveDone(props.handle));

  useEffect(() => {
    setDone(loadUpsolveDone(props.handle));
  }, [props.handle]);

  const handleToggle = (key: string) => {
    setDone((prev) => {
      const next = toggleUpsolveDone(prev, key);
      saveUpsolveDone(props.handle, next);
      return next;
    });
  };

  if (props.noContests) {
    return (
      <section className="block" id="upsolve">
        <div className="block-header">
          <h2 className="block-title">Upsolve</h2>
        </div>
        <p className="state-body">
          No rated contests yet. The map works from practice submissions; the upsolve queue needs contests and stays empty.
        </p>
      </section>
    );
  }

  const validItems = props.items.filter(
    (item) => item.rating != null && item.daysAgo != null,
  );

  if (validItems.length === 0) {
    return (
      <section className="block" id="upsolve">
        <div className="block-header">
          <h2 className="block-title">Upsolve</h2>
        </div>
        <p className="state-body">
          Nothing to upsolve. Every problem you failed in a contest, you have since solved.
        </p>
      </section>
    );
  }

  const visibleItems = expanded ? validItems : validItems.slice(0, UPSOLVE_INITIAL);
  const hiddenCount = validItems.length - UPSOLVE_INITIAL;

  return (
    <section className="block" id="upsolve">
      <div className="block-header">
        <div>
          <h2 className="block-title">Upsolve</h2>
          <p className="block-note next-sub">
            {validItems.length} problems you failed in a contest and never came back to. Newest first.
          </p>
        </div>
      </div>

      <div className="upsolve-list">
        {visibleItems.map((item) => {
          const abbr = VERDICT_ABBR[item.verdict] ?? item.verdict;
          const key = `${item.contestId}/${item.index}`;
          const isDone = done.has(key);
          return (
            <div key={key} className={`upsolve-row${isDone ? " is-done" : ""}`}>
              <button
                type="button"
                className={`upsolve-toggle mono${isDone ? " is-checked" : ""}`}
                aria-pressed={isDone}
                aria-label={isDone ? `Mark ${item.name} not done` : `Mark ${item.name} done`}
                onClick={() => handleToggle(key)}
              >
                {isDone ? "x" : ""}
              </button>
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="upsolve-name"
              >
                {item.name}
              </a>
              <span className="upsolve-rating mono">{item.rating}</span>
              <span className="upsolve-verdict mono" title={item.verdict}>
                {abbr}
              </span>
              <span className="upsolve-contest" title={item.contest}>
                {item.contest}
              </span>
              <span className="upsolve-age mono">{item.daysAgo}d ago</span>
            </div>
          );
        })}
      </div>

      {hiddenCount > 0 && (
        <div className="heatmap-toggle-wrap">
          <button
            type="button"
            className="btn-link mono heatmap-toggle"
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? "Show fewer" : `Show all ${validItems.length}`}
          </button>
        </div>
      )}
    </section>
  );
}
