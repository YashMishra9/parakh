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

export interface NextProblem {
  contestId: number;
  index: string;
  name: string;
  rating: number;
  solvedCount: number;
  tags: string[];
  url: string;
}

export interface NextMeta {
  tag: string;
  target: number;
  widenedBy: number;
  candidates: number;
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
  next: NextProblem[];
  nextMeta: NextMeta | null;
  upsolve: UpsolveItem[];
  trend: TrendRow[];
  speed: SpeedRow[];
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
