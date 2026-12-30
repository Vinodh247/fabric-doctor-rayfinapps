import {
  QUESTIONS,
  environmentLabel,
  isScopeEmpty,
  type AssessmentEvaluation,
  type AssessmentEvidence,
  type AssessmentScope,
} from '@rayfin-app/shared';

const SEVERITY_LABEL = { critical: 'Critical', warning: 'Warning', healthy: 'Healthy' } as const;

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

/** Plain-text summary of a result, suitable for pasting into chat, email or a ticket. */
export function buildShareSummary(
  result: AssessmentEvaluation,
  completedAt: Date,
  {
    scope,
    assessedBy,
    evidence,
    topCount = 5,
  }: { scope?: AssessmentScope; assessedBy?: string; evidence?: AssessmentEvidence; topCount?: number } = {},
): string {
  const lines: string[] = [];
  lines.push('Fabric Doctor: architecture health check');
  if (scope && !isScopeEmpty(scope)) {
    if (scope.organization) lines.push(`Organisation: ${scope.organization}`);
    if (scope.tenant) lines.push(`Tenant: ${scope.tenant}`);
    lines.push(`Workspaces: ${scope.workspaces || 'All workspaces'}`);
    if (scope.capacity) lines.push(`Capacity: ${scope.capacity}`);
    if (scope.environment) lines.push(`Environment: ${environmentLabel(scope.environment)}`);
  }
  if (assessedBy) lines.push(`Assessed by: ${assessedBy}`);
  if (evidence) {
    const notes = Object.values(evidence.notes);
    const fromEvidence = notes.filter((n) => n.kind === 'verified' || n.kind === 'bounded').length;
    const overridden = notes.filter((n) => n.kind === 'overridden').length;
    const reviewed = evidence.farReviewedAt ? ` of ${evidence.farReviewedAt.slice(0, 10)}` : '';
    lines.push(
      `Evidence: FAR review${reviewed}; ${fromEvidence} answers from evidence${overridden ? `, ${overridden} overridden` : ''}, the rest self-reported`,
    );
  } else {
    lines.push('Evidence: self-reported answers, no FAR review');
  }
  lines.push(`Completed ${completedAt.toISOString().slice(0, 10)}`);
  lines.push('');

  let overall = `Overall: ${result.overallScore}/${result.maximumScore}, ${result.overallStatus}`;
  if (result.ratingCapped) {
    overall += ` (score alone rates ${result.numericStatus}; capped by ${
      result.criticalCount > 0
        ? plural(result.criticalCount, 'critical finding')
        : plural(result.unverifiedFoundationalCount, 'unverified foundational question')
    })`;
  }
  lines.push(overall);
  lines.push(
    `Findings: ${result.criticalCount} critical, ${plural(result.warningCount, 'warning')}, ${plural(result.healthyCount, 'healthy control')}`,
  );
  if (result.notSure.length > 0) {
    lines.push(`Not verified: ${result.notSure.length} of ${QUESTIONS.length} questions answered "Not sure" and left out of the score`);
  }
  lines.push('');

  lines.push('Category scores');
  for (const category of result.categories) {
    lines.push(
      category.assessed
        ? `- ${category.name}: ${category.score}/${category.maximumScore} (${category.status})`
        : `- ${category.name}: not verified, not scored`,
    );
  }

  const issues = result.findings.filter((f) => f.severity !== 'healthy').slice(0, topCount);
  if (issues.length > 0) {
    lines.push('');
    lines.push('Top priorities');
    issues.forEach((finding, index) => {
      lines.push(`${index + 1}. [${SEVERITY_LABEL[finding.severity]}] ${finding.title}`);
      lines.push(`   ${finding.recommendation}`);
      if (finding.references[0]) {
        lines.push(`   Docs: ${finding.references[0].url}`);
      }
    });
  }

  if (result.notSure.length > 0) {
    lines.push('', 'To verify');
    for (const id of result.notSure) {
      const question = QUESTIONS.find((q) => q.id === id);
      if (question) lines.push(`- ${question.prompt}${question.zeroIsCritical ? ' (could be a critical finding)' : ''}`);
    }
  }

  return lines.join('\n');
}
