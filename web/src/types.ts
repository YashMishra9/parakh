export interface Coverage {
  submissions: number;
  counted: number;
  unrated: number;
  aboveRange: number;
  tags: number;
  cells: number;
  gridCells: number;
}

export interface AnalysisCell {
  tag: string;
  band: string;
  attempts: number;
  failures: number;
  rate: number;
  bandRate: number;
  excess: number;
  eligible: boolean;
  thin: boolean;
}

export interface WeakCell extends AnalysisCell {
  rank: number;
}

export interface GridCell {
  tag: string;
  band: string;
  attempts: number;
  failures: number;
}

export interface Diagnosis {
  kind: "thin-history" | "empty" | "small-sample" | "clean" | "standard";
  sentence: string;
  cell: {
    tag: string;
    band: string;
    attempts: number;
    failures: number;
    rate: number;
  } | null;
}

export interface VerdictMix {
  wa: number;
  tle: number;
  mle: number;
  re: number;
  other: number;
  totalFailures: number;
  label: string;
}

export interface TagAbility {
  tag: string;
  ability: number;
  interval: number;
  low: number;
  high: number;
  attempts: number;
  solves: number;
  gap: number;
  lowConfidence: boolean;
  medianSolveMinutes: number | null;
  verdictMix: VerdictMix;
}

export interface SplitEvidence {
  contestAbility: number | null;
  contestAttempts: number;
  practiceAbility: number | null;
  practiceAttempts: number;
  diff: number | null;
  note: string | null;
}

export interface AbilityProfile {
  priorMean: number;
  priorSd: number;
  provisional: boolean;
  sentence: string;
  tags: TagAbility[];
  split: SplitEvidence;
}

export interface PrescriptionItem {
  contestId: number;
  index: string;
  name: string;
  rating: number;
  tag: string;
  tags: string[];
  p: number;
  gap: number;
  infoGain: number;
  score: number;
  gainLabel: "high" | "medium" | "steady";
  reason: string;
  url: string;
}

export interface PlanProblem {
  contestId: number;
  index: string;
  name: string;
  rating: number;
  tag: string;
  p: number;
  reason: string;
  isCheckpoint: boolean;
  url: string;
}

export interface PlanWeek {
  week: number;
  startDate: string;
  endDate: string;
  focus: string;
  problems: PlanProblem[];
  checkpoint: PlanProblem[];
}

export interface TrainingPlan {
  targetRating: number;
  weeks: PlanWeek[];
}

export interface ProgressEntry {
  tag: string;
  previous: number;
  current: number;
  delta: number;
  interval: number;
}

export interface ProgressReport {
  windowDays: number;
  hasPreviousFit: boolean;
  previousFitAt: string | null;
  moved: ProgressEntry[];
  unchangedCount: number;
  summary: string;
  upsolveRate: {
    solved: number;
    total: number;
    pct: number | null;
  };
}

export interface UpsolveItem {
  contestId: number;
  index: string;
  name: string;
  rating: number | null;
  contest: string;
  contestDate: string;
  verdict: string;
  failedAt: string;
  daysAgo: number;
  url: string;
}

export interface TrendRow {
  tag: string;
  last30: { attempts: number; failures: number; rate: number | null };
  prev60: { attempts: number; failures: number; rate: number | null };
  deltaPp: number | null;
  chip: "improving" | "flat" | "worse" | null;
}

export interface SpeedRow {
  band: string;
  solves: number;
  medianMinutes: number;
  fieldMinutes: number | null;
  multiple: number | null;
  slow: boolean | null;
}

export interface FullAnalysis {
  handle: string;
  generatedAt: string;
  cache: { status: "fresh" | "stale"; ageSeconds: number };
  user: {
    handle: string;
    rating: number | null;
    maxRating: number | null;
    rank: string | null;
    maxRank: string | null;
    registeredAt: string | null;
    lastSubmissionAt: string | null;
  };
  coverage: Coverage;
  bands: string[];
  diagnosis: Diagnosis;
  cells: AnalysisCell[];
  grid?: GridCell[];
  weak: WeakCell[];
  upsolve: UpsolveItem[];
  trend: TrendRow[];
  speed: SpeedRow[];
  profile: AbilityProfile;
  prescription: PrescriptionItem[];
  plan: TrainingPlan;
  progress: ProgressReport;
  target: null;
}

export interface JobError {
  code: string;
  status: number;
  retryAfterSeconds?: number;
  id?: string;
}

export interface JobSnapshot {
  state: "queued" | "running" | "done" | "error";
  stage: "submissions" | "problems" | "tags" | "picking";
  fetched: number;
  result?: FullAnalysis;
  error?: JobError;
}

export interface TargetTagPlan {
  tag: string;
  failures: number;
  attempts: number;
  rate: number;
  band: string;
  bandRate: number;
  bandFailures: number;
  bandAttempts: number;
  needed: number;
  share: number;
}

export interface TargetPlan {
  rating: number;
  current: number;
  gap: number;
  medianGain: number | null;
  contestsNeeded: number | null;
  ratedContests: number;
  failuresBelow: number;
  combinedFailures: number;
  combinedShare: number;
  tags: TargetTagPlan[];
}
