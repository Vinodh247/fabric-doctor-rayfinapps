/**
 * Evidence mode: turns a Fabric Architecture Review (FAR) run into pre-filled answers.
 *
 * FAR (github.com/microsoft/fabric-architecture-review) reads the tenant and writes
 * `findings.json`. Its optional `raw/workspace_inventory.json` adds item and principal
 * counts. Both are parsed here in memory; only counts and the per-question evidence
 * leave this module. Names, emails and object IDs of people are never kept.
 *
 * Field semantics were checked against a real FAR v2026.12.0 run
 * (docs/far-integration-mapping.md, section 6).
 */

import { explainFarReason, MODELS_UNREAD, NOTEBOOKS_UNREAD } from './far-reasons.js';
import { explainFarScope, isFarInventory, isSameFarRun, type FarScopeReport } from './far-scope.js';
import { QUESTIONS } from './questions.js';
import { NOT_APPLICABLE, type AnswerScore } from './types.js';
import type { AssessmentScope, ScopeEnvironment } from './scope.js';

export type FarStatus = 'pass' | 'fail' | 'info' | 'not_applicable' | 'unknown' | 'missing_evidence';
export type FarEnvironment = 'production' | 'nonproduction' | 'unknown';

export interface FarFinding {
  rule_id: string;
  dimension: string;
  severity: string;
  rule_kind: 'control' | 'signal' | 'coverage';
  status: FarStatus;
  scored: boolean;
  title: string;
  recommendation: string;
  microsoft_learn_url: string;
  evidence: Record<string, unknown>;
  profile_id: string;
  profile_sha256: string;
  configuration_captured_at_utc: string;
}

export interface FarWorkspace {
  id: string;
  name: string;
  environment: FarEnvironment;
  capacityId?: string;
}

export interface FarCapacity {
  id: string;
  name: string;
  sku: string;
  state: string;
}

/** Counts only, per workspace. Built from FAR's inventory file; identities are discarded. */
export interface FarInventory {
  complete: boolean;
  workspaces: Record<string, { itemTypes: Record<string, number>; users: number; groups: number; apps: number }>;
}

export interface FarReview {
  profileId: string;
  profileSha256: string;
  /** When FAR captured its configuration (ISO 8601), i.e. when the review ran. */
  capturedAt: string;
  findings: FarFinding[];
  workspaces: FarWorkspace[];
  capacities: FarCapacity[];
  inventory?: FarInventory;
}

/** FAR profiles whose field semantics this mapping was validated against. */
export const SUPPORTED_FAR_PROFILES = ['far-architecture-v1'] as const;

/**
 * `no-workspaces`: FAR ran but every requested workspace was missing or excluded, so nothing was reviewed.
 * `listing-failed`: FAR could not list the tenant's workspaces.
 */
export type FarImportErrorCode = 'invalid' | 'no-workspaces' | 'listing-failed';

export class FarImportError extends Error {
  readonly code: FarImportErrorCode;

  constructor(message: string, code: FarImportErrorCode = 'invalid') {
    super(message);
    this.name = 'FarImportError';
    this.code = code;
  }
}

const STATUSES: readonly FarStatus[] = ['pass', 'fail', 'info', 'not_applicable', 'unknown', 'missing_evidence'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function num(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function toFinding(raw: unknown): FarFinding | null {
  if (!isRecord(raw) || typeof raw.rule_id !== 'string' || !STATUSES.includes(raw.status as FarStatus)) return null;
  const kind = raw.rule_kind === 'control' || raw.rule_kind === 'signal' || raw.rule_kind === 'coverage' ? raw.rule_kind : 'signal';
  return {
    rule_id: raw.rule_id,
    dimension: str(raw.dimension),
    severity: str(raw.severity),
    rule_kind: kind,
    status: raw.status as FarStatus,
    scored: raw.scored === true,
    title: str(raw.title),
    recommendation: str(raw.recommendation),
    microsoft_learn_url: str(raw.microsoft_learn_url),
    evidence: isRecord(raw.evidence) ? raw.evidence : {},
    profile_id: str(raw.profile_id),
    profile_sha256: str(raw.profile_sha256),
    configuration_captured_at_utc: str(raw.configuration_captured_at_utc),
  };
}

function toEnvironment(value: unknown): FarEnvironment {
  return value === 'production' || value === 'nonproduction' ? value : 'unknown';
}

/**
 * Parses FAR's `findings.json`. Throws {@link FarImportError} with a user-facing message
 * when the file is not a FAR findings file or comes from an unsupported profile.
 */
export function parseFarFindings(json: unknown): FarReview {
  if (!Array.isArray(json)) {
    throw new FarImportError('This is not a FAR findings file. Choose findings.json from the FAR output folder.');
  }
  const findings = json.map(toFinding);
  if (findings.length === 0 || findings.some((f) => f === null)) {
    throw new FarImportError('This file does not contain FAR findings. Choose findings.json from the FAR output folder.');
  }
  const valid = findings as FarFinding[];
  const profileId = valid[0].profile_id;
  if (!(SUPPORTED_FAR_PROFILES as readonly string[]).includes(profileId)) {
    throw new FarImportError(
      `This FAR review uses profile "${profileId || 'unknown'}". Fabric Doctor supports ${SUPPORTED_FAR_PROFILES.join(', ')}.`,
    );
  }
  if (valid.some((f) => f.profile_sha256 !== valid[0].profile_sha256)) {
    throw new FarImportError('This file mixes findings from different FAR reviews. Import one review at a time.');
  }

  const workspaces = new Map<string, FarWorkspace>();
  const capacities = new Map<string, FarCapacity>();
  for (const finding of valid) {
    const e = finding.evidence;
    const id = str(e.workspace_id);
    if (id && !workspaces.has(id)) {
      workspaces.set(id, { id, name: str(e.workspace_name) || id, environment: toEnvironment(e.declared_environment) });
    }
    if (e.scope === 'capacity' && str(e.capacity_id)) {
      const capacityId = str(e.capacity_id);
      // Capacity findings carry different fields (only OPS-008 has the state), so merge them.
      const known = capacities.get(capacityId) ?? { id: capacityId, name: '', sku: '', state: '' };
      capacities.set(capacityId, {
        id: capacityId,
        name: known.name || str(e.capacity_name),
        sku: known.sku || str(e.capacity_sku),
        state: known.state || str(e.capacity_state),
      });
      for (const affected of Array.isArray(e.affected_workspaces) ? e.affected_workspaces : []) {
        const wsId = isRecord(affected) ? str(affected.workspace_id) : '';
        const ws = workspaces.get(wsId);
        if (ws) ws.capacityId = capacityId;
        else if (wsId) workspaces.set(wsId, { id: wsId, name: str((affected as Record<string, unknown>).workspace_name) || wsId, environment: 'unknown', capacityId });
      }
    }
  }
  // A workspace seen first through a capacity finding takes its name and environment from its own findings.
  for (const finding of valid) {
    const ws = workspaces.get(str(finding.evidence.workspace_id));
    if (!ws) continue;
    if (ws.environment === 'unknown') ws.environment = toEnvironment(finding.evidence.declared_environment);
    if (ws.name === ws.id && str(finding.evidence.workspace_name)) ws.name = str(finding.evidence.workspace_name);
  }

  // FAR completes normally and still writes one finding per rule when no workspace is in scope.
  if (workspaces.size === 0) {
    if (valid.some((f) => f.evidence.reason === 'Workspace discovery evidence is unavailable.')) {
      throw new FarImportError(
        'FAR could not list the workspaces in this tenant, so this review has no evidence to import. Check the errors in the collect step, then rerun FAR.',
        'listing-failed',
      );
    }
    throw new FarImportError('FAR reviewed 0 workspaces, so this review has no evidence to import.', 'no-workspaces');
  }

  return {
    profileId,
    profileSha256: valid[0].profile_sha256,
    capturedAt: valid[0].configuration_captured_at_utc,
    findings: valid,
    workspaces: [...workspaces.values()],
    capacities: [...capacities.values()],
  };
}

/**
 * Reduces FAR's `raw/workspace_inventory.json` to counts per workspace in the review.
 * Display names, emails and identifiers of principals are read only to count them.
 */
export function parseFarInventory(json: unknown, review: FarReview): FarInventory {
  if (!isRecord(json) || !Array.isArray(json.workspaces)) {
    throw new FarImportError('This is not a FAR workspace inventory. Choose raw/workspace_inventory.json from the FAR output folder.');
  }
  const inScope = new Set(review.workspaces.map((w) => w.id));
  const workspaces: FarInventory['workspaces'] = {};
  let complete = json.collectionComplete === true;
  for (const raw of json.workspaces) {
    if (!isRecord(raw) || !inScope.has(str(raw.id))) continue;
    if (raw.itemsCollectionStatus !== 'collected' || raw.usersCollectionStatus !== 'collected') complete = false;
    const itemTypes: Record<string, number> = {};
    for (const item of Array.isArray(raw.items) ? raw.items : []) {
      const type = isRecord(item) ? str(item.type) : '';
      if (type) itemTypes[type] = (itemTypes[type] ?? 0) + 1;
    }
    let users = 0;
    let groups = 0;
    let apps = 0;
    for (const principal of Array.isArray(raw.users) ? raw.users : []) {
      const type = isRecord(principal) ? str(principal.principalType) : '';
      if (type === 'User') users++;
      else if (type === 'Group') groups++;
      else if (type === 'App') apps++;
    }
    workspaces[str(raw.id)] = { itemTypes, users, groups, apps };
  }
  // An empty inventory proves nothing about the estate, so it never counts as complete.
  if (inScope.size === 0 || Object.keys(workspaces).length !== inScope.size) complete = false;
  return { complete, workspaces };
}

/** The result of reading the uploaded files: a usable review or an error, plus what FAR did and did not cover. */
export type FarReadResult =
  | { review: FarReview; error?: undefined; scope?: FarScopeReport }
  | { review?: undefined; error: FarImportError; scope?: FarScopeReport };

/** Reads both files together, so that problems with one can be explained by the other. */
export function readFarReview(findings: unknown, inventory?: unknown): FarReadResult {
  const fail = (message: string): FarReadResult => ({ error: new FarImportError(message) });
  let review: FarReview | undefined;
  let error: FarImportError | undefined;
  try {
    review = parseFarFindings(findings);
  } catch (cause) {
    error = cause instanceof FarImportError ? cause : new FarImportError('These files could not be read as a FAR review.');
    if (error.code === 'invalid') return { error };
  }

  let scope: FarScopeReport | undefined;
  if (inventory !== undefined) {
    if (!isFarInventory(inventory)) {
      return fail('This is not a FAR workspace inventory. Choose raw/workspace_inventory.json from the FAR output folder.');
    }
    if (!isSameFarRun(findings, inventory)) {
      return fail(
        'These two files come from different FAR runs. Choose findings.json and raw/workspace_inventory.json from the same output folder. If you reran collect, run analyze again too.',
      );
    }
    scope = explainFarScope(inventory, review?.workspaces.map((w) => w.id));
  }
  if (!review) return { error: error!, scope };
  if (inventory !== undefined && !scope?.listingError) review.inventory = parseFarInventory(inventory, review);
  return { review, scope };
}

// ---------------------------------------------------------------------------------------
// Mapping
// ---------------------------------------------------------------------------------------

export interface EvidenceSource {
  ruleId: string;
  title: string;
  status: FarStatus;
  workspace?: string;
  /** true = FAR flagged it, false = checked and clear, null = could not be assessed. */
  flagged: boolean | null;
}

export interface QuestionEvidence {
  questionId: string;
  /**
   * verified: FAR evidence sets the answer; bounded: FAR rules some answers out;
   * context: related FAR findings only, the user answers.
   */
  kind: 'verified' | 'bounded' | 'context';
  /** Pre-filled answer, when FAR evidence points to one. */
  suggested?: AnswerScore | typeof NOT_APPLICABLE;
  /** Lowest and highest answers consistent with the evidence. */
  min: AnswerScore;
  max: AnswerScore;
  /** One or two plain sentences explaining what FAR saw. */
  summary: string;
  sources: EvidenceSource[];
  /** Things FAR could not assess that bear on this question. */
  gaps: string[];
}

export interface FarMapping {
  evidence: Record<string, QuestionEvidence>;
  scope: Pick<AssessmentScope, 'workspaces' | 'capacity' | 'environment'>;
  /** Scored FAR controls, for the import summary. */
  controls: { pass: number; fail: number; notAssessed: number };
  /** Workspaces on a paused or inactive capacity, whose item contents FAR could not read. */
  pausedWorkspaces: string[];
}

const UNASSESSED: readonly FarStatus[] = ['unknown', 'missing_evidence'];

/** Whether a finding flagged, per the field each FAR rule uses (verified against a real run). */
export function farFlag(finding: FarFinding): boolean | null {
  const e = finding.evidence;
  if (UNASSESSED.includes(finding.status)) return null;
  if (finding.rule_kind === 'control') return finding.status === 'fail' ? true : finding.status === 'pass' ? false : null;
  if (e.heuristic === true) {
    if (e.coverage_status === 'partial') return null;
    return (num(e.pattern_hit_count) ?? 0) > 0;
  }
  if (finding.rule_id === 'SEC-026' && (num(e.unverified_count) ?? 0) > 0) return null;
  if (finding.rule_id === 'ARCH-008') return (num(e.item_count) ?? 0) > (num(e.review_above) ?? Infinity);
  if (finding.rule_id === 'SEC-009') return (num(e.direct_principal_count) ?? 0) > (num(e.review_above) ?? Infinity);
  if (finding.rule_id === 'SEC-013') return e.enabled === false;
  if (typeof e.review_recommended === 'boolean') return e.review_recommended;
  return null;
}

const STORAGE_TYPES = ['Lakehouse', 'Warehouse'];
const LOAD_TYPES = ['DataPipeline', 'Notebook', 'Dataflow', 'SparkJobDefinition', 'CopyJob', 'Eventstream'];
const PAUSED_STATES = ['Suspended', 'Paused', 'Inactive'];

function clampScore(value: number): AnswerScore {
  return Math.max(0, Math.min(4, Math.round(value))) as AnswerScore;
}

function percent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

function pausedWorkspaceIds(review: FarReview): Set<string> {
  const paused = new Set(review.capacities.filter((c) => PAUSED_STATES.includes(c.state)).map((c) => c.id));
  return new Set(review.workspaces.filter((w) => w.capacityId && paused.has(w.capacityId)).map((w) => w.id));
}

/** The reason codes of a finding FAR could not assess. Empty when the finding is not a gap in evidence. */
function gapCodes(f: FarFinding): string[] {
  const e = f.evidence;
  const codes = [str(e.reason_code), ...(Array.isArray(e.reason_codes) ? e.reason_codes.map(str) : [])].filter(Boolean);
  if (f.rule_id === 'SEC-026' && (num(e.unverified_count) ?? 0) > 0) return codes.length > 0 ? codes : [MODELS_UNREAD];
  if (e.heuristic === true && e.coverage_status === 'partial') return codes.length > 0 ? codes : [NOTEBOOKS_UNREAD];
  return UNASSESSED.includes(f.status) ? (codes.length > 0 ? codes : ['']) : [];
}

class Mapper {
  private readonly byRule = new Map<string, FarFinding[]>();
  private readonly names = new Map<string, string>();
  private readonly paused: Set<string>;
  readonly evidence: Record<string, QuestionEvidence> = {};

  constructor(review: FarReview) {
    for (const finding of review.findings) {
      const list = this.byRule.get(finding.rule_id) ?? [];
      list.push(finding);
      this.byRule.set(finding.rule_id, list);
    }
    for (const ws of review.workspaces) this.names.set(ws.id, ws.name);
    this.paused = pausedWorkspaceIds(review);
  }

  /** Findings for a rule that were in scope (not "not applicable"). */
  rule(id: string): FarFinding[] {
    return (this.byRule.get(id) ?? []).filter((f) => f.status !== 'not_applicable');
  }

  /** A rule's findings on declared production workspaces only. */
  production(id: string): FarFinding[] {
    return this.rule(id).filter((f) => f.evidence.declared_environment === 'production');
  }

  source(finding: FarFinding): EvidenceSource {
    const wsId = str(finding.evidence.workspace_id);
    return {
      ruleId: finding.rule_id,
      title: finding.title,
      status: finding.status,
      workspace: wsId ? this.names.get(wsId) ?? str(finding.evidence.workspace_name) : str(finding.evidence.capacity_name) || undefined,
      flagged: farFlag(finding),
    };
  }

  /** What FAR could not judge and why: undeclared requirements first, then unreadable evidence per workspace. */
  gapsOf(findings: FarFinding[]): string[] {
    const undeclared = new Set<string>();
    const noEnvironment = new Set<string>();
    const unread = new Map<string, Set<string>>();
    for (const f of findings) {
      if (farFlag(f) !== null) continue;
      const codes = gapCodes(f);
      if (codes.includes('policy_undeclared')) undeclared.add(f.rule_id);
      else if (codes.includes('environment_undeclared')) noEnvironment.add(f.rule_id);
      else {
        for (const code of codes) {
          const { what, fix } = explainFarReason(code, this.paused.has(str(f.evidence.workspace_id)));
          const key = JSON.stringify([this.source(f).workspace ?? 'Tenant', what, fix]);
          unread.set(key, (unread.get(key) ?? new Set()).add(f.rule_id));
        }
      }
    }
    return [
      ...(undeclared.size > 0 ? [`Not declared in FAR, so not checked: ${[...undeclared].join(', ')}`] : []),
      ...(noEnvironment.size > 0
        ? [`Not checked because the workspace is not declared as production or non-production in FAR: ${[...noEnvironment].join(', ')}`]
        : []),
      ...[...unread].map(([key, ids]) => {
        const [where, what, fix] = JSON.parse(key) as [string, string, string];
        return `${where}: ${what} (${[...ids].join(', ')}). ${fix}`;
      }),
    ];
  }

  add(
    questionId: string,
    kind: QuestionEvidence['kind'],
    findings: FarFinding[],
    summary: string,
    bounds: { suggested?: QuestionEvidence['suggested']; min?: number; max?: number } = {},
  ) {
    const min = clampScore(bounds.min ?? 0);
    const max = clampScore(bounds.max ?? 4);
    const suggested = bounds.suggested;
    this.evidence[questionId] = {
      questionId,
      kind,
      ...(suggested !== undefined ? { suggested } : {}),
      min,
      max: Math.max(min, max) as AnswerScore,
      summary,
      sources: findings.map((f) => this.source(f)),
      gaps: this.gapsOf(findings),
    };
  }

  /** Records related findings only. Skipped when FAR has nothing related. */
  context(questionId: string, ruleIds: string[], summary: string) {
    const findings = ruleIds.flatMap((id) => this.rule(id));
    if (findings.length === 0) return;
    this.add(questionId, 'context', findings, summary);
  }
}

function mapPlatform(m: Mapper) {
  // platform-capacity
  {
    const trial = m.production('OPS-006');
    const isolation = m.production('ARCH-006');
    const all = [...trial, ...isolation];
    if (all.length > 0) {
      const onTrial = trial.filter((f) => farFlag(f) === true);
      const shared = isolation.filter((f) => farFlag(f) === true);
      const isolated = isolation.length > 0 && isolation.every((f) => farFlag(f) === false);
      if (onTrial.length > 0) {
        const skus = [...new Set(onTrial.map((f) => str(f.evidence.capacity_sku)).filter(Boolean))].join(', ');
        m.add('platform-capacity', 'verified', all, `Production runs on a Trial, Premium Per User or Embedded capacity${skus ? ` (${skus})` : ''}.`, {
          suggested: 0,
          max: 0,
        });
      } else if (shared.length > 0) {
        m.add('platform-capacity', 'bounded', all, `${plural(shared.length, 'production workspace')} share a capacity with non-production work.`, { max: 2 });
      } else if (isolated) {
        m.add('platform-capacity', 'bounded', all, 'Production is isolated from non-production capacity. Sizing and surge protection are not visible to FAR.', {
          min: 2,
        });
      } else {
        m.add('platform-capacity', 'context', all, 'FAR could not confirm how production capacity is allocated.');
      }
    }
  }

  // platform-workspaces
  {
    const docs = m.rule('ARCH-009');
    const admins = m.rule('GOV-001');
    const all = [...docs, ...admins, ...m.rule('ARCH-017'), ...m.rule('ARCH-008')];
    if (all.length > 0) {
      const undocumented = docs.filter((f) => farFlag(f) === true);
      const singleAdmin = admins.filter((f) => farFlag(f) === true);
      const reasons: string[] = [];
      if (undocumented.length > 0) {
        const ratio = Math.min(...undocumented.map((f) => num(f.evidence.documentation_ratio) ?? 0));
        reasons.push(`as few as ${percent(ratio)} of items have a description`);
      }
      if (singleAdmin.length > 0) reasons.push(`${plural(singleAdmin.length, 'workspace')} ${singleAdmin.length === 1 ? 'has' : 'have'} a single administrator`);
      if (reasons.length > 0) {
        m.add(
          'platform-workspaces',
          'bounded',
          all,
          `Documented ownership and lifecycle (level 4) is not supported: ${reasons.join('; ')}.`,
          { max: 3 },
        );
      } else {
        m.add('platform-workspaces', 'context', all, 'FAR found workspaces documented and with more than one administrator.');
      }
    }
  }

  m.context('platform-data-layers', ['ARCH-014', 'REL-003'], 'FAR does not see data layering. Cross-workspace dependencies are shown for context.');
}

function mapEngineering(m: Mapper) {
  m.context(
    'engineering-ingestion',
    ['ARCH-004', 'ARCH-005', 'ARCH-011', 'ARCH-012', 'ARCH-013'],
    'FAR does not see incremental or CDC logic. Pipeline and notebook hygiene checks are shown for context.',
  );

  const failurePaths = m.rule('REL-002');
  const flagged = failurePaths.filter((f) => farFlag(f) === true);
  if (flagged.length > 0) {
    m.add(
      'engineering-data-quality',
      'bounded',
      failurePaths,
      `${plural(flagged.length, 'workspace')} ${flagged.length === 1 ? 'has' : 'have'} pipelines without failure handling, so automated retries and recovery (level 4) are not in place.`,
      { max: 3 },
    );
  } else if (failurePaths.length > 0) {
    m.add('engineering-data-quality', 'context', failurePaths, 'FAR sees how pipelines handle failure, not how data quality problems are detected.');
  }
}

function mapSecurity(m: Mapper, inventory: FarInventory | undefined) {
  // security-workspace-access
  {
    const broad = m.rule('SEC-009');
    const all = [...broad, ...m.rule('SEC-001'), ...m.rule('SEC-002'), ...m.rule('SEC-017'), ...m.rule('SEC-018')];
    if (all.length > 0) {
      const flagged = broad.filter((f) => farFlag(f) === true);
      const counts = inventory ? Object.values(inventory.workspaces) : [];
      const usersDirect = counts.filter((c) => c.users > 0).length;
      const groupsUsed = counts.filter((c) => c.groups > 0).length;
      if (broad.length > 0 && flagged.length > broad.length / 2) {
        m.add('security-workspace-access', 'bounded', all, `Most workspaces (${flagged.length} of ${broad.length}) have more direct members than the review threshold.`, {
          max: 1,
        });
      } else if (inventory && usersDirect > 0 && groupsUsed === 0) {
        m.add(
          'security-workspace-access',
          'bounded',
          all,
          `Access is granted to individual users in ${plural(usersDirect, 'workspace')}, and no security groups are used.`,
          { max: 2 },
        );
      } else if (flagged.length > 0) {
        m.add('security-workspace-access', 'bounded', all, `${plural(flagged.length, 'workspace')} ${flagged.length === 1 ? 'has' : 'have'} more direct members than the review threshold.`, {
          max: 2,
        });
      } else {
        m.add(
          'security-workspace-access',
          'context',
          all,
          inventory
            ? 'No workspace has broad direct access. Group use and role choice still need your confirmation.'
            : 'No workspace has broad direct access. Import the workspace inventory to see whether groups are used.',
        );
      }
    }
  }

  // security-data-level
  {
    const posture = m.rule('SEC-026');
    const all = [...posture, ...m.production('SEC-020'), ...m.production('SEC-022'), ...m.rule('SEC-024'), ...m.rule('SEC-025')];
    const inspected = posture.filter((f) => farFlag(f) !== null && (num(f.evidence.inspected_model_count) ?? 0) > 0);
    if (inspected.length > 0) {
      const models = inspected.reduce((sum, f) => sum + (num(f.evidence.inspected_model_count) ?? 0), 0);
      const withRls = inspected.reduce((sum, f) => sum + (num(f.evidence.rls_present_count) ?? 0), 0);
      const openLakehouses = m.production('SEC-020').filter((f) => farFlag(f) === true);
      if (withRls === 0) {
        m.add('security-data-level', 'verified', all, `None of the ${plural(models, 'semantic model')} FAR inspected use row-level or object-level security.`, {
          suggested: 0,
          max: 1,
        });
      } else if (withRls < models) {
        m.add('security-data-level', 'verified', all, `${withRls} of ${plural(models, 'semantic model')} inspected use row-level security.`, {
          suggested: 1,
          max: 2,
        });
      } else if (openLakehouses.length > 0) {
        m.add('security-data-level', 'bounded', all, 'Semantic models use row-level security, but production Lakehouses have no OneLake data access roles.', {
          min: 1,
          max: 2,
        });
      } else {
        m.add('security-data-level', 'bounded', all, 'Semantic models use row-level security and production Lakehouses define OneLake data access roles.', {
          min: 2,
        });
      }
    } else if (all.length > 0) {
      m.add('security-data-level', 'context', all, 'FAR could not read any semantic model definitions, so row-level security is not assessed.');
    }
  }

  // security-credentials
  {
    const patterns = m.rule('SEC-011');
    const all = [...patterns, ...m.rule('SEC-005')];
    const flagged = patterns.filter((f) => farFlag(f) === true);
    if (flagged.length > 0) {
      m.add('security-credentials', 'bounded', all, `Credential patterns were found in notebook code in ${plural(flagged.length, 'workspace')}.`, {
        suggested: 0,
        max: 1,
      });
    } else if (all.length > 0) {
      m.add('security-credentials', 'context', all, 'FAR found no credential patterns in the notebooks it read. It does not see connection credential types.');
    }
  }
}

function mapGovernance(m: Mapper) {
  // governance-classification
  {
    const labels = m.production('SEC-012').filter((f) => num(f.evidence.label_ratio) !== undefined);
    if (labels.length > 0) {
      const ratio = Math.min(...labels.map((f) => num(f.evidence.label_ratio) ?? 0));
      const threshold = num(labels[0].evidence.review_below) ?? 0.5;
      if (ratio === 0) {
        m.add('governance-classification', 'verified', labels, 'No items in production workspaces carry a sensitivity label.', { suggested: 0, max: 1 });
      } else if (ratio < threshold) {
        m.add('governance-classification', 'verified', labels, `Only ${percent(ratio)} of production items carry a sensitivity label.`, { suggested: 2, min: 1, max: 2 });
      } else {
        m.add('governance-classification', 'verified', labels, `${percent(ratio)} of production items carry a sensitivity label.`, { suggested: 3, min: 2 });
      }
    }
  }

  // governance-ownership
  {
    const orphaned = m.rule('GOV-003');
    const endorsement = m.production('GOV-005');
    const docs = m.rule('ARCH-009');
    const all = [...orphaned, ...endorsement, ...docs, ...m.rule('ARCH-019'), ...m.rule('GOV-008')];
    if (all.length > 0) {
      const noAdmin = orphaned.filter((f) => farFlag(f) === true);
      const unendorsed = endorsement.filter((f) => farFlag(f) === true);
      const undocumented = docs.filter((f) => farFlag(f) === true);
      if (noAdmin.length > 0) {
        m.add('governance-ownership', 'verified', all, `${plural(noAdmin.length, 'workspace')} ${noAdmin.length === 1 ? 'has' : 'have'} no administrator.`, { suggested: 0, max: 0 });
      } else if (unendorsed.length > 0) {
        const ratio = Math.min(...unendorsed.map((f) => num(f.evidence.endorsement_ratio) ?? 0));
        m.add(
          'governance-ownership',
          'bounded',
          all,
          ratio === 0 ? 'None of the production semantic models are endorsed.' : `Only ${percent(ratio)} of production semantic models are endorsed.`,
          { max: 2 },
        );
      } else if (undocumented.length > 0) {
        m.add('governance-ownership', 'bounded', all, 'Production models are endorsed, but most items have no description.', { max: 3 });
      } else {
        m.add('governance-ownership', 'context', all, 'Workspaces have administrators, production models are endorsed and items are documented.');
      }
    }
  }

  // governance-tenant-settings
  {
    const controls = ['GOV-002', 'SEC-003', 'SEC-004', 'SEC-005', 'SEC-007', 'SEC-008'].flatMap((id) => m.rule(id));
    const all = [...controls, ...['SEC-013', 'SEC-014', 'SEC-015', 'SEC-016', 'SEC-023'].flatMap((id) => m.rule(id))];
    const judged = controls.filter((f) => farFlag(f) !== null);
    if (judged.length > 0) {
      const failed = judged.filter((f) => farFlag(f) === true);
      const publishToWeb = failed.some((f) => f.rule_id === 'SEC-003');
      if (failed.length > 0) {
        m.add(
          'governance-tenant-settings',
          'bounded',
          all,
          `${failed.length} of ${judged.length} key tenant settings are open to the entire organisation${publishToWeb ? ', including Publish to web' : ''}.`,
          { max: 2 },
        );
      } else {
        m.add('governance-tenant-settings', 'bounded', all, `All ${judged.length} key tenant settings FAR checks are disabled or restricted to groups.`, { min: 2 });
      }
    } else if (all.length > 0) {
      m.add('governance-tenant-settings', 'context', all, 'Tenant settings could not be read. FAR needs the Fabric administrator role for them.');
    }
  }
}

function mapDevOps(m: Mapper) {
  // devops-source-control
  {
    const git = m.production('OPS-001');
    const all = [...git, ...m.rule('REL-005')];
    const judged = git.filter((f) => farFlag(f) !== null);
    if (judged.length > 0) {
      const connected = judged.filter((f) => farFlag(f) === false).length;
      if (connected === 0) {
        m.add('devops-source-control', 'bounded', all, `No production workspace is connected to Git (${judged.length} checked). Manual exports are not visible to FAR.`, {
          max: 1,
        });
      } else if (connected < judged.length) {
        m.add('devops-source-control', 'verified', all, `${connected} of ${judged.length} production workspaces are connected to Git.`, { suggested: 2, min: 2, max: 2 });
      } else {
        m.add('devops-source-control', 'bounded', all, 'Every production workspace is connected to Git. Branching and review practice is not visible to FAR.', {
          min: 2,
        });
      }
    }
  }

  // devops-deployment
  {
    const pipelines = m.production('OPS-010');
    const judged = pipelines.filter((f) => farFlag(f) !== null);
    if (judged.length > 0) {
      const outside = judged.filter((f) => farFlag(f) === true).length;
      if (outside > 0) {
        m.add(
          'devops-deployment',
          'bounded',
          pipelines,
          `${outside} of ${plural(judged.length, 'production workspace')} ${outside === 1 ? 'is' : 'are'} not in a deployment pipeline. If you release through Git-based CI/CD, override this.`,
          { max: 1 },
        );
      } else {
        m.add('devops-deployment', 'bounded', pipelines, 'Every production workspace is in a deployment pipeline.', { min: 2 });
      }
    }
  }
}

function mapObservability(m: Mapper) {
  const fuamOn = m.rule('GOV-007').some((f) => f.evidence.reason_code !== 'source_not_enabled');
  const audit = [...m.rule('GOV-007'), ...m.rule('GOV-008'), ...m.rule('ARCH-019')];
  if (fuamOn) {
    m.add('observability-audit', 'bounded', audit, 'FUAM collects activity centrally and identifies unused items.', { min: 3 });
  } else if (audit.length > 0) {
    m.add('observability-audit', 'context', audit, 'FAR ran without FUAM, so audit and usage collection is not visible.');
  }

  const capacity = [...m.rule('OPS-004'), ...m.rule('OPS-007'), ...m.rule('OPS-011'), ...m.rule('OPS-008')];
  const capacityFuam = m.rule('OPS-004').some((f) => f.evidence.reason_code !== 'source_not_enabled');
  if (capacityFuam) {
    m.add('observability-capacity', 'bounded', capacity, 'FUAM collects capacity metrics centrally.', { min: 2 });
  } else if (capacity.length > 0) {
    m.add('observability-capacity', 'context', capacity, 'FAR shows capacity state, not how it is monitored.');
  }

  m.context('observability-pipelines', ['REL-002', 'OPS-002', 'OPS-005'], 'FAR shows failure handling, not how runs are monitored.');
}

/** Marks storage and data-load questions not applicable when a complete inventory has none of those items. */
function mapEstateProfile(m: Mapper, inventory: FarInventory | undefined) {
  if (!inventory?.complete) return;
  const total = (types: string[]) =>
    Object.values(inventory.workspaces).reduce((sum, ws) => sum + types.reduce((n, t) => n + (ws.itemTypes[t] ?? 0), 0), 0);
  const groups = [
    { types: STORAGE_TYPES, ids: ['platform-data-layers', 'engineering-delta-maintenance'], what: 'Lakehouses or Warehouses' },
    { types: LOAD_TYPES, ids: ['engineering-ingestion', 'observability-pipelines'], what: 'pipelines, notebooks or dataflows' },
  ];
  for (const group of groups) {
    if (total(group.types) > 0) continue;
    for (const id of group.ids) {
      m.evidence[id] = {
        questionId: id,
        kind: 'verified',
        suggested: NOT_APPLICABLE,
        min: 0,
        max: 4,
        summary: `The workspace inventory has no ${group.what}.`,
        sources: m.evidence[id]?.sources ?? [],
        gaps: [],
      };
    }
  }
}

function scopeFrom(review: FarReview): FarMapping['scope'] {
  const environments = new Set(review.workspaces.map((w) => w.environment).filter((e) => e !== 'unknown'));
  const environment: ScopeEnvironment =
    environments.size === 2 ? 'mixed' : environments.has('production') ? 'production' : environments.has('nonproduction') ? 'non-production' : '';
  const used = new Set(review.workspaces.map((w) => w.capacityId).filter(Boolean));
  const capacity = review.capacities
    .filter((c) => used.has(c.id))
    .map((c) => [c.name, c.sku && `(${c.sku})`].filter(Boolean).join(' '))
    .join(', ');
  return { workspaces: review.workspaces.map((w) => w.name).join(', '), capacity, environment };
}

/** Maps a FAR review onto Fabric Doctor's questions. Questions with no FAR evidence are absent. */
export function mapFarReview(review: FarReview): FarMapping {
  const m = new Mapper(review);
  mapPlatform(m);
  mapEngineering(m);
  mapSecurity(m, review.inventory);
  mapGovernance(m);
  mapDevOps(m);
  mapObservability(m);
  mapEstateProfile(m, review.inventory);

  // Keep only known questions, and keep a suggestion inside the question's allowed answers.
  for (const id of Object.keys(m.evidence)) {
    const question = QUESTIONS.find((q) => q.id === id);
    if (!question || (m.evidence[id].suggested === NOT_APPLICABLE && !question.notApplicable)) delete m.evidence[id];
  }

  const scored = review.findings.filter((f) => f.rule_kind === 'control');
  const paused = pausedWorkspaceIds(review);
  return {
    evidence: m.evidence,
    scope: scopeFrom(review),
    controls: {
      pass: scored.filter((f) => f.status === 'pass').length,
      fail: scored.filter((f) => f.status === 'fail').length,
      notAssessed: scored.filter((f) => UNASSESSED.includes(f.status)).length,
    },
    pausedWorkspaces: review.workspaces.filter((w) => paused.has(w.id)).map((w) => w.name),
  };
}

/** Whether an answer is consistent with the evidence. Not applicable is always allowed when the question permits it. */
export function isWithinEvidence(evidence: QuestionEvidence | undefined, answer: AnswerScore | typeof NOT_APPLICABLE): boolean {
  if (!evidence || answer === NOT_APPLICABLE) return true;
  return answer >= evidence.min && answer <= evidence.max;
}

// ---------------------------------------------------------------------------------------
// Evidence carried with a completed assessment
// ---------------------------------------------------------------------------------------

export type EvidenceKind = 'verified' | 'bounded' | 'context' | 'overridden';

/** What is saved with each answer and shown on the report. */
export interface EvidenceNote {
  kind: EvidenceKind;
  summary: string;
}

/** Evidence attached to a completed assessment: where answers came from. */
export interface AssessmentEvidence {
  /** When the FAR review ran (ISO 8601). */
  farReviewedAt: string;
  notes: Record<string, EvidenceNote>;
}

export const EVIDENCE_NOTE_MAX = 600;

/**
 * Builds the per-question notes to save. An answer outside the evidence bounds, or one that
 * differs from a verified suggestion, is recorded as overridden.
 */
export function evidenceNotes(
  evidence: Record<string, QuestionEvidence>,
  answers: Partial<Record<string, AnswerScore | typeof NOT_APPLICABLE>>,
): Record<string, EvidenceNote> {
  const notes: Record<string, EvidenceNote> = {};
  for (const [id, e] of Object.entries(evidence)) {
    const answer = answers[id];
    const differs =
      answer !== undefined && (!isWithinEvidence(e, answer) || (e.kind === 'verified' && e.suggested !== undefined && answer !== e.suggested));
    notes[id] = { kind: differs ? 'overridden' : e.kind, summary: e.summary.slice(0, EVIDENCE_NOTE_MAX) };
  }
  return notes;
}

export function isEvidenceKind(value: unknown): value is EvidenceKind {
  return value === 'verified' || value === 'bounded' || value === 'context' || value === 'overridden';
}
