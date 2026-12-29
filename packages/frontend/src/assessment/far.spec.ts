import {
  FarImportError,
  NOT_APPLICABLE,
  evidenceNotes,
  farFlag,
  mapFarReview,
  parseFarFindings,
  parseFarInventory,
  type FarFinding,
} from '@rayfin-app/shared';
import { describe, expect, it } from 'vitest';

import { emptyFarFindings, farFindings, farInventory } from '@/test/far-fixture';

function review(withInventory = false) {
  const r = parseFarFindings(farFindings());
  if (withInventory) r.inventory = parseFarInventory(farInventory(), r);
  return r;
}

describe('parseFarFindings', () => {
  it('reads workspaces, environments and merged capacity details', () => {
    const r = review();
    expect(r.workspaces).toEqual([
      { id: expect.any(String), name: 'Sales-Prod', environment: 'production', capacityId: 'cap-trial' },
      { id: expect.any(String), name: 'Sales-Dev', environment: 'nonproduction', capacityId: 'cap-f4' },
    ]);
    // OPS-004 has no state or SKU; OPS-008 fills them in.
    expect(r.capacities.find((c) => c.id === 'cap-trial')).toMatchObject({ name: 'trial-cap', sku: 'FT1', state: 'Active' });
    expect(r.capturedAt).toBe('2026-12-13T16:05:58.620829+00:00');
  });

  it('rejects files that are not FAR findings or from another profile', () => {
    expect(() => parseFarFindings({ findings: [] })).toThrow(FarImportError);
    expect(() => parseFarFindings([{ hello: 1 }])).toThrow(/does not contain FAR findings/);
    const other = farFindings().map((x) => ({ ...x, profile_id: 'far-architecture-v9' }));
    expect(() => parseFarFindings(other)).toThrow(/supports far-architecture-v1/);
  });

  it('rejects a review that covered no workspaces', () => {
    expect(() => parseFarFindings(emptyFarFindings())).toThrow(expect.objectContaining({ code: 'no-workspaces' }));
    expect(() => parseFarFindings(emptyFarFindings('Workspace discovery evidence is unavailable.'))).toThrow(/could not list the workspaces/);
  });
});

describe('parseFarInventory', () => {
  it('keeps counts only, never names or emails', () => {
    const r = review(true);
    expect(JSON.stringify(r.inventory)).not.toMatch(/Ada|contoso/);
    expect(Object.values(r.inventory!.workspaces)[0]).toEqual({ itemTypes: { Lakehouse: 1, SemanticModel: 1 }, users: 1, groups: 0, apps: 0 });
    expect(r.inventory!.complete).toBe(true);
  });

  it('never infers "not applicable" from an inventory with no workspaces', () => {
    const r = { ...review(), findings: [], workspaces: [], capacities: [] };
    const inventory = parseFarInventory({ collectionComplete: true, workspaces: [] }, r);
    expect(inventory.complete).toBe(false);
    expect(mapFarReview({ ...r, inventory }).evidence).toEqual({});
  });
});

describe('farFlag', () => {
  const base = farFindings()[0] as FarFinding;
  it('does not trust a clean SEC-026 when models were not read', () => {
    expect(farFlag({ ...base, rule_id: 'SEC-026', rule_kind: 'signal', status: 'info', evidence: { unverified_count: 2, review_recommended: false } })).toBeNull();
  });
  it('uses counts for signals without review_recommended', () => {
    expect(farFlag({ ...base, rule_id: 'SEC-009', rule_kind: 'signal', status: 'info', evidence: { direct_principal_count: 12, review_above: 10 } })).toBe(true);
    expect(farFlag({ ...base, rule_id: 'SEC-011', rule_kind: 'signal', status: 'info', evidence: { heuristic: true, pattern_hit_count: 3, coverage_status: 'complete' } })).toBe(true);
  });
  it('treats unknown and missing evidence as not assessed', () => {
    expect(farFlag({ ...base, rule_kind: 'control', status: 'unknown' })).toBeNull();
    expect(farFlag({ ...base, rule_kind: 'signal', status: 'missing_evidence' })).toBeNull();
  });
});

describe('mapFarReview', () => {
  it('answers and bounds questions from the evidence', () => {
    const { evidence, scope, controls, pausedWorkspaces } = mapFarReview(review(true));

    expect(evidence['platform-capacity']).toMatchObject({ kind: 'verified', suggested: 0, max: 0 });
    expect(evidence['security-data-level']).toMatchObject({ kind: 'verified', suggested: 0, max: 1 });
    expect(evidence['security-data-level'].gaps.join(' ')).toMatch(
      /Sales-Dev: one or more semantic model definitions could not be read \(SEC-026\)\. Its capacity is paused/,
    );
    expect(evidence['governance-classification']).toMatchObject({ kind: 'verified', suggested: 0 });
    expect(evidence['governance-ownership']).toMatchObject({ kind: 'bounded', max: 2 });
    expect(evidence['governance-tenant-settings']).toMatchObject({ kind: 'bounded', max: 2 });
    expect(evidence['governance-tenant-settings'].summary).toMatch(/2 of 3 key tenant settings.*Publish to web/);
    expect(evidence['devops-source-control']).toMatchObject({ kind: 'bounded', max: 1 });
    expect(evidence['devops-deployment']).toMatchObject({ kind: 'bounded', max: 1 });
    expect(evidence['platform-workspaces']).toMatchObject({ kind: 'bounded', max: 3 });
    expect(evidence['security-workspace-access']).toMatchObject({ kind: 'bounded', max: 2 });
    expect(evidence['security-workspace-access'].gaps).toEqual(['Not declared in FAR, so not checked: SEC-001']);
    expect(evidence['security-credentials'].kind).toBe('context');
    expect(evidence['devops-testing']).toBeUndefined();

    // Complete inventory with no pipelines, notebooks or dataflows → loads questions not applicable.
    expect(evidence['engineering-ingestion']).toMatchObject({ suggested: NOT_APPLICABLE });
    expect(evidence['platform-data-layers']?.suggested).toBeUndefined();

    expect(scope).toEqual({ workspaces: 'Sales-Prod, Sales-Dev', capacity: 'trial-cap (FT1), dev-cap (F4)', environment: 'mixed' });
    expect(controls).toEqual({ pass: 3, fail: 4, notAssessed: 1 });
    expect(pausedWorkspaces).toEqual(['Sales-Dev']);
  });

  it('records overrides when an answer leaves the evidence', () => {
    const { evidence } = mapFarReview(review());
    const notes = evidenceNotes(evidence, { 'platform-capacity': 3, 'governance-ownership': 2, 'governance-classification': 1 });
    expect(notes['platform-capacity'].kind).toBe('overridden');
    expect(notes['governance-ownership'].kind).toBe('bounded');
    // Inside the bounds but not the verified suggestion.
    expect(notes['governance-classification'].kind).toBe('overridden');
  });
});
