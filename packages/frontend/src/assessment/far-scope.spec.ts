import { explainFarReason, explainFarScope, readFarReview } from '@rayfin-app/shared';
import { describe, expect, it } from 'vitest';

import { emptyFarFindings, farFindings, farInventory, skippedInventory } from '@/test/far-fixture';

const ID = '33333333-3333-4333-8333-333333333333';
const PROD = '11111111-1111-4111-8111-111111111111';
const DEV = '22222222-2222-4222-8222-222222222222';

function issues(json: Record<string, unknown>, reviewed: string[] = []) {
  return explainFarScope(json, reviewed).issues;
}

describe('explainFarScope', () => {
  it.each([
    ['pro-shared', { isOnDedicatedCapacity: false }, /Pro \(shared\) capacity\. Move it/],
    ['premium-per-user', { isOnDedicatedCapacity: true, capacitySku: 'PP3' }, /Premium Per User \(PP3\)/],
    ['inactive', { state: 'Deleted', isOnDedicatedCapacity: false }, /its state is Deleted/],
    ['admin-workspace', { type: 'AdminWorkspace' }, /built-in admin/],
    ['capacity-metrics', { isCapacityMetricsWorkspace: true }, /Capacity Metrics app/],
    ['fuam-source', { isSourceWorkspace: true }, /FUAM or FCA/],
    ['excluded', { state: 'Active', isOnDedicatedCapacity: true }, /without recording why/],
  ])('explains a workspace skipped as %s', (kind, metadata, message) => {
    // FAR compares IDs without case, and people paste them in upper case.
    const found = issues(skippedInventory([ID.toUpperCase()], [{ id: ID, ...metadata }]));
    expect(found).toEqual([{ kind, workspaceId: ID, message: expect.stringMatching(message) }]);
  });

  it('separates a workspace that does not exist from one the account cannot see', () => {
    expect(issues(skippedInventory([ID]))[0]).toMatchObject({ kind: 'not-found', message: expect.stringContaining('not found in this tenant') });
    expect(issues(skippedInventory([ID], [], { adminMode: false }))[0].message).toMatch(/your account can see/);
  });

  it('reports text that is not a workspace ID', () => {
    expect(issues(skippedInventory(['Sales-Prod']))[0]).toMatchObject({ kind: 'invalid-id', workspaceId: 'sales-prod' });
  });

  it('summarises skipped workspaces only when an unscoped review is left empty', () => {
    const excluded = [{ id: ID, isOnDedicatedCapacity: false }, { id: DEV, isOnDedicatedCapacity: false }];
    expect(issues(skippedInventory([], excluded)).map((i) => i.message)).toEqual(['2 workspaces were skipped: on Pro (shared) capacity.']);
    expect(issues(skippedInventory([], excluded, { workspaces: [{ id: PROD }] }))).toEqual([]);
  });

  it('names the workspace whose items or access could not be read', () => {
    const json = skippedInventory([PROD], [], {
      workspaces: [{ id: PROD, name: 'Sales-Prod' }],
      collectionErrors: [{ workspaceId: PROD, component: 'items', statusCode: 403, message: 'Forbidden' }],
    });
    expect(issues(json)[0].message).toMatch(/list of items of Sales-Prod could not be read \(HTTP 403/);
  });
});

describe('readFarReview', () => {
  it('explains an empty review from the inventory', () => {
    const result = readFarReview(emptyFarFindings(), skippedInventory([ID], [{ id: ID, isOnDedicatedCapacity: false }]));
    expect(result.error?.code).toBe('no-workspaces');
    expect(result.scope?.issues[0].kind).toBe('pro-shared');
  });

  it('imports a partly covered review and reports the workspace that was left out', () => {
    const inventory = { ...farInventory(), _provenance: { workspace_scope: `${PROD} ${DEV} ${ID}` } };
    const result = readFarReview(farFindings(), inventory);
    expect(result.review?.inventory?.complete).toBe(true);
    expect(result.scope?.issues.map((i) => [i.kind, i.workspaceId])).toEqual([['not-found', ID]]);
  });

  it('gives the HTTP cause when FAR could not list workspaces', () => {
    const inventory = { collectionComplete: false, collectionErrors: [{ statusCode: 403, message: 'Forbidden' }] };
    const empty = readFarReview(emptyFarFindings('Workspace discovery evidence is unavailable.'), inventory);
    expect(empty.error?.code).toBe('listing-failed');
    expect(empty.scope?.listingError).toMatch(/HTTP 403/);
    // The metadata scan can still have produced a usable review.
    const usable = readFarReview(farFindings(), inventory);
    expect(usable.review?.inventory).toBeUndefined();
    expect(usable.scope?.listingError).toMatch(/HTTP 403/);
  });

  it('refuses files from different runs', () => {
    const inventory = skippedInventory([ID]);
    const other = { ...inventory, _provenance: { ...inventory._provenance, configuration_captured_at_utc: '2026-12-14T09:00:00+00:00' } };
    expect(readFarReview(emptyFarFindings(), inventory).error?.code).toBe('no-workspaces');
    expect(readFarReview(emptyFarFindings(), other).error?.message).toMatch(/different FAR runs/);
  });

  it('refuses a file that is not an inventory', () => {
    expect(readFarReview(farFindings(), { hello: 1 }).error?.message).toMatch(/not a FAR workspace inventory/);
  });
});

describe('explainFarReason', () => {
  it('explains known codes and shows unknown ones as they are', () => {
    expect(explainFarReason('tenant_settings_unavailable')).toEqual({ what: 'tenant settings could not be read', fix: 'Run FAR as a Fabric Administrator.' });
    expect(explainFarReason('brand_new_code').what).toContain('brand_new_code');
    expect(explainFarReason('constructor').what).toContain('constructor');
    expect(explainFarReason('').what).toMatch(/gave no reason/);
  });

  it('points to a paused capacity only for item contents', () => {
    expect(explainFarReason('definition_unavailable', true).fix).toMatch(/paused/);
    expect(explainFarReason('tenant_settings_unavailable', true).fix).not.toMatch(/paused/);
  });
});
