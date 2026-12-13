import {
  environmentLabel,
  isScopeEmpty,
  workspaceList,
  workspacesLabel,
  type AssessmentEvidence,
  type AssessmentScope,
} from '@rayfin-app/shared';
import { Building2, PencilLine, ScanSearch } from 'lucide-react';

import { Button } from '@/components/ui/button';

function formatDate(date: Date): string {
  return date.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** Report header strip: who and what this result is about. */
export function ScopeBanner({
  scope,
  assessedBy,
  completedAt,
  evidence,
}: {
  scope: AssessmentScope;
  assessedBy?: string;
  completedAt: Date;
  evidence?: AssessmentEvidence;
}) {
  const legacy = isScopeEmpty(scope);
  const workspaces = workspaceList(scope);
  const items: { label: string; value: string; title?: string }[] = [
    { label: 'Tenant', value: scope.tenant || 'Not recorded' },
    {
      label: workspaces.length === 1 ? 'Workspace' : 'Workspaces',
      value: legacy ? 'Not recorded' : workspacesLabel(scope),
      title: scope.workspaces || undefined,
    },
    { label: 'Capacity', value: scope.capacity || 'Not recorded' },
    { label: 'Environment', value: environmentLabel(scope.environment) || 'Not specified' },
    ...(assessedBy ? [{ label: 'Assessed by', value: assessedBy }] : []),
    { label: 'Completed', value: formatDate(completedAt) },
  ];

  return (
    <section aria-label="Assessment scope" className="flex flex-col gap-300 rounded-2xl border border-border bg-card px-600 py-400 shadow-xs">
      <div className="flex items-center gap-300">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
          <Building2 aria-hidden className="icon-size-300" />
        </span>
        <div className="flex min-w-0 flex-col">
          <span className="text-200 leading-200 font-semibold tracking-wide text-muted-foreground uppercase">Organisation</span>
          <span className="truncate text-500 leading-500 font-semibold">{scope.organization || 'Not recorded'}</span>
        </div>
      </div>
      {legacy && (
        <p className="text-300 leading-300 text-muted-foreground">
          This assessment was saved before scope details were recorded.
        </p>
      )}
      <EvidenceLine evidence={evidence} />
      <dl className="grid grid-cols-2 gap-x-600 gap-y-300 sm:grid-cols-3 lg:grid-cols-6">
        {items.map((item) => (
          <div key={item.label} className="flex min-w-0 flex-col">
            <dt className="text-200 leading-200 text-muted-foreground">{item.label}</dt>
            <dd className="truncate text-300 leading-300 font-semibold" title={item.title ?? item.value}>
              {item.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function EvidenceLine({ evidence }: { evidence?: AssessmentEvidence }) {
  if (!evidence) {
    return (
      <p className="flex items-center gap-200 text-300 leading-300 text-muted-foreground">
        <ScanSearch aria-hidden className="icon-size-200 shrink-0" />
        Self-reported answers. Import a FAR review to base answers on tenant evidence.
      </p>
    );
  }
  const notes = Object.values(evidence.notes);
  const verified = notes.filter((n) => n.kind === 'verified').length;
  const bounded = notes.filter((n) => n.kind === 'bounded').length;
  const overridden = notes.filter((n) => n.kind === 'overridden').length;
  const reviewed = new Date(evidence.farReviewedAt);
  return (
    <p className="flex flex-wrap items-center gap-x-200 gap-y-100 rounded-lg bg-accent/60 px-300 py-200 text-300 leading-300 text-accent-foreground">
      <ScanSearch aria-hidden className="icon-size-200 shrink-0" />
      <span className="font-semibold">
        Based on a FAR review
        {!Number.isNaN(reviewed.getTime()) && ` from ${reviewed.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`}
      </span>
      <span>
        {verified} answered and {bounded} narrowed by evidence{overridden > 0 ? `, ${overridden} overridden` : ''}; the rest self-reported.
      </span>
    </p>
  );
}

/** Compact reminder shown while answering questions. */
export function ScopeCard({ scope, onChange }: { scope: AssessmentScope; onChange: () => void }) {
  return (
    <section aria-label="Assessing" className="flex flex-col gap-100 rounded-xl border border-border bg-card px-300 py-300 shadow-xs">
      <span className="text-200 leading-200 font-semibold tracking-wide text-muted-foreground uppercase">Assessing</span>
      <span className="truncate text-300 leading-300 font-semibold" title={scope.organization}>
        {scope.organization}
      </span>
      {scope.tenant && (
        <span className="truncate text-200 leading-200 text-muted-foreground" title={scope.tenant}>
          {scope.tenant}
        </span>
      )}
      <span className="truncate text-200 leading-200 text-muted-foreground" title={scope.workspaces || undefined}>
        {[workspacesLabel(scope), environmentLabel(scope.environment)].filter(Boolean).join(' · ')}
      </span>
      <Button variant="ghost" onClick={onChange} className="-ml-200 mt-100 h-7 w-fit px-200 text-[length:var(--text-200)]">
        <PencilLine />
        Change
      </Button>
    </section>
  );
}
