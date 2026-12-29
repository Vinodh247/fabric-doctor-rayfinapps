/**
 * Explains which workspaces a FAR run covered, and why others were left out.
 *
 * FAR records this in `raw/workspace_inventory.json`: the requested IDs (`_provenance.workspace_scope`),
 * the reviewed workspaces, the skipped ones with the metadata that excluded them, and collection errors.
 * The exclusion rules mirror `collectors/workspace_scope.py` in FAR v2026.12.0.
 */

export type FarScopeIssueKind =
  | 'pro-shared'
  | 'premium-per-user'
  | 'inactive'
  | 'admin-workspace'
  | 'capacity-metrics'
  | 'fuam-source'
  | 'excluded'
  | 'not-found'
  | 'invalid-id'
  | 'read-error';

export interface FarScopeIssue {
  kind: FarScopeIssueKind;
  /** Workspace ID (or the text entered instead of one). Absent when several workspaces are summarised. */
  workspaceId?: string;
  /** What happened and what to do, ready to show. */
  message: string;
}

export interface FarScopeReport {
  /** Workspace IDs asked for in WORKSPACE_IDS. Empty means every visible workspace. */
  requested: string[];
  /** Why workspaces were not reviewed, or only partly read. */
  issues: FarScopeIssue[];
  /** Set when FAR could not list the tenant's workspaces at all. */
  listingError?: string;
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const INACTIVE_STATES = ['deleted', 'removing', 'deleting', 'inactive', 'notactive'];

type Json = Record<string, unknown>;

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function records(value: unknown): Json[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

/** Whether a file is FAR's workspace inventory, including the stub FAR writes when listing workspaces failed. */
export function isFarInventory(json: unknown): json is Json {
  return isRecord(json) && (Array.isArray(json.workspaces) || Array.isArray(json.collectionErrors));
}

/** False only when both files identify their run and the runs differ. */
export function isSameFarRun(findings: unknown, inventory: unknown): boolean {
  const finding = records(findings)[0];
  const provenance = isRecord(inventory) && isRecord(inventory._provenance) ? inventory._provenance : undefined;
  if (!finding || !provenance) return true;
  return ['configuration_sha256', 'configuration_captured_at_utc'].every((key) => {
    const a = str(finding[key]);
    const b = str(provenance[key]);
    return !a || !b || a === b;
  });
}

/** Same order of precedence for every workspace, most fundamental cause first. */
function exclusion(ws: Json): { kind: FarScopeIssueKind; because: string; fix: string } {
  const state = str(ws.state);
  const sku = str(ws.capacitySku).toUpperCase();
  if (INACTIVE_STATES.includes(state.toLowerCase())) {
    return { kind: 'inactive', because: `its state is ${state}`, fix: 'Restore it or choose an active workspace.' };
  }
  if (str(ws.type).toLowerCase() === 'adminworkspace') {
    return { kind: 'admin-workspace', because: 'it is the built-in admin monitoring workspace', fix: 'Choose another workspace.' };
  }
  if (ws.isCapacityMetricsWorkspace === true) {
    return { kind: 'capacity-metrics', because: 'it holds the Capacity Metrics app', fix: 'Choose another workspace.' };
  }
  if (ws.isSourceWorkspace === true) {
    return { kind: 'fuam-source', because: 'it is the FUAM or FCA workspace connected to FAR', fix: 'Choose another workspace.' };
  }
  if (ws.isOnPremiumPerUserCapacity === true || sku === 'PP3' || sku === 'PPU') {
    return {
      kind: 'premium-per-user',
      because: `it is on Premium Per User${sku ? ` (${sku})` : ''}`,
      fix: 'Move it to a Fabric or Premium capacity, or choose another workspace.',
    };
  }
  if (ws.isOnDedicatedCapacity === false || sku === 'PRO' || sku === 'SHARED') {
    return {
      kind: 'pro-shared',
      because: 'it is on Pro (shared) capacity',
      fix: 'Move it to a Fabric or Premium capacity, or choose another workspace.',
    };
  }
  return {
    kind: 'excluded',
    because: 'FAR excluded it without recording why',
    fix: 'In Fabric mode, FAR never reviews the workspace it is installed in. Otherwise check the collect step for details.',
  };
}

const GROUP_LABEL: Partial<Record<FarScopeIssueKind, string>> = {
  'pro-shared': 'on Pro (shared) capacity',
  'premium-per-user': 'on Premium Per User',
  inactive: 'deleted or inactive',
  'admin-workspace': 'built-in admin workspace',
  'capacity-metrics': 'Capacity Metrics app workspace',
  'fuam-source': 'connected FUAM or FCA workspace',
  excluded: 'no reason recorded',
};

function httpCause(error: Json): string {
  const status = typeof error.statusCode === 'number' ? error.statusCode : undefined;
  if (status === 401) return 'HTTP 401: not signed in. Sign in again with az login, then rerun FAR';
  if (status === 403) return 'HTTP 403: access denied. Check your Fabric role and sign-in, then rerun FAR';
  if (status === 404) return 'HTTP 404: not found. It may have been deleted, or your account may not have access';
  if (status === 429) return 'HTTP 429: too many requests. Wait a while, then rerun FAR';
  if (status !== undefined && status >= 500) return `HTTP ${status}: the Fabric service failed. Try again later`;
  const message = str(error.message).slice(0, 300).replace(/[.\s]+$/, '');
  return [status !== undefined && `HTTP ${status}`, message].filter(Boolean).join(': ') || "no details were recorded; check the collect step's output";
}

/**
 * @param json FAR's workspace inventory.
 * @param reviewedIds Workspaces with findings. FAR can also discover them through its metadata scan.
 */
export function explainFarScope(json: Json, reviewedIds: readonly string[] = []): FarScopeReport {
  const provenance = isRecord(json._provenance) ? json._provenance : {};
  const entries = [...new Set(str(provenance.workspace_scope).toLowerCase().split(/[\s,;]+/).map((id) => id.replace(/^["']+|["']+$/g, '')).filter(Boolean))];
  const requested = entries.filter((id) => GUID.test(id));
  const errors = records(json.collectionErrors);

  if (!Array.isArray(json.workspaces)) {
    return { requested, issues: [], listingError: `FAR could not list the workspaces in this tenant (${httpCause(errors[0] ?? {})}).` };
  }

  const collected = new Map(records(json.workspaces).map((ws) => [str(ws.id).toLowerCase(), ws]));
  const reviewed = new Set([...collected.keys(), ...reviewedIds.map((id) => id.toLowerCase())]);
  const excluded = new Map(records(json.excludedWorkspaces).map((ws) => [str(ws.id).toLowerCase(), ws]));

  const issues: FarScopeIssue[] = entries
    .filter((id) => !GUID.test(id))
    .map((id) => ({
      kind: 'invalid-id',
      workspaceId: id,
      message: `"${id}" in WORKSPACE_IDS is not a workspace ID, so FAR ignored it. Copy the ID after /groups/ in the workspace's address.`,
    }));

  for (const id of requested) {
    if (reviewed.has(id)) continue;
    const skipped = excluded.get(id);
    if (skipped) {
      const { kind, because, fix } = exclusion(skipped);
      issues.push({ kind, workspaceId: id, message: `Workspace ${id} was skipped: ${because}. ${fix}` });
    } else {
      issues.push({
        kind: 'not-found',
        workspaceId: id,
        message:
          json.adminMode === false
            ? `Workspace ${id} was not found among the workspaces your account can see. Check the ID, that you have a role on the workspace, and that you signed in to the right tenant.`
            : `Workspace ${id} was not found in this tenant. Check the ID and that you signed in to the right tenant.`,
      });
    }
  }

  // Without a requested list, skipped workspaces are normal. They only matter when nothing is left.
  if (requested.length === 0 && reviewed.size === 0) {
    const counts = new Map<FarScopeIssueKind, number>();
    for (const ws of excluded.values()) {
      const { kind } = exclusion(ws);
      counts.set(kind, (counts.get(kind) ?? 0) + 1);
    }
    for (const [kind, count] of counts) {
      issues.push({ kind, message: `${count} ${count === 1 ? 'workspace was' : 'workspaces were'} skipped: ${GROUP_LABEL[kind]}.` });
    }
    if (counts.size === 0) {
      issues.push({ kind: 'not-found', message: 'Your account could not see any workspaces. Check your role and that you signed in to the right tenant.' });
    }
  }

  for (const error of errors) {
    const id = str(error.workspaceId).toLowerCase();
    if (!id) continue;
    const what = error.component === 'users' ? 'The access list' : error.component === 'items' ? 'The list of items' : 'Some metadata';
    issues.push({
      kind: 'read-error',
      workspaceId: id,
      message: `${what} of ${str(collected.get(id)?.name) || `workspace ${id}`} could not be read (${httpCause(error)}).`,
    });
  }

  return { requested, issues };
}
