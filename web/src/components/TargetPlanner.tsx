import { useState, type FormEvent } from "react";
import { fetchTarget } from "../api.js";
import type { TargetPlan } from "../types.js";

function bandEnDash(key: string): string {
  return key.replace("-", "\u2013");
}

function formatNum(value: number): string {
  return value.toLocaleString("en-US");
}

export function TargetPlanner(props: {
  handle: string;
  currentRating: number | null;
  hidden: boolean;
  forcedMessage?: string;
  forcedInput?: string;
}) {
  const current = props.currentRating ?? 1200;
  const placeholder = String(Math.min(4000, current + 200));

  const [input, setInput] = useState(props.forcedInput ?? "");
  const [message, setMessage] = useState<string | null>(props.forcedMessage ?? null);
  const [plan, setPlan] = useState<TargetPlan | null>(null);
  const [loading, setLoading] = useState(false);

  if (props.hidden) {
    return null;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) {
      setPlan(null);
      setMessage("Type a rating you want.");
      return;
    }

    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed)) {
      setPlan(null);
      setMessage("Type a rating you want.");
      return;
    }
    if (parsed > 4000) {
      setPlan(null);
      setMessage("Above 4000 nobody has been. Pick something below.");
      return;
    }
    if (parsed <= current) {
      setPlan(null);
      setMessage(`That is behind you. You are ${current}.`);
      return;
    }

    setLoading(true);
    setMessage(null);
    const res = await fetchTarget(props.handle, parsed);
    setLoading(false);

    if (!res.ok) {
      setPlan(null);
      setMessage("Could not load target plan right now.");
      return;
    }

    if (
      res.data.tags.length === 0 ||
      res.data.failuresBelow === 0 ||
      res.data.tags.every((t) => t.failures < 5)
    ) {
      setPlan(null);
      setMessage(
        `No tag has five failures below ${parsed}. The plan is to keep doing what you are doing.`,
      );
      return;
    }

    setPlan(res.data);
  };

  return (
    <section className="block" id="target">
      <div className="block-header">
        <div>
          <h2 className="block-title">Target</h2>
          <p className="block-note next-sub">type a rating you want</p>
        </div>
      </div>

      <form className="target-form" onSubmit={(e) => void handleSubmit(e)}>
        <input
          className="target-input mono"
          type="text"
          inputMode="numeric"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={placeholder}
          aria-label="Target rating"
        />
        <button type="submit" className="btn btn-compact" disabled={loading}>
          {loading ? "Loading..." : "Show me"}
        </button>
      </form>

      {message && <p className="target-message">{message}</p>}

      {plan && (
        <div className="target-plan">
          <p className="target-summary">
            To reach {plan.rating} you need{" "}
            {plan.tags.length === 2
              ? `${plan.tags[0].tag} and ${plan.tags[1].tag}`
              : plan.tags[0].tag}{" "}
            to stop costing you. They are {formatNum(plan.combinedFailures)} of the{" "}
            {formatNum(plan.failuresBelow)} failures you have below {plan.rating},{" "}
            {Math.round(plan.combinedShare * 100)}%.
          </p>

          <div className="target-tags">
            {plan.tags.map((t) => (
              <div key={t.tag} className="target-tag-row">
                <p className="target-tag-head">
                  <span className="mono">{t.tag}</span> &middot;{" "}
                  <span className="mono">{t.failures}</span> failures over{" "}
                  <span className="mono">{t.attempts}</span> attempts below{" "}
                  <span className="mono">{plan.rating}</span>
                </p>
                <p className="target-tag-body">
                  Worst band <span className="mono">{bandEnDash(t.band)}</span>:{" "}
                  <span className="mono">{t.bandFailures}</span> of{" "}
                  <span className="mono">{t.bandAttempts}</span> failed,{" "}
                  <span className="mono">{Math.round(t.bandRate * 100)}%</span>. Solve{" "}
                  <span className="mono">{t.needed}</span> problems there at one
                  submission each and it goes to 25%.
                </p>
              </div>
            ))}
          </div>

          {plan.ratedContests >= 3 && plan.medianGain != null && (
            <p className="target-contests">
              {plan.medianGain > 0 && plan.contestsNeeded != null
                ? `At your last ten contests you gained a median of +${Math.round(plan.medianGain)}. That is ${plan.contestsNeeded} contests.`
                : "Your last ten contests gained nothing on average. A rating target is the wrong lever until the failures above come down."}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
