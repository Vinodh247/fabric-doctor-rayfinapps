import {
  ANSWER_SCORES,
  EMPTY_SCOPE,
  NOT_APPLICABLE,
  NOT_SURE,
  QUESTIONS,
  evaluateAssessment,
  isEvidenceKind,
  normalizeScope,
  type AssessmentEvidence,
  toFindingFields,
  type AssessmentScope,
  type AnswerScore,
  type AssessmentAnswers,
  type AssessmentEvaluation,
  type AssessmentRecord,
  type CategoryResultRecord,
  type FindingRecord,
  type HealthStatus,
  type UniversalAppSchema,
} from '@rayfin-app/shared';
import type { RayfinClient } from '@microsoft/rayfin-client';

/**
 * Persistence for completed assessments through Rayfin Data.
 *
 * A saved assessment is one Assessment row, one CategoryResult per category
 * and one Finding per question. Every row is stamped with the signed-in user's
 * id in `owner_id`; the entities' `@role` policy restricts reads and writes to
 * that owner on the server.
 *
 * The Data API has no transactions or bulk writes, so saves and deletes run
 * row by row and clean up after themselves on failure.
 */

export type DataClient = Pick<RayfinClient<UniversalAppSchema>, 'auth' | 'data'>;

export interface AssessmentSummary {
  id: string;
  overallScore: number;
  overallStatus: HealthStatus;
  completedAt: Date;
  criticalCount: number;
  warningCount: number;
  healthyCount: number;
  scope: AssessmentScope;
}

export interface AssessmentPage {
  items: AssessmentSummary[];
  hasNextPage: boolean;
  endCursor: string | null;
}

export interface LoadedAssessment {
  id: string;
  result: AssessmentEvaluation;
  completedAt: Date;
  /** Saved answers re-scored by the current rules. True when that changed the saved score or rating. */
  rescored: boolean;
  savedScore: number;
  savedStatus: string;
  scope: AssessmentScope;
  /** Email of the account that ran the assessment. */
  assessedBy: string;
  /** Present when answers were pre-filled from an imported FAR review. */
  evidence?: AssessmentEvidence;
}

export class NotSignedInError extends Error {
  constructor() {
    super('You need to be signed in to save or view assessments.');
    this.name = 'NotSignedInError';
  }
}

export const PAGE_SIZE = 10;

/** Stored `answerScore` for a question marked not applicable. */
export const NOT_APPLICABLE_SCORE = -1;
export const NOT_APPLICABLE_SEVERITY = 'not-applicable';
/** Stored `answerScore` for a question answered "Not sure". */
export const NOT_SURE_SCORE = -2;
export const NOT_SURE_SEVERITY = 'not-sure';
/** Stored status of a category in which no answer could be scored. */
export const NOT_VERIFIED_STATUS = 'Not verified';
const WRITE_CONCURRENCY = 6;

export interface AssessmentRows {
  assessment: AssessmentRecord;
  categories: CategoryResultRecord[];
  findings: FindingRecord[];
}

interface WrittenRow {
  entity: 'Finding' | 'CategoryResult';
  id: string;
}

/** Builds every row for a completed assessment. Pure, so it can be tested without a backend. */
export function buildAssessmentRows(
  result: AssessmentEvaluation,
  completedAt: Date,
  owner: { id: string; name: string },
  newId: () => string = () => crypto.randomUUID(),
  scope: AssessmentScope = EMPTY_SCOPE,
  evidence?: AssessmentEvidence,
): AssessmentRows {
  const assessmentId = newId();
  const evidenceFor = (questionId: string) => {
    const note = evidence?.notes[questionId];
    return note ? { evidenceKind: note.kind, evidenceNote: note.summary } : {};
  };
  const clean = normalizeScope(scope);
  // Empty scope fields are left out so they read back as null, like assessments saved before scope existed.
  const scopeFields = Object.fromEntries(Object.entries(clean).filter(([, value]) => value !== '')) as Partial<AssessmentScope>;
  return {
    assessment: {
      id: assessmentId,
      userName: owner.name.slice(0, 200),
      overallScore: result.overallScore,
      overallStatus: result.overallStatus,
      completedAt,
      criticalCount: result.criticalCount,
      warningCount: result.warningCount,
      healthyCount: result.healthyCount,
      ...scopeFields,
      ...(evidence ? { source: 'far', farReviewedAt: evidence.farReviewedAt.slice(0, 40) } : {}),
      owner_id: owner.id,
    },
    categories: result.categories.map((category) => ({
      id: newId(),
      assessmentId,
      category: category.category,
      score: category.score,
      maximumScore: category.maximumScore,
      status: category.assessed ? category.status : NOT_VERIFIED_STATUS,
      owner_id: owner.id,
    })),
    findings: [
      ...result.findings.map((finding) => ({
        id: newId(),
        assessmentId,
        questionId: finding.questionId,
        answerScore: finding.answerScore,
        ...toFindingFields(finding),
        ...evidenceFor(finding.questionId),
        owner_id: owner.id,
      })),
      // Not-applicable answers have no finding, but are stored so the assessment rebuilds exactly.
      ...QUESTIONS.filter((q) => result.notApplicable.includes(q.id)).map((q) => ({
        id: newId(),
        assessmentId,
        questionId: q.id,
        answerScore: NOT_APPLICABLE_SCORE,
        category: q.category,
        severity: NOT_APPLICABLE_SEVERITY,
        title: `Not applicable: ${q.control.title}`.slice(0, 200),
        description: q.notApplicable?.label ?? '',
        recommendation: '',
        ...evidenceFor(q.id),
        owner_id: owner.id,
      })),
      // "Not sure" answers are stored the same way.
      ...QUESTIONS.filter((q) => result.notSure.includes(q.id)).map((q) => ({
        id: newId(),
        assessmentId,
        questionId: q.id,
        answerScore: NOT_SURE_SCORE,
        category: q.category,
        severity: NOT_SURE_SEVERITY,
        title: `Not verified: ${q.control.title}`.slice(0, 200),
        description: q.prompt,
        recommendation: '',
        ...evidenceFor(q.id),
        owner_id: owner.id,
      })),
    ],
  };
}

/** Recovers the original answers from saved finding rows (one per question). */
export function answersFromFindings(rows: Pick<FindingRecord, 'questionId' | 'answerScore'>[]): AssessmentAnswers {
  const answers: AssessmentAnswers = {};
  for (const row of rows) {
    if ((ANSWER_SCORES as readonly number[]).includes(row.answerScore)) {
      answers[row.questionId] = row.answerScore as AnswerScore;
    } else if (row.answerScore === NOT_APPLICABLE_SCORE) {
      answers[row.questionId] = NOT_APPLICABLE;
    } else if (row.answerScore === NOT_SURE_SCORE) {
      answers[row.questionId] = NOT_SURE;
    }
  }
  return answers;
}

function currentOwner(client: DataClient): { id: string; name: string } {
  const session = client.auth.getSession();
  if (!session.isAuthenticated || session.isAnonymous || !session.user?.id) {
    throw new NotSignedInError();
  }
  return { id: session.user.id, name: session.user.email ?? '' };
}

/** Runs async tasks with bounded concurrency and reports every outcome. */
async function settleLimited<T>(tasks: (() => Promise<T>)[], limit = WRITE_CONCURRENCY): Promise<PromiseSettledResult<T>[]> {
  const results: PromiseSettledResult<T>[] = new Array(tasks.length);
  let next = 0;
  async function worker() {
    while (next < tasks.length) {
      const index = next++;
      try {
        results[index] = { status: 'fulfilled', value: await tasks[index]() };
      } catch (reason) {
        results[index] = { status: 'rejected', reason };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  return results;
}

/** Saves a completed assessment and returns its id. Removes partial writes if any row fails. */
export async function saveAssessment(
  client: DataClient,
  result: AssessmentEvaluation,
  completedAt: Date,
  scope: AssessmentScope = EMPTY_SCOPE,
  evidence?: AssessmentEvidence,
): Promise<string> {
  const rows = buildAssessmentRows(result, completedAt, currentOwner(client), undefined, scope, evidence);
  await client.data.Assessment.create(rows.assessment);

  const childWrites: (() => Promise<WrittenRow>)[] = [
    ...rows.categories.map((row) => async (): Promise<WrittenRow> => {
      await client.data.CategoryResult.create(row);
      return { entity: 'CategoryResult', id: row.id };
    }),
    ...rows.findings.map((row) => async (): Promise<WrittenRow> => {
      await client.data.Finding.create(row);
      return { entity: 'Finding', id: row.id };
    }),
  ];
  const outcomes = await settleLimited(childWrites);
  const failure = outcomes.find((o): o is PromiseRejectedResult => o.status === 'rejected');
  if (!failure) {
    return rows.assessment.id;
  }

  // Best-effort rollback so a half-saved assessment never shows up in history.
  const written = outcomes.flatMap((o) => (o.status === 'fulfilled' ? [o.value] : []));
  await settleLimited<unknown>(
    written.map(({ entity, id }) => () =>
      entity === 'Finding' ? client.data.Finding.delete({ id }) : client.data.CategoryResult.delete({ id }),
    ),
  );
  await client.data.Assessment.delete({ id: rows.assessment.id }).catch(() => undefined);
  throw failure.reason;
}

export class InvalidSavedDateError extends Error {
  constructor() {
    super('This saved assessment has an unreadable completion date.');
    this.name = 'InvalidSavedDateError';
  }
}

/** The Data API may return dates as Date objects or ISO strings. Rejects anything unreadable. */
function toDate(value: Date | string | null | undefined): Date {
  const date = value instanceof Date ? value : new Date(value ?? Number.NaN);
  if (Number.isNaN(date.getTime())) {
    throw new InvalidSavedDateError();
  }
  return date;
}

const SCOPE_FIELDS = ['organization', 'tenant', 'workspaces', 'capacity', 'environment'] as const;

/** Reads scope fields from a saved row; missing fields (older assessments) become empty. */
function scopeFrom(row: Partial<Record<(typeof SCOPE_FIELDS)[number], string | null>>): AssessmentScope {
  return normalizeScope(row);
}

/** One page of the signed-in user's assessments, newest first. */
export async function listAssessments(client: DataClient, after?: string | null): Promise<AssessmentPage> {
  currentOwner(client);
  let query = client.data.Assessment.select([
    'id',
    'overallScore',
    'overallStatus',
    'completedAt',
    'criticalCount',
    'warningCount',
    'healthyCount',
    ...SCOPE_FIELDS,
  ])
    .orderBy({ completedAt: 'desc' })
    .first(PAGE_SIZE);
  if (after) {
    query = query.after(after);
  }
  const page = await query.executePaginated();
  return {
    items: page.items.map((row) => ({
      id: row.id,
      overallScore: row.overallScore,
      overallStatus: row.overallStatus as HealthStatus,
      completedAt: toDate(row.completedAt),
      criticalCount: row.criticalCount,
      warningCount: row.warningCount,
      healthyCount: row.healthyCount,
      scope: scopeFrom(row),
    })),
    hasNextPage: page.hasNextPage,
    endCursor: page.endCursor ?? null,
  };
}

async function findingRows(client: DataClient, assessmentId: string) {
  // Bounded: one finding per question (18), well under one page.
  return client.data.Finding.select(['id', 'questionId', 'answerScore', 'evidenceKind', 'evidenceNote'])
    .where({ assessmentId: { eq: assessmentId } })
    .first(100)
    .execute();
}

/** Loads a saved assessment and rebuilds its full result from the saved answers. */
export async function loadAssessment(client: DataClient, id: string): Promise<LoadedAssessment> {
  currentOwner(client);
  // Select fields explicitly: the client's findById() returns only the primary key.
  const [assessment] = await client.data.Assessment.select(['id', 'overallScore', 'overallStatus', 'completedAt', 'userName', 'source', 'farReviewedAt', ...SCOPE_FIELDS])
    .where({ id: { eq: id } })
    .first(1)
    .execute();
  if (!assessment) {
    throw new Error('This assessment no longer exists.');
  }
  const rows = await findingRows(client, id);
  const answers = answersFromFindings(rows);
  const notes: AssessmentEvidence['notes'] = {};
  for (const row of rows) {
    if (isEvidenceKind(row.evidenceKind)) notes[row.questionId] = { kind: row.evidenceKind, summary: row.evidenceNote ?? '' };
  }
  const result = evaluateAssessment(answers);
  return {
    id,
    result,
    completedAt: toDate(assessment.completedAt),
    rescored: result.overallScore !== assessment.overallScore || result.overallStatus !== assessment.overallStatus,
    savedScore: assessment.overallScore,
    savedStatus: assessment.overallStatus,
    scope: scopeFrom(assessment),
    assessedBy: assessment.userName ?? '',
    ...(assessment.source === 'far' ? { evidence: { farReviewedAt: assessment.farReviewedAt ?? '', notes } } : {}),
  };
}

/** Deletes an assessment and its child rows. Children go first so a failure leaves it retryable. */
export async function deleteAssessment(client: DataClient, id: string): Promise<void> {
  currentOwner(client);
  const [findings, categories] = await Promise.all([
    findingRows(client, id),
    client.data.CategoryResult.select(['id']).where({ assessmentId: { eq: id } }).first(100).execute(),
  ]);
  const outcomes = await settleLimited<unknown>([
    ...findings.map((row) => () => client.data.Finding.delete({ id: row.id })),
    ...categories.map((row) => () => client.data.CategoryResult.delete({ id: row.id })),
  ]);
  const failure = outcomes.find((o): o is PromiseRejectedResult => o.status === 'rejected');
  if (failure) {
    throw failure.reason;
  }
  await client.data.Assessment.delete({ id });
}
