/**
 * Types for the Fabric Doctor assessment rules engine.
 *
 * Everything in `assessment/` is pure, browser-safe TypeScript with no Rayfin
 * or React dependencies, so it can be unit-tested and reused by any package.
 */

export type CategoryId =
  | 'platform-architecture'
  | 'data-engineering'
  | 'security'
  | 'governance'
  | 'devops'
  | 'observability';

export interface Category {
  id: CategoryId;
  name: string;
  /** Points this category contributes to the overall score (all categories sum to 100). */
  maximumScore: number;
  description: string;
}

/**
 * 0 = serious anti-pattern, 1 = weak, 2 = developing, 3 = good, 4 = mature.
 */
export type AnswerScore = 0 | 1 | 2 | 3 | 4;

export const ANSWER_SCORES: readonly AnswerScore[] = [0, 1, 2, 3, 4];

export const MAX_ANSWER_SCORE: AnswerScore = 4;

/** Answer value for a question that does not apply to the estate. Excluded from scoring. */
export const NOT_APPLICABLE = 'na' as const;

/**
 * Answer value for "Not sure". Excluded from scoring like "not applicable", but reported as not
 * verified, because the question does apply and still needs an answer.
 */
export const NOT_SURE = 'unsure' as const;

export type Answer = AnswerScore | typeof NOT_APPLICABLE | typeof NOT_SURE;

/** Rough effort to fix a gap: low ≈ days, medium ≈ weeks, high ≈ a project. */
export type FixEffort = 'low' | 'medium' | 'high';

export interface AnswerOption {
  score: AnswerScore;
  label: string;
}

/** Finding shown when the answer reveals a gap (score 0–2). */
export interface IssueTemplate {
  title: string;
  problem: string;
  whyItMatters: string;
  recommendation: string;
}

/** Finding shown when the answer reveals a healthy control (score 3–4). */
export interface ControlTemplate {
  title: string;
  description: string;
}

/** A supporting page in the official Microsoft documentation. */
export interface Reference {
  title: string;
  url: string;
}

export interface Question {
  id: string;
  category: CategoryId;
  prompt: string;
  helpText?: string;
  /** Exactly five options, ordered by score 0 → 4. */
  options: readonly [AnswerOption, AnswerOption, AnswerOption, AnswerOption, AnswerOption];
  /** When true, a score of 0 raises a critical finding instead of a warning. */
  zeroIsCritical: boolean;
  /** Present when the question can be marked "not applicable"; the label explains when. */
  notApplicable?: { label: string };
  /** Typical effort to close the gap, used to plan the roadmap. */
  effort: FixEffort;
  /** Official Microsoft Learn pages that back the recommendation. */
  references: readonly Reference[];
  issue: IssueTemplate;
  control: ControlTemplate;
}

export type Severity = 'critical' | 'warning' | 'healthy';

export type HealthStatus =
  | 'Excellent'
  | 'Healthy'
  | 'Needs Attention'
  | 'High Risk'
  | 'Critical';

/** Answers keyed by question id. Missing keys are unanswered questions. */
export type AssessmentAnswers = Partial<Record<string, Answer>>;

export interface FindingResult {
  questionId: string;
  category: CategoryId;
  severity: Severity;
  answerScore: AnswerScore;
  title: string;
  /** The problem for an issue, or what is working for a healthy control. */
  detail: string;
  /** Empty for healthy controls. */
  whyItMatters: string;
  /** Empty for healthy controls. */
  recommendation: string;
  /** Official Microsoft Learn pages for this topic. */
  references: readonly Reference[];
}

export interface CategoryEvaluation {
  category: CategoryId;
  name: string;
  score: number;
  maximumScore: number;
  /** 0–100, rounded to a whole number. */
  percentage: number;
  /** Band from the score alone. */
  numericStatus: HealthStatus;
  /** Band after the caps for critical findings and unverified foundational questions. */
  status: HealthStatus;
  /** True when a cap lowered `status` below `numericStatus`. Critical findings are the reason if there are any. */
  capped: boolean;
  criticalCount: number;
  warningCount: number;
  healthyCount: number;
  /** Questions in this category marked not applicable. */
  notApplicableCount: number;
  /** Questions in this category answered "Not sure". */
  notSureCount: number;
  /** "Not sure" answers here to questions that could raise a critical finding. */
  unverifiedFoundationalCount: number;
  /** False when no question here has a score. The category then has no meaningful score or status. */
  assessed: boolean;
}

export interface AssessmentEvaluation {
  overallScore: number;
  maximumScore: number;
  numericStatus: HealthStatus;
  overallStatus: HealthStatus;
  ratingCapped: boolean;
  criticalCount: number;
  warningCount: number;
  healthyCount: number;
  categories: CategoryEvaluation[];
  /** Sorted critical → warning → healthy, then by category and question order. Not-applicable and not-sure questions have none. */
  findings: FindingResult[];
  /** Ids of questions marked not applicable, in display order. */
  notApplicable: string[];
  /** Ids of questions answered "Not sure", foundational questions first, then in display order. */
  notSure: string[];
  /** How many of `notSure` could raise a critical finding. Any caps the rating at "Needs Attention". */
  unverifiedFoundationalCount: number;
  /** The complete, validated answers this result was scored from. */
  answers: Record<string, Answer>;
}
