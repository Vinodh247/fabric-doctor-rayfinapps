import { isScopeComplete, isScopeEmpty, normalizeScope, scopeKey, workspacesLabel, EMPTY_SCOPE } from '@rayfin-app/shared';
import { describe, expect, it } from 'vitest';

describe('assessment scope', () => {
  it('tidies whitespace and workspace lists', () => {
    expect(normalizeScope({ organization: '  Contoso \n Retail ', workspaces: 'A ,, B\n C ;D', environment: 'production' })).toEqual({
      organization: 'Contoso Retail',
      tenant: '',
      workspaces: 'A, B, C, D',
      capacity: '',
      environment: 'production',
    });
  });

  it('drops unknown environments and enforces stored lengths', () => {
    const scope = normalizeScope({ organization: 'x'.repeat(500), environment: 'staging' });
    expect(scope.organization).toHaveLength(200);
    expect(scope.environment).toBe('');
  });

  it('requires an organisation', () => {
    expect(isScopeComplete(EMPTY_SCOPE)).toBe(false);
    expect(isScopeComplete({ ...EMPTY_SCOPE, organization: 'Contoso' })).toBe(true);
    expect(isScopeEmpty(EMPTY_SCOPE)).toBe(true);
  });

  it('labels workspace scope briefly', () => {
    expect(workspacesLabel(EMPTY_SCOPE)).toBe('All workspaces');
    expect(workspacesLabel({ ...EMPTY_SCOPE, workspaces: 'A, B' })).toBe('A, B');
    expect(workspacesLabel({ ...EMPTY_SCOPE, workspaces: 'A, B, C, D' })).toBe('A, B +2 more');
  });

  it('treats scopes that differ only in case as the same', () => {
    expect(scopeKey({ ...EMPTY_SCOPE, organization: 'Contoso' })).toBe(scopeKey({ ...EMPTY_SCOPE, organization: 'CONTOSO' }));
  });
});
