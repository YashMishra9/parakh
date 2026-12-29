import { useEffect, useRef, useState, type FormEvent } from "react";
import { APP_NAME } from "../../src/shared/config.js";
import { fetchJob, startAnalysis } from "./api.js";
import { Heatmap } from "./components/Heatmap.js";
import { NextTwenty, UpsolveQueue, WeakSpots } from "./components/Lists.js";
import { SpeedSection, TrendSection } from "./components/TrendSpeed.js";
import { ShareCardModal } from "./components/ShareCardModal.js";
import { TargetPlanner } from "./components/TargetPlanner.js";
import {
  NO_CONTESTS_FIXTURE,
  POPULATED_FIXTURE,
  STALE_FIXTURE,
  THIN_FIXTURE,
} from "./fixtures.js";
import { resolveShortcut } from "./keyboard.js";
import type { FullAnalysis, JobError, JobSnapshot } from "./types.js";

function humanizeAge(seconds: number): string {
  if (seconds < 60) {
    return `${seconds} seconds`;
  }
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) {
    return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  }
  const hours = Math.round(seconds / 3600);
  if (hours < 48) {
    return `${hours} ${hours === 1 ? "hour" : "hours"}`;
  }
  const days = Math.round(seconds / 86400);
  return `${days} days`;
}

function getHandleFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/h\/([^/]+)\/?$/);
  return match ? decodeURIComponent(match[1]) : null;
}

function renderDiagnosisSentence(data: FullAnalysis) {
  const sentence = data.diagnosis.sentence;
  const tag = data.diagnosis.cell?.tag;
  if (!tag) {
    return sentence;
  }
  const idx = sentence.indexOf(tag);
  if (idx === -1) {
    return sentence;
  }
  return (
    <>
      {sentence.slice(0, idx)}
      <em>{tag}</em>
      {sentence.slice(idx + tag.length)}
    </>
  );
}

function Header(props: {
  handle: string;
  rating?: number | null;
  maxRating?: number | null;
  ageSeconds: number | null;
  onHome: () => void;
  onRefresh: () => void;
  onShareCard?: () => void;
}) {
  const ratingText =
    props.rating === undefined
      ? null
      : props.rating != null
        ? `rating ${props.rating}${props.maxRating != null ? ` \u00b7 max ${props.maxRating}` : ""}`
        : "unrated";

  return (
    <header className="site-header">
      <div className="header-left">
        <a
          href="/"
          className="header-wordmark"
          onClick={(e) => {
            e.preventDefault();
            props.onHome();
          }}
        >
          {APP_NAME}
        </a>
      </div>
      <div className="header-right">
        <span className="header-handle">{props.handle}</span>
        {ratingText && <span className="header-rating">{ratingText}</span>}
        {props.ageSeconds != null && (
          <span className="header-age">{humanizeAge(props.ageSeconds)} ago</span>
        )}
        <div className="header-actions">
          <button
            type="button"
            className="btn-text-label"
            onClick={props.onRefresh}
          >
            refresh
          </button>
          {props.onShareCard && (
            <button
              type="button"
              className="btn-text-label"
              onClick={props.onShareCard}
            >
              card
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

function RetryButton(props: { initialSeconds: number; onRetry: () => void }) {
  const [remaining, setRemaining] = useState(props.initialSeconds);

  useEffect(() => {
    setRemaining(props.initialSeconds);
  }, [props.initialSeconds]);

  useEffect(() => {
    if (remaining <= 0) {
      return;
    }
    const timer = setTimeout(() => setRemaining((n) => n - 1), 1000);
    return () => clearTimeout(timer);
  }, [remaining]);

  return (
    <div className="state-actions">
      <button
        type="button"
        className="btn"
        disabled={remaining > 0}
        onClick={props.onRetry}
      >
        Try again
      </button>
      {remaining > 0 && (
        <span className="state-countdown">retrying in {remaining}s</span>
      )}
    </div>
  );
}

function Landing(props: {
  initialValue: string;
  resetSignal: number;
  focusSignal: number;
  onSubmit: (handle: string) => void;
}) {
  const [value, setValue] = useState(props.initialValue);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, [props.focusSignal]);

  useEffect(() => {
    if (props.resetSignal > 0) {
      setValue("");
      inputRef.current?.focus();
    }
  }, [props.resetSignal]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (trimmed) {
      props.onSubmit(trimmed);
    }
  };

  const tryExample = (handle: string) => {
    setValue(handle);
    props.onSubmit(handle);
  };

  return (
    <div className="landing-shell">
      <header className="site-header site-header-landing">
        <span className="header-wordmark">{APP_NAME}</span>
        <span className="header-right-meta">
          Codeforces &middot; public data &middot; no login
        </span>
      </header>
      <main className="landing-core">
        <h1 className="landing-heading">
          Find out what you actually <em>fail</em> at.
        </h1>
        <p className="landing-sub">
          A Codeforces handle in. The tags and the ratings where you lose, and twenty problems to fix it.
        </p>
        <form className="landing-form" onSubmit={handleSubmit}>
          <input
            id="handle-input"
            ref={inputRef}
            className="handle-input"
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="handle"
            aria-label="Codeforces handle"
            autoComplete="off"
            spellCheck={false}
          />
          <button type="submit" className="btn-arrow" aria-label="Analyze">
            &rarr;
          </button>
        </form>
        <p className="landing-examples">
          Try{" "}
          <button type="button" className="btn-link" onClick={() => tryExample("tourist")}>
            tourist
          </button>
          ,{" "}
          <button type="button" className="btn-link" onClick={() => tryExample("Fefer_Ivan")}>
            Fefer_Ivan
          </button>
          , or{" "}
          <button
            type="button"
            className="btn-link"
            onClick={() => {
              setValue("");
              inputRef.current?.focus();
            }}
          >
            your own
          </button>
          . Cached for thirty minutes.
        </p>
      </main>
      <footer className="page-footer">
        <span>Built on the public Codeforces API</span>
        <span>Not affiliated with Codeforces</span>
      </footer>
    </div>
  );
}

function LoadingView(props: {
  handle: string;
  stage: JobSnapshot["stage"];
  fetched: number;
  tagCount?: number;
  onHome: () => void;
  onRefresh: () => void;
}) {
  return (
    <div className="page">
      <Header
        handle={props.handle}
        ageSeconds={null}
        onHome={props.onHome}
        onRefresh={props.onRefresh}
      />
      <div className="loading-status" role="status" aria-live="polite">
        <div className="stage-line">
          <span className="loading-label">Analyzing</span>
          {props.stage === "submissions" && props.fetched > 0 && (
            <span className="loading-count">
              {props.fetched.toLocaleString("en-US")}
            </span>
          )}
        </div>
        <div className="loading-bar" aria-hidden="true" />
        <p className="loading-note">
          First run takes about 20 seconds. That is one request every two seconds, which is Codeforces&apos; rule, not ours.
        </p>
      </div>
    </div>
  );
}

function NotFoundView(props: { handle: string; onReset: () => void }) {
  return (
    <main className="centered-state">
      <div className="centered-state-inner">
        <h1 className="state-heading">No such handle.</h1>
        <p className="state-body">
          Codeforces has no user called <span className="mono">{props.handle}</span>.
        </p>
        <p className="state-muted">
          Handles are case-insensitive, but the spelling has to match. Copy it from the profile URL of your last contest.
        </p>
        <button type="button" className="btn" onClick={props.onReset}>
          Try another handle
        </button>
      </div>
    </main>
  );
}

function ErrorView(props: {
  handle: string;
  kind: "nofetch" | "ratelimited" | "error";
  errorId?: string;
  onHome: () => void;
  onRetry: () => void;
}) {
  return (
    <div className="page">
      <Header
        handle={props.handle}
        ageSeconds={null}
        onHome={props.onHome}
        onRefresh={props.onRetry}
      />
      <section className="section-state">
        {props.kind === "nofetch" && (
          <>
            <h1 className="state-heading">Codeforces did not answer.</h1>
            <p className="state-body">
              Nothing was computed from a partial history, because a partial history gives a wrong diagnosis.
            </p>
            <RetryButton initialSeconds={30} onRetry={props.onRetry} />
          </>
        )}
        {props.kind === "ratelimited" && (
          <>
            <h1 className="state-heading">Codeforces is rate limiting us.</h1>
            <p className="state-body">
              Wait a minute and try again. The page is fine; their API is asking us to slow down.
            </p>
            <RetryButton initialSeconds={60} onRetry={props.onRetry} />
          </>
        )}
        {props.kind === "error" && (
          <>
            <h1 className="state-heading">Something broke on our side.</h1>
            <p className="state-body">
              The error id is <span className="mono">{props.errorId ?? "a1b2c3d4"}</span>. Send it to whoever runs this.
            </p>
          </>
        )}
      </section>
    </div>
  );
}

function DiagnosisBlocks(props: {
  data: FullAnalysis;
  onRefresh: () => void;
  showBanners?: boolean;
}) {
  const { data } = props;
  const isThinHistory = data.diagnosis.kind === "thin-history";
  const hasNoContests =
    data.user.rating == null && data.upsolve.length === 0 && data.speed.length === 0;

  return (
    <>
      {props.showBanners !== false && data.cache.status === "stale" && (
        <div className="banner" role="status">
          <span className="banner-amber-text">
            Showing data from {humanizeAge(data.cache.ageSeconds)} ago. Codeforces is not answering right now.
          </span>
          <button type="button" className="btn-link" onClick={props.onRefresh}>
            Refresh
          </button>
        </div>
      )}

      {props.showBanners !== false && !isThinHistory && hasNoContests && (
        <div className="banner" role="status">
          <span className="banner-amber-text">
            No rated contests yet. The map works from practice submissions; the upsolve queue needs contests and stays empty.
          </span>
        </div>
      )}

      <section className="block block-first diagnosis-block">
        <h2 className="block-title">The diagnosis</h2>
        {isThinHistory ? (
          <>
            <p className="diagnosis-sentence">
              {data.coverage.counted} submissions is not enough to diagnose.
            </p>
            <p className="diagnosis-sub">
              Fifty is where it starts saying something. Everything below is real, there is just not enough of it.
            </p>
          </>
        ) : (
          <p className="diagnosis-sentence">{renderDiagnosisSentence(data)}</p>
        )}
      </section>

      <div className="analysis-pair">
        <Heatmap bands={data.bands} cells={data.cells} grid={data.grid} />
        <WeakSpots
          handle={data.user.handle}
          weak={data.weak}
          canExportPng={!isThinHistory && data.diagnosis.kind !== "empty"}
        />
      </div>
      <NextTwenty
        items={data.next}
        meta={data.nextMeta}
        hidden={isThinHistory || data.diagnosis.kind === "empty"}
      />
      <UpsolveQueue
        handle={data.user.handle}
        items={data.upsolve}
        noContests={hasNoContests}
      />
      <TrendSection rows={data.trend} thin={isThinHistory} />
      <SpeedSection
        rows={data.speed}
        bands={data.bands}
        noContests={hasNoContests}
        thin={isThinHistory}
      />
      <TargetPlanner
        handle={data.user.handle}
        currentRating={data.user.rating}
        hidden={isThinHistory}
      />
    </>
  );
}

function ResultView(props: {
  data: FullAnalysis;
  onHome: () => void;
  onRefresh: () => void;
  initialCardOpen?: boolean;
}) {
  const [cardOpen, setCardOpen] = useState(Boolean(props.initialCardOpen));
  const { data } = props;

  return (
    <div className="page">
      <Header
        handle={data.user.handle}
        rating={data.user.rating}
        maxRating={data.user.maxRating}
        ageSeconds={data.cache.ageSeconds}
        onHome={props.onHome}
        onRefresh={props.onRefresh}
        onShareCard={() => setCardOpen(true)}
      />
      <DiagnosisBlocks data={data} onRefresh={props.onRefresh} />
      <footer className="page-footer">
        <div className="footer-links">
          <a href="#next-twenty">Next twenty</a>
          <span aria-hidden="true">&middot;</span>
          <a href="#upsolve">Upsolve</a>
          <span aria-hidden="true">&middot;</span>
          <a href="#trend">Trend</a>
        </div>
        <button
          type="button"
          className="btn-text-label"
          onClick={() => setCardOpen(true)}
        >
          Share card
        </button>
      </footer>
      {cardOpen && (
        <ShareCardModal
          handle={data.user.handle}
          diagnosisKind={data.diagnosis.kind}
          onClose={() => setCardOpen(false)}
        />
      )}
    </div>
  );
}

function TargetStatesView(props: { onHome: () => void; onRefresh: () => void }) {
  const examples = [
    { input: "2174", msg: "That is behind you. You are 2174." },
    { input: "4500", msg: "Above 4000 nobody has been. Pick something below." },
    {
      input: "2400",
      msg: "No tag has five failures below 2400. The plan is to keep doing what you are doing.",
    },
  ];
  return (
    <div className="page">
      <Header
        handle={POPULATED_FIXTURE.user.handle}
        rating={POPULATED_FIXTURE.user.rating}
        maxRating={POPULATED_FIXTURE.user.maxRating}
        ageSeconds={POPULATED_FIXTURE.cache.ageSeconds}
        onHome={props.onHome}
        onRefresh={props.onRefresh}
      />
      <section className="block block-first diagnosis-block">
        <h2 className="block-title">The diagnosis</h2>
        <p className="diagnosis-sentence">{POPULATED_FIXTURE.diagnosis.sentence}</p>
      </section>
      <section className="block" id="target">
        <div className="block-header">
          <div>
            <h2 className="block-title">Target</h2>
            <p className="block-note next-sub">type a rating you want</p>
          </div>
        </div>
        <div className="target-examples">
          {examples.map((ex) => (
            <div key={ex.input} className="target-example-item">
              <div className="target-form">
                <input
                  className="target-input mono"
                  type="text"
                  readOnly
                  value={ex.input}
                  aria-label={`Target rating ${ex.input}`}
                />
                <button type="button" className="btn btn-compact">
                  Show me
                </button>
              </div>
              <p className="target-message">{ex.msg}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function CompareView(props: {
  leftHandle: string;
  rightHandle: string;
  left: FullAnalysis;
  right: FullAnalysis;
  onHome: () => void;
  onRefresh: () => void;
}) {
  const [cardTarget, setCardTarget] = useState<FullAnalysis | null>(null);

  return (
    <div className="page">
      <Header
        handle={`${props.left.user.handle} vs ${props.right.user.handle}`}
        ageSeconds={Math.max(props.left.cache.ageSeconds, props.right.cache.ageSeconds)}
        onHome={props.onHome}
        onRefresh={props.onRefresh}
      />
      <div className="compare-grid">
        {[props.left, props.right].map((item) => {
          const ratingText =
            item.user.rating != null
              ? `rating ${item.user.rating}${item.user.maxRating != null ? ` \u00b7 max ${item.user.maxRating}` : ""}`
              : "unrated";
          return (
            <div key={item.user.handle} className="compare-col">
              <div className="compare-col-head">
                <div className="compare-identity">
                  <span className="compare-handle mono">{item.user.handle}</span>
                  <span className="header-rating">{ratingText}</span>
                </div>
                <button
                  type="button"
                  className="btn-text-label"
                  onClick={() => setCardTarget(item)}
                >
                  card
                </button>
              </div>
              <DiagnosisBlocks data={item} onRefresh={props.onRefresh} />
            </div>
          );
        })}
      </div>
      <footer className="page-footer">
        <span>Built on the public Codeforces API</span>
        <span>Not affiliated with Codeforces</span>
      </footer>
      {cardTarget && (
        <ShareCardModal
          handle={cardTarget.user.handle}
          diagnosisKind={cardTarget.diagnosis.kind}
          onClose={() => setCardTarget(null)}
        />
      )}
    </div>
  );
}

export function App() {
  const [locationKey, setLocationKey] = useState(
    () => `${window.location.pathname}${window.location.search}`,
  );
  const [loading, setLoading] = useState<JobSnapshot>({
    state: "queued",
    stage: "submissions",
    fetched: 0,
  });
  const [showLoadingUi, setShowLoadingUi] = useState(false);
  const [result, setResult] = useState<FullAnalysis | null>(null);
  const [compareResult, setCompareResult] = useState<FullAnalysis | null>(null);
  const [jobError, setJobError] = useState<JobError | null>(null);
  const [runNonce, setRunNonce] = useState(0);
  const [resetSignal, setResetSignal] = useState(0);
  const [focusSignal, setFocusSignal] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    const onPop = () => {
      setSearchOpen(false);
      setLocationKey(`${window.location.pathname}${window.location.search}`);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName ?? "";
      const isEditableTarget =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        Boolean(target?.isContentEditable);
      const isModalOpen = document.querySelector('[role="dialog"]') !== null;

      const action = resolveShortcut({
        key: e.key,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
        isEditableTarget,
        isModalOpen,
      });

      if (action === "focus-input") {
        e.preventDefault();
        const existingInput = document.getElementById("handle-input") as HTMLInputElement | null;
        if (existingInput) {
          existingInput.focus();
        } else {
          // Open landing input in-place without pushing "/" onto browser history,
          // so Back from the next handle returns straight to the previous handle.
          setSearchOpen(true);
          setFocusSignal((n) => n + 1);
        }
      } else if (action === "clear-and-home") {
        e.preventDefault();
        setSearchOpen(false);
        setResult(null);
        setCompareResult(null);
        setJobError(null);
        window.history.pushState({}, "", "/");
        setLocationKey("/");
        setResetSignal((n) => n + 1);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const navigate = (to: string) => {
    window.history.pushState({}, "", to);
    setLocationKey(to);
  };

  const url = new URL(locationKey, window.location.origin);
  const forcedState = url.searchParams.get("state");
  const queryHandle = url.searchParams.get("handle")?.trim() || null;
  const routeHandle = queryHandle ?? getHandleFromPath(url.pathname);
  const compareHandle = url.searchParams.get("vs")?.trim() || null;

  useEffect(() => {
    if (forcedState || !routeHandle) {
      return;
    }

    let cancelled = false;
    const timers: Array<ReturnType<typeof setTimeout>> = [];

    setResult(null);
    setCompareResult(null);
    setJobError(null);
    setShowLoadingUi(false);
    setLoading({ state: "queued", stage: "submissions", fetched: 0 });
    timers.push(
      setTimeout(() => {
        if (!cancelled) {
          setShowLoadingUi(true);
        }
      }, 120),
    );

    const runOne = async (
      handle: string,
      onDone: (data: FullAnalysis) => void,
      trackProgress: boolean,
    ) => {
      try {
        const started = await startAnalysis(handle);
        if (cancelled) {
          return;
        }
        if (started.result) {
          onDone(started.result);
          return;
        }
        const { jobId } = started;
        const poll = async () => {
          if (cancelled) {
            return;
          }
          try {
            const snap = await fetchJob(jobId);
            if (cancelled) {
              return;
            }
            if (trackProgress) {
              setLoading(snap);
            }
            if (snap.state === "done" && snap.result) {
              onDone(snap.result);
              return;
            }
            if (snap.state === "error" && snap.error) {
              setJobError(snap.error);
              return;
            }
            timers.push(setTimeout(poll, 350));
          } catch {
            if (!cancelled) {
              setJobError({ code: "FETCH_FAILED", status: 503 });
            }
          }
        };
        await poll();
      } catch {
        if (!cancelled) {
          setJobError({ code: "FETCH_FAILED", status: 503 });
        }
      }
    };

    void runOne(routeHandle, (data) => setResult(data), true);
    if (compareHandle) {
      void runOne(compareHandle, (data) => setCompareResult(data), false);
    }

    return () => {
      cancelled = true;
      for (const timer of timers) {
        clearTimeout(timer);
      }
    };
  }, [routeHandle, compareHandle, forcedState, runNonce]);

  const goHome = () => {
    setSearchOpen(false);
    navigate("/");
  };
  const analyzeHandle = (handle: string) => {
    setSearchOpen(false);
    navigate(`/?handle=${encodeURIComponent(handle)}`);
    setRunNonce((n) => n + 1);
  };
  const refresh = () => {
    if (forcedState) {
      if (routeHandle) {
        navigate(`/?handle=${encodeURIComponent(routeHandle)}`);
      } else {
        navigate("/");
      }
      return;
    }
    setRunNonce((n) => n + 1);
  };

  if (searchOpen) {
    return (
      <Landing
        initialValue=""
        resetSignal={resetSignal}
        focusSignal={focusSignal}
        onSubmit={analyzeHandle}
      />
    );
  }

  if (forcedState === "landing") {
    return (
      <Landing
        initialValue=""
        resetSignal={resetSignal}
        focusSignal={focusSignal}
        onSubmit={analyzeHandle}
      />
    );
  }
  if (forcedState === "loading") {
    return (
      <LoadingView
        handle={routeHandle ?? "Fefer_Ivan"}
        stage="submissions"
        fetched={8412}
        onHome={goHome}
        onRefresh={refresh}
      />
    );
  }
  if (forcedState === "populated") {
    return <ResultView data={POPULATED_FIXTURE} onHome={goHome} onRefresh={refresh} />;
  }
  if (forcedState === "notfound" || forcedState === "not-found") {
    return <NotFoundView handle={routeHandle ?? "zzzznotarealhandle"} onReset={goHome} />;
  }
  if (forcedState === "thin" || forcedState === "thin-history") {
    return <ResultView data={THIN_FIXTURE} onHome={goHome} onRefresh={refresh} />;
  }
  if (forcedState === "nocontests" || forcedState === "no-contests") {
    return <ResultView data={NO_CONTESTS_FIXTURE} onHome={goHome} onRefresh={refresh} />;
  }
  if (forcedState === "nofetch" || forcedState === "codeforces-down") {
    return (
      <ErrorView
        handle={routeHandle ?? "Fefer_Ivan"}
        kind="nofetch"
        onHome={goHome}
        onRetry={refresh}
      />
    );
  }
  if (forcedState === "ratelimited") {
    return (
      <ErrorView
        handle={routeHandle ?? "Fefer_Ivan"}
        kind="ratelimited"
        onHome={goHome}
        onRetry={refresh}
      />
    );
  }
  if (forcedState === "stale") {
    return <ResultView data={STALE_FIXTURE} onHome={goHome} onRefresh={refresh} />;
  }
  if (forcedState === "target") {
    return <TargetStatesView onHome={goHome} onRefresh={refresh} />;
  }
  if (forcedState === "target-behind") {
    return (
      <div className="page">
        <Header
          handle="Fefer_Ivan"
          rating={2174}
          maxRating={2476}
          ageSeconds={120}
          onHome={goHome}
          onRefresh={refresh}
        />
        <TargetPlanner
          handle="Fefer_Ivan"
          currentRating={2174}
          hidden={false}
          forcedInput="2174"
          forcedMessage="That is behind you. You are 2174."
        />
      </div>
    );
  }
  if (forcedState === "target-above") {
    return (
      <div className="page">
        <Header
          handle="Fefer_Ivan"
          rating={2174}
          maxRating={2476}
          ageSeconds={120}
          onHome={goHome}
          onRefresh={refresh}
        />
        <TargetPlanner
          handle="Fefer_Ivan"
          currentRating={2174}
          hidden={false}
          forcedInput="4500"
          forcedMessage="Above 4000 nobody has been. Pick something below."
        />
      </div>
    );
  }
  if (forcedState === "target-empty") {
    return (
      <div className="page">
        <Header
          handle="Fefer_Ivan"
          rating={2174}
          maxRating={2476}
          ageSeconds={120}
          onHome={goHome}
          onRefresh={refresh}
        />
        <TargetPlanner
          handle="Fefer_Ivan"
          currentRating={2174}
          hidden={false}
          forcedInput="2400"
          forcedMessage="No tag has five failures below 2400. The plan is to keep doing what you are doing."
        />
      </div>
    );
  }
  if (forcedState === "card" || forcedState === "share-card") {
    return (
      <ResultView
        data={POPULATED_FIXTURE}
        onHome={goHome}
        onRefresh={refresh}
        initialCardOpen
      />
    );
  }
  if (forcedState === "error" || forcedState === "internal-error") {
    return (
      <ErrorView
        handle={routeHandle ?? "Fefer_Ivan"}
        kind="error"
        errorId="a1b2c3d4"
        onHome={goHome}
        onRetry={refresh}
      />
    );
  }

  if (!routeHandle) {
    return (
      <Landing
        initialValue=""
        resetSignal={resetSignal}
        focusSignal={focusSignal}
        onSubmit={analyzeHandle}
      />
    );
  }

  if (jobError) {
    if (jobError.code === "HANDLE_NOT_FOUND") {
      return <NotFoundView handle={routeHandle} onReset={goHome} />;
    }
    if (jobError.code === "RATE_LIMITED") {
      return (
        <ErrorView
          handle={routeHandle}
          kind="ratelimited"
          onHome={goHome}
          onRetry={refresh}
        />
      );
    }
    if (jobError.code === "INTERNAL") {
      return (
        <ErrorView
          handle={routeHandle}
          kind="error"
          errorId={jobError.id}
          onHome={goHome}
          onRetry={refresh}
        />
      );
    }
    return (
      <ErrorView
        handle={routeHandle}
        kind="nofetch"
        onHome={goHome}
        onRetry={refresh}
      />
    );
  }

  if (!result || (compareHandle && !compareResult)) {
    if (!showLoadingUi) {
      return <div className="page" />;
    }
    return (
      <LoadingView
        handle={compareHandle ? `${routeHandle} vs ${compareHandle}` : routeHandle}
        stage={loading.stage}
        fetched={loading.fetched}
        onHome={goHome}
        onRefresh={refresh}
      />
    );
  }

  if (compareHandle && compareResult) {
    return (
      <CompareView
        leftHandle={routeHandle}
        rightHandle={compareHandle}
        left={result}
        right={compareResult}
        onHome={goHome}
        onRefresh={refresh}
      />
    );
  }

  return <ResultView data={result} onHome={goHome} onRefresh={refresh} />;
}
