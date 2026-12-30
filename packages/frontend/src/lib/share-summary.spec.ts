import { QUESTIONS, evaluateAssessment } from '@rayfin-app/shared';
import { describe, expect, it } from 'vitest';

import { buildShareSummary } from './share-summary';

const all = (score: 0 | 4) => Object.fromEntries(QUESTIONS.map((q) => [q.id, score]));

describe('buildShareSummary', () => {
  it('explains a capped rating and lists top priorities', () => {
    const result = evaluateAssessment({ ...all(4), 'security-workspace-access': 0 });
    const text = buildShareSummary(result, new Date('2026-11-15T10:00:00Z'));
    expect(text).toContain('Completed 2026-11-15');
    expect(text).toContain('Overall: 95/100, Needs Attention (score alone rates Excellent; capped by 1 critical finding)');
    expect(text).toContain('- Security: 10/15 (Needs Attention)');
    expect(text).toContain('1. [Critical] Workspace access is over-privileged');
    expect(text).toContain('Docs: https://learn.microsoft.com/fabric/fundamentals/roles-workspaces');
  });

  it('names the organisation, tenant and workspaces assessed', () => {
    const text = buildShareSummary(evaluateAssessment(all(4)), new Date('2026-11-15T10:00:00Z'), {
      scope: { organization: 'Contoso Retail', tenant: 'contoso.onmicrosoft.com', workspaces: '', capacity: 'F64', environment: 'mixed' },
      assessedBy: 'ada@contoso.com',
    });
    expect(text).toContain(
      'Organisation: Contoso Retail\nTenant: contoso.onmicrosoft.com\nWorkspaces: All workspaces\nCapacity: F64\nEnvironment: Mixed\nAssessed by: ada@contoso.com\nEvidence: self-reported answers, no FAR review\nCompleted 2026-11-15',
    );
  });

  it('lists what was not verified', () => {
    const text = buildShareSummary(evaluateAssessment({ ...all(4), 'security-workspace-access': 'unsure' }), new Date('2026-11-15T10:00:00Z'));
    expect(text).toContain('Not verified: 1 of 18 questions answered "Not sure" and left out of the score');
    expect(text).toContain('Needs Attention (score alone rates Excellent; capped by 1 unverified foundational question)');
    expect(text).toContain('To verify\n- How is workspace access granted? (could be a critical finding)');
  });

  it('omits the priorities section when everything is healthy', () => {
    const text = buildShareSummary(evaluateAssessment(all(4)), new Date('2026-11-15T10:00:00Z'));
    expect(text).toContain('Findings: 0 critical, 0 warnings, 18 healthy controls');
    expect(text).not.toContain('Top priorities');
  });
});
