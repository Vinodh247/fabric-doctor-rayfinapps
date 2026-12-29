/**
 * A synthetic FAR v2026.12.0 review shaped like a real run: one production workspace on a
 * Trial capacity and one non-production workspace on a paused F4. No real tenant data.
 */

const PROD = { workspace_id: '11111111-1111-4111-8111-111111111111', workspace_name: 'Sales-Prod', declared_environment: 'production' };
const DEV = { workspace_id: '22222222-2222-4222-8222-222222222222', workspace_name: 'Sales-Dev', declared_environment: 'nonproduction' };
const TENANT = { declared_environment: 'unknown' };
const TRIAL_CAP = { scope: 'capacity', capacity_id: 'cap-trial', capacity_name: 'trial-cap', affected_workspaces: [{ workspace_id: PROD.workspace_id }] };
const F4_CAP = { scope: 'capacity', capacity_id: 'cap-f4', capacity_name: 'dev-cap', affected_workspaces: [{ workspace_id: DEV.workspace_id }] };

function f(rule_id: string, rule_kind: string, status: string, evidence: Record<string, unknown>, title = rule_id) {
  return {
    rule_id,
    dimension: 'architecture',
    severity: rule_kind === 'control' ? 'high' : 'info',
    rule_kind,
    status,
    scored: rule_kind === 'control' && (status === 'pass' || status === 'fail'),
    title,
    recommendation: '',
    microsoft_learn_url: '',
    evidence,
    profile_id: 'far-architecture-v1',
    profile_sha256: 'abc123',
    configuration_sha256: 'def456',
    configuration_captured_at_utc: '2026-12-13T16:05:58.620829+00:00',
  };
}

export function farFindings() {
  return [
    f('OPS-004', 'signal', 'not_applicable', { ...TRIAL_CAP, reason_code: 'source_not_enabled' }),
    f('OPS-008', 'signal', 'info', { ...TRIAL_CAP, capacity_state: 'Active', capacity_sku: 'FT1', review_recommended: false }),
    f('OPS-008', 'signal', 'info', { ...F4_CAP, capacity_state: 'Suspended', capacity_sku: 'F4', review_recommended: true }),
    f('OPS-006', 'signal', 'info', { ...PROD, capacity_sku: 'FT1', review_recommended: true }),
    f('OPS-006', 'signal', 'not_applicable', DEV),
    f('ARCH-006', 'control', 'pass', PROD),
    f('ARCH-009', 'signal', 'info', { ...PROD, documentation_ratio: 0.11, review_below: 0.5, review_recommended: true }),
    f('GOV-001', 'control', 'fail', { ...PROD, eligible_independent_admin_count: 1, required_count: 2 }),
    f('GOV-003', 'control', 'pass', PROD),
    f('GOV-005', 'signal', 'info', { ...PROD, endorsement_ratio: 0, review_below: 0.5, review_recommended: true }),
    f('SEC-009', 'signal', 'info', { ...PROD, direct_principal_count: 1, review_above: 10 }),
    f('SEC-001', 'control', 'unknown', { ...PROD, reason_code: 'policy_undeclared' }),
    f('SEC-026', 'signal', 'info', { ...PROD, inspected_model_count: 2, rls_present_count: 0, unverified_count: 0, review_recommended: true }),
    f('SEC-026', 'signal', 'info', { ...DEV, inspected_model_count: 0, rls_present_count: 0, unverified_count: 2, review_recommended: false }),
    f('SEC-011', 'signal', 'info', { ...PROD, heuristic: true, pattern_hit_count: 0, coverage_status: 'complete' }),
    f('SEC-011', 'signal', 'missing_evidence', { ...DEV, heuristic: true, pattern_hit_count: 0, coverage_status: 'partial' }),
    f('SEC-012', 'signal', 'info', { ...PROD, label_ratio: 0, review_below: 0.5, review_recommended: true }),
    f('GOV-002', 'control', 'fail', TENANT),
    f('SEC-003', 'control', 'fail', TENANT, 'Publish to web disabled or scoped'),
    f('SEC-004', 'control', 'pass', TENANT),
    f('OPS-001', 'control', 'fail', { ...PROD, git_connected: false }),
    f('OPS-001', 'control', 'not_applicable', DEV),
    f('OPS-010', 'signal', 'info', { ...PROD, in_deployment_pipeline: false, review_recommended: true }),
    f('REL-002', 'signal', 'missing_evidence', { ...DEV, reason_code: 'pipeline_definitions_incomplete' }),
    f('GOV-007', 'signal', 'not_applicable', { ...PROD, reason_code: 'source_not_enabled' }),
  ];
}

/** What FAR writes when every requested workspace is excluded: one finding per rule, no workspaces. */
export function emptyFarFindings(reason = 'No workspaces in complete review scope.') {
  const evidence = { reason, workspace_id: null, workspace_name: null, policy_origins: [], declared_environment: 'unknown' };
  return [
    f('ARCH-001', 'control', 'not_applicable', evidence),
    f('ARCH-020', 'coverage', 'info', evidence),
    f('SEC-003', 'control', 'not_applicable', evidence),
  ];
}

/** The inventory FAR writes when it skipped or never found the requested workspaces. Same run as the findings. */
export function skippedInventory(requested: string[], excludedWorkspaces: Record<string, unknown>[] = [], extra: Record<string, unknown> = {}) {
  return {
    adminMode: true,
    collectionComplete: true,
    collectionErrors: [],
    workspaces: [],
    excludedWorkspaces,
    _provenance: {
      workspace_scope: requested.join(','),
      configuration_sha256: 'def456',
      configuration_captured_at_utc: '2026-12-13T16:05:58.620829+00:00',
    },
    ...extra,
  };
}

export function farInventory() {
  const person = { displayName: 'Ada', emailAddress: 'ada@contoso.com', principalType: 'User', groupUserAccessRight: 'Admin' };
  return {
    collectionComplete: true,
    workspaces: [
      { id: PROD.workspace_id, usersCollectionStatus: 'collected', itemsCollectionStatus: 'collected', users: [person], items: [{ type: 'Lakehouse' }, { type: 'SemanticModel' }] },
      { id: DEV.workspace_id, usersCollectionStatus: 'collected', itemsCollectionStatus: 'collected', users: [person], items: [{ type: 'SemanticModel' }] },
    ],
  };
}
