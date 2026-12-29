import { useEffect, useState } from "react";
import { loadPlanDone, savePlanDone, togglePlanDone } from "../planProgress.js";
import type { PlanProblem, TrainingPlan as TrainingPlanData } from "../types.js";

function PlanRow(props: {
  item: PlanProblem;
  done: boolean;
  onToggle: (key: string) => void;
}) {
  const { item, done } = props;
  const key = `${item.isCheckpoint ? "cp:" : ""}${item.contestId}/${item.index}`;
  return (
    <div className={`plan-row${done ? " is-done" : ""}`}>
      <button
        type="button"
        className={`upsolve-toggle${done ? " is-checked" : ""}`}
        aria-pressed={done}
        aria-label={done ? `Mark ${item.name} not done` : `Mark ${item.name} done`}
        onClick={() => props.onToggle(key)}
      >
        {done ? "x" : ""}
      </button>
      <div className="plan-main">
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className="plan-name"
        >
          {item.index}. {item.name}
        </a>
        <span className="plan-reason">{item.reason}</span>
      </div>
      <div className="plan-right">
        <span className="plan-rating">{item.rating}</span>
        <span className="plan-tag">{item.tag}</span>
      </div>
    </div>
  );
}

export function TrainingPlan(props: {
  handle: string;
  plan: TrainingPlanData;
  provisional?: boolean;
}) {
  const [done, setDone] = useState<Set<string>>(() => loadPlanDone(props.handle));

  useEffect(() => {
    setDone(loadPlanDone(props.handle));
  }, [props.handle]);

  if (props.provisional || props.plan.weeks.length === 0) {
    return null;
  }

  const handleToggle = (key: string) => {
    setDone((prev) => {
      const next = togglePlanDone(prev, key);
      savePlanDone(props.handle, next);
      return next;
    });
  };

  return (
    <section className="block" id="plan">
      <div className="block-header">
        <div>
          <h2 className="block-title">The plan</h2>
          <p className="block-note next-sub">
            four weeks from your weakest tags, ending each week with three checkpoints at {props.plan.targetRating}
          </p>
        </div>
      </div>

      <div className="plan-weeks">
        {props.plan.weeks.map((week) => (
          <div key={week.week} className="plan-week">
            <div className="plan-week-head">
              <div className="plan-week-title-wrap">
                <span className="plan-week-label">Week {week.week}</span>
                <span className="plan-week-focus">{week.focus}</span>
              </div>
              <span className="plan-week-dates">
                {week.startDate} &mdash; {week.endDate}
              </span>
            </div>

            {week.problems.length > 0 && (
              <div className="plan-list">
                {week.problems.map((item) => {
                  const key = `${item.contestId}/${item.index}`;
                  return (
                    <PlanRow
                      key={key}
                      item={item}
                      done={done.has(key)}
                      onToggle={handleToggle}
                    />
                  );
                })}
              </div>
            )}

            {week.checkpoint.length > 0 && (
              <div className="plan-checkpoint">
                <p className="plan-cp-label">
                  Checkpoint &middot; target {props.plan.targetRating}
                </p>
                <div className="plan-list">
                  {week.checkpoint.map((item) => {
                    const key = `cp:${item.contestId}/${item.index}`;
                    return (
                      <PlanRow
                        key={key}
                        item={item}
                        done={done.has(key)}
                        onToggle={handleToggle}
                      />
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
