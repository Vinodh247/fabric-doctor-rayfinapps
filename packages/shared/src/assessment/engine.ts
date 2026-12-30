import { CATEGORIES } from './categories.js';
import { QUESTIONS } from './questions.js';
import {
  MAX_ANSWER_SCORE,
  NOT_APPLICABLE,
  NOT_SURE,
  type Answer,
  type AnswerScore,
  type AssessmentAnswers,
  type AssessmentEvaluation,
  type CategoryEvaluation,
  type FindingResult,
  type HealthStatus,
  type Question,
  type Severity,
} from './types.js';

/** Health bands, best first. A score belongs to the first band whose minimum it meets. */
export const HEALTH_BANDS: readonly { status: HealthStatus; minimum: number }[] = [
  { status: 'Excellent', minimum: 85 },
  { status: 'Healthy', minimum: 70 },
  { status: 'Needs Attention', minimum: 50 },
  { status: 'High Risk', minimum: 30 },
  { status: 'Critical', minimum: 0 },
];

/**
 * Critical findings cap the health rating regardless of the numeric score.
 * Rules are checked in order; the first one whose threshold is met applies.
 */
export const CRITICAL_OVERRIDES: readonly { minimumCriticalFindings: number; cap: HealthStatus }[] = [
  { minimumCriticalFindings: 3, cap: 'High Risk' },
  { minimumCriticalFindings: 1, cap: 'Needs Attention' },
];

/**
 * Best rating possible while a foundational question (one that could raise a critical finding) is
 * answered "Not sure". Same as the cap for one or two critical findings. It does not get stricter with
 * more unverified answers, because an unknown is not a confirmed gap.
 */
export const UNVERIFIED_CAP: HealthStatus = 'Needs Attention';

export const STATUS_RANK: Record<HealthStatus, number> = {
  Critical: 0,
  'High Risk': 1,
  'Needs Attention': 2,
  Healthy: 3,
  Excellent: 4,
};

const SEVERITY_RANK: Record<Severity, number> = {
  critical: 0,
  warning: 1,
  healthy: 2,
};

/** Health band for a score out of `maximum` (default 100). */
export function statusForScore(score: number, maximum = 100): HealthStatus {
  const percentage = maximum > 0 ? (score / maximum) * 100 : 0;
  const band = HEALTH_BANDS.find((b) => percentage >= b.minimum);
  return band ? band.status : 'Critical';
}

/** Applies the critical-finding cap to a status, returning the worse of the two. */
export function applyCriticalOverride(status: HealthStatus, criticalCount: number): HealthStatus {
  const rule = CRITICAL_OVERRIDES.find((r) => criticalCount >= r.minimumCriticalFindings);
  if (!rule) {
    return status;
  }
  return STATUS_RANK[rule.cap] < STATUS_RANK[status] ? rule.cap : status;
}

/** Applies both caps: critical findings, then foundational questions that are not verified. */
export function capStatus(status: HealthStatus, criticalCount: number, unverifiedFoundationalCount: number): HealthStatus {
  const capped = applyCriticalOverride(status, criticalCount);
  return unverifiedFoundationalCount > 0 && STATUS_RANK[UNVERIFIED_CAP] < STATUS_RANK[capped] ? UNVERIFIED_CAP : capped;
}

/** Severity raised by an answer to a question. */
export function severityForAnswer(question: Question, score: AnswerScore): Severity {
  if (score >= 3) {
    return 'healthy';
  }
  if (score === 0 && question.zeroIsCritical) {
    return 'critical';
  }
  return 'warning';
}

export function isAnswerScore(value: unknown): value is AnswerScore {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_ANSWER_SCORE;
}

/** True when the value is a valid answer for this question ("not applicable" only where allowed). */
export function isValidAnswer(question: Question, value: unknown): value is Answer {
  return isAnswerScore(value) || value === NOT_SURE || (value === NOT_APPLICABLE && question.notApplicable !== undefined);
}

/** Ids of questions that have no valid answer yet, in display order. */
export function getUnansweredQuestions(answers: AssessmentAnswers): string[] {
  return QUESTIONS.filter((q) => !isValidAnswer(q, answers[q.id])).map((q) => q.id);
}

/** True when at least one answer can be scored. Without one there is nothing to rate. */
export function hasScoredAnswer(answers: AssessmentAnswers): boolean {
  return QUESTIONS.some((q) => isAnswerScore(answers[q.id]));
}

function buildFinding(question: Question, score: AnswerScore): FindingResult {
  const severity = severityForAnswer(question, score);
  if (severity === 'healthy') {
    return {
      questionId: question.id,
      category: question.category,
      severity,
      answerScore: score,
      title: question.control.title,
      detail: question.control.description,
      whyItMatters: '',
      recommendation: '',
      references: question.references,
    };
  }
  return {
    questionId: question.id,
    category: question.category,
    severity,
    answerScore: score,
    title: question.issue.title,
    detail: question.issue.problem,
    whyItMatters: question.issue.whyItMatters,
    recommendation: question.issue.recommendation,
    references: question.references,
  };
}

function countBySeverity(findings: readonly FindingResult[], severity: Severity): number {
  return findings.filter((f) => f.severity === severity).length;
}

/**
 * Scores a completed assessment.
 *
 * Each category score is the share of available answer points earned, scaled to
 * the category's maximum and rounded. The overall score is the sum of the
 * rounded category scores, so the numbers shown on screen always add up.
 * "Not sure" answers are left out and reported in `notSure`. A category with
 * no scored answer is not assessed, and the overall score is scaled over the rest.
 *
 * @throws if any question is unanswered or invalid, or if no answer can be scored.
 */
export function evaluateAssessment(answers: AssessmentAnswers): AssessmentEvaluation {
  const unanswered = getUnansweredQuestions(answers);
  if (unanswered.length > 0) {
    throw new Error(`Assessment is incomplete. Unanswered questions: ${unanswered.join(', ')}`);
  }

  if (!hasScoredAnswer(answers)) {
    throw new Error('Assessment has no scored answers.');
  }

  const questionOrder = new Map(QUESTIONS.map((q, index) => [q.id, index]));
  const categoryOrder = new Map(CATEGORIES.map((c, index) => [c.id, index]));

  const complete = Object.fromEntries(QUESTIONS.map((q) => [q.id, answers[q.id] as Answer]));
  const scored = QUESTIONS.filter((q) => isAnswerScore(complete[q.id]));
  const findings = scored.map((q) => buildFinding(q, complete[q.id] as AnswerScore));

  const categories: CategoryEvaluation[] = CATEGORIES.map((category) => {
    const questions = QUESTIONS.filter((q) => q.category === category.id);
    const scoredHere = questions.filter((q) => isAnswerScore(complete[q.id]));
    const earned = scoredHere.reduce((sum, q) => sum + (complete[q.id] as AnswerScore), 0);
    const available = scoredHere.length * MAX_ANSWER_SCORE;
    // Not-applicable and not-sure questions are excluded: the category is scored on the rest.
    const assessed = available > 0;
    const score = assessed ? Math.round((earned / available) * category.maximumScore) : 0;
    const categoryFindings = findings.filter((f) => f.category === category.id);
    const criticalCount = countBySeverity(categoryFindings, 'critical');
    const numericStatus = statusForScore(score, category.maximumScore);
    const unverifiedFoundationalCount = questions.filter((q) => q.zeroIsCritical && complete[q.id] === NOT_SURE).length;
    const status = capStatus(numericStatus, criticalCount, unverifiedFoundationalCount);

    return {
      category: category.id,
      name: category.name,
      score,
      maximumScore: category.maximumScore,
      percentage: Math.round((score / category.maximumScore) * 100),
      numericStatus,
      status,
      capped: status !== numericStatus,
      criticalCount,
      warningCount: countBySeverity(categoryFindings, 'warning'),
      healthyCount: countBySeverity(categoryFindings, 'healthy'),
      notApplicableCount: questions.filter((q) => complete[q.id] === NOT_APPLICABLE).length,
      notSureCount: questions.filter((q) => complete[q.id] === NOT_SURE).length,
      unverifiedFoundationalCount,
      assessed,
    };
  });

  const maximumScore = CATEGORIES.reduce((sum, c) => sum + c.maximumScore, 0);
  const assessedCategories = categories.filter((c) => c.assessed);
  const assessedMaximum = assessedCategories.reduce((sum, c) => sum + c.maximumScore, 0);
  const earnedScore = assessedCategories.reduce((sum, c) => sum + c.score, 0);
  const overallScore = Math.round((earnedScore / assessedMaximum) * maximumScore);
  const criticalCount = countBySeverity(findings, 'critical');
  const numericStatus = statusForScore(overallScore, maximumScore);
  const unverifiedFoundationalCount = categories.reduce((sum, c) => sum + c.unverifiedFoundationalCount, 0);
  const overallStatus = capStatus(numericStatus, criticalCount, unverifiedFoundationalCount);

  const sortedFindings = [...findings].sort(
    (a, b) =>
      SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
      (categoryOrder.get(a.category) ?? 0) - (categoryOrder.get(b.category) ?? 0) ||
      (questionOrder.get(a.questionId) ?? 0) - (questionOrder.get(b.questionId) ?? 0),
  );

  return {
    overallScore,
    maximumScore,
    numericStatus,
    overallStatus,
    ratingCapped: overallStatus !== numericStatus,
    criticalCount,
    warningCount: countBySeverity(findings, 'warning'),
    healthyCount: countBySeverity(findings, 'healthy'),
    categories,
    findings: sortedFindings,
    notApplicable: QUESTIONS.filter((q) => complete[q.id] === NOT_APPLICABLE).map((q) => q.id),
    notSure: QUESTIONS.filter((q) => complete[q.id] === NOT_SURE)
      .sort((a, b) => Number(b.zeroIsCritical) - Number(a.zeroIsCritical))
      .map((q) => q.id),
    unverifiedFoundationalCount,
    answers: complete,
  };
}

/**
 * Maps a finding to the persisted `Finding` entity's text fields. The entity
 * stores a single description, so "why it matters" is appended to the problem.
 */
export function toFindingFields(finding: FindingResult): {
  category: string;
  severity: Severity;
  title: string;
  description: string;
  recommendation: string;
} {
  const description = finding.whyItMatters
    ? `${finding.detail}\n\nWhy it matters: ${finding.whyItMatters}`
    : finding.detail;
  return {
    category: finding.category,
    severity: finding.severity,
    title: finding.title,
    description,
    recommendation: finding.recommendation,
  };
}
