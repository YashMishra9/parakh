import { useMemo, useState } from "react";
import type { AbilityProfile as AbilityProfileData, TagAbility } from "../types.js";

const INITIAL_PROFILE_ROWS = 12;

function renderProfileHeadline(profile: AbilityProfileData) {
  const sentence = profile.sentence;
  const solid = profile.tags.filter((t) => !t.lowConfidence);
  const weakestTag = solid[0]?.tag;
  if (!weakestTag) {
    return sentence;
  }
  const lowerSentence = sentence.toLowerCase();
  const idx = lowerSentence.indexOf(weakestTag.toLowerCase());
  if (idx === -1) {
    return sentence;
  }
  const matched = sentence.slice(idx, idx + weakestTag.length);
  return (
    <>
      {sentence.slice(0, idx)}
      <em>{matched}</em>
      {sentence.slice(idx + weakestTag.length)}
    </>
  );
}

function pctPos(value: number, min: number, max: number): number {
  if (max <= min) return 50;
  return Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
}

function ContestRatingRule(props: { rating: number }) {
  return (
    <div className="rating-rule" role="separator" aria-label={`Contest rating ${props.rating}`}>
      <span className="rating-rule-line" />
      <span className="rating-rule-label">contest rating {props.rating}</span>
    </div>
  );
}

function ProfileRow(props: {
  entry: TagAbility;
  min: number;
  max: number;
  priorMean: number;
}) {
  const { entry, min, max, priorMean } = props;
  const left = pctPos(entry.low, min, max);
  const right = pctPos(entry.high, min, max);
  const center = pctPos(entry.ability, min, max);
  const ratingTick = pctPos(priorMean, min, max);

  return (
    <div className={`profile-row${entry.lowConfidence ? " is-low-conf" : ""}`}>
      <span className="profile-tag" title={entry.tag}>
        {entry.tag}
      </span>
      <span className="profile-estimate">
        <span className="profile-ability">{entry.ability}</span>
        <span className="profile-ci">&plusmn;{entry.interval}</span>
      </span>
      <span
        className="profile-track"
        role="img"
        aria-label={`${entry.tag}: ${entry.ability}, 95% interval ${entry.low} to ${entry.high}`}
      >
        <span className="profile-track-ref" style={{ left: `${ratingTick}%` }} />
        <span
          className="profile-track-span"
          style={{ left: `${left}%`, width: `${Math.max(1.5, right - left)}%` }}
        />
        <span className="profile-track-mark" style={{ left: `${center}%` }} />
      </span>
      <span className="profile-meta">
        {entry.lowConfidence
          ? `low confidence \u00b7 ${entry.attempts} ${entry.attempts === 1 ? "attempt" : "attempts"}`
          : `${entry.attempts} attempts`}
      </span>
    </div>
  );
}

export function AbilityProfile(props: {
  profile: AbilityProfileData;
  showRaw: boolean;
  onToggleRaw: () => void;
  hasRawResults: boolean;
}) {
  const { profile } = props;
  const [expanded, setExpanded] = useState(false);

  const { solid, lowConf, minScale, maxScale } = useMemo(() => {
    const solidTags = profile.tags.filter((t) => !t.lowConfidence);
    const lowTags = profile.tags.filter((t) => t.lowConfidence);

    let minVal = profile.priorMean - 250;
    let maxVal = profile.priorMean + 250;
    for (const t of solidTags) {
      if (t.low < minVal) minVal = t.low;
      if (t.high > maxVal) maxVal = t.high;
    }
    const pad = 60;
    return {
      solid: solidTags,
      lowConf: lowTags,
      minScale: Math.floor((minVal - pad) / 50) * 50,
      maxScale: Math.ceil((maxVal + pad) / 50) * 50,
    };
  }, [profile]);

  const visibleSolid = expanded ? solid : solid.slice(0, INITIAL_PROFILE_ROWS);
  const splitIndex = visibleSolid.findIndex((t) => t.ability >= profile.priorMean);
  const ruleAfterAll = splitIndex === -1 && visibleSolid.length > 0;
  const ruleBeforeAll = splitIndex === 0;
  const hiddenCount = solid.length - INITIAL_PROFILE_ROWS;

  return (
    <section className="block block-first diagnosis-block" id="profile">
      <h2 className="block-title">The profile</h2>
      <p className="diagnosis-sentence">{renderProfileHeadline(profile)}</p>
      {profile.provisional && (
        <p className="profile-provisional">provisional, based on your rating only</p>
      )}

      {solid.length > 0 && (
        <div className="profile-list">
          {ruleBeforeAll && <ContestRatingRule rating={profile.priorMean} />}
          {visibleSolid.map((entry, idx) => (
            <div key={entry.tag} className="profile-entry-wrap">
              {splitIndex > 0 && idx === splitIndex && (
                <ContestRatingRule rating={profile.priorMean} />
              )}
              <ProfileRow
                entry={entry}
                min={minScale}
                max={maxScale}
                priorMean={profile.priorMean}
              />
            </div>
          ))}
          {ruleAfterAll && <ContestRatingRule rating={profile.priorMean} />}
        </div>
      )}

      {hiddenCount > 0 && (
        <div className="heatmap-toggle-wrap">
          <button
            type="button"
            className="btn-link heatmap-toggle"
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? "show fewer tags" : `show all ${solid.length} tags`}
          </button>
        </div>
      )}

      {lowConf.length > 0 && (
        <div className="profile-low-group">
          <p className="profile-sub-label">
            Under 5 attempts &middot; sharing prior {profile.priorMean}
          </p>
          <div className="profile-list">
            {lowConf.map((entry) => (
              <ProfileRow
                key={entry.tag}
                entry={entry}
                min={minScale}
                max={maxScale}
                priorMean={profile.priorMean}
              />
            ))}
          </div>
        </div>
      )}

      {profile.split.note && (
        <p className="profile-split-note">{profile.split.note}</p>
      )}

      {props.hasRawResults && (
        <div className="raw-toggle-wrap">
          <button
            type="button"
            className="btn-text-label"
            aria-expanded={props.showRaw}
            aria-controls="raw-results"
            onClick={props.onToggleRaw}
          >
            {props.showRaw ? "hide raw results" : "raw results"}
          </button>
        </div>
      )}
    </section>
  );
}

export function GapMap(props: { profile: AbilityProfileData }) {
  const ranked = useMemo(
    () =>
      props.profile.tags
        .filter((t) => !t.lowConfidence)
        .sort((a, b) => a.gap - b.gap || b.attempts - a.attempts)
        .slice(0, 10),
    [props.profile.tags],
  );

  if (ranked.length === 0) {
    return null;
  }

  return (
    <section className="block" id="gap-map">
      <div className="block-header">
        <div>
          <h2 className="block-title">The gap map</h2>
          <p className="block-note next-sub">
            ability minus rating ({props.profile.priorMean}), with verdict mix
          </p>
        </div>
      </div>

      <div className="gap-list">
        {ranked.map((entry) => {
          const gapText = entry.gap > 0 ? `+${entry.gap}` : String(entry.gap);
          return (
            <div key={entry.tag} className="gap-row">
              <div className="gap-left">
                <span className="gap-tag">{entry.tag}</span>
                <span className="gap-mix">{entry.verdictMix.label}</span>
              </div>
              <div className="gap-right">
                <span className="gap-val">{gapText}</span>
                <span className="gap-ci">&plusmn;{entry.interval}</span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
