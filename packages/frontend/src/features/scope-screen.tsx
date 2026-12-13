import {
  SCOPE_ENVIRONMENTS,
  SCOPE_LIMITS,
  isScopeComplete,
  normalizeScope,
  scopeKey,
  workspacesLabel,
  type AssessmentScope,
  type ScopeEnvironment,
} from '@rayfin-app/shared';
import { ArrowLeft, ArrowRight, Building2, History } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/auth.context';
import { listAssessments } from '@/lib/assessment-store';
import { getRayfinClient } from '@/lib/rayfin-client';
import { cn } from '@/lib/utils';

interface ScopeScreenProps {
  initial: AssessmentScope;
  /** Label for the submit button, e.g. "Start questions" or "Save and return". */
  submitLabel: string;
  onBack: () => void;
  onSubmit: (scope: AssessmentScope) => void;
}

const MAX_RECENT = 4;

const FIELD =
  'w-full rounded-lg border border-input bg-card px-300 py-200 text-[length:var(--text-300)] leading-300 text-foreground ' +
  'placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring';

/** Distinct scopes from the user's most recent saved assessments, newest first. */
function useRecentScopes(): AssessmentScope[] {
  const [recent, setRecent] = useState<AssessmentScope[]>([]);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const page = await listAssessments(await getRayfinClient());
        const seen = new Set<string>();
        const scopes = page.items
          .map((item) => item.scope)
          .filter((scope) => {
            const key = scopeKey(scope);
            if (!isScopeComplete(scope) || seen.has(key)) return false;
            seen.add(key);
            return true;
          })
          .slice(0, MAX_RECENT);
        if (!cancelled) setRecent(scopes);
      } catch {
        // Shortcuts only: the form works without them, and history shows its own error.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return recent;
}

/** The domain of the signed-in account, offered as a tenant suggestion. */
function signInDomain(email: string | undefined): string {
  const domain = email?.split('@')[1] ?? '';
  return domain.toLowerCase();
}

export function ScopeScreen({ initial, submitLabel, onBack, onSubmit }: ScopeScreenProps) {
  const [scope, setScope] = useState<AssessmentScope>(initial);
  const [specific, setSpecific] = useState(initial.workspaces !== '');
  const [showErrors, setShowErrors] = useState(false);
  const recent = useRecentScopes();
  const { session } = useAuth();
  const domain = signInDomain(session?.user?.email);
  const organizationRef = useRef<HTMLInputElement>(null);
  const ids = useId();

  const effective = normalizeScope({ ...scope, workspaces: specific ? scope.workspaces : '' });
  const organizationMissing = !isScopeComplete(effective);
  const workspacesMissing = specific && effective.workspaces === '';

  useEffect(() => {
    organizationRef.current?.focus();
  }, []);

  function set<K extends keyof AssessmentScope>(key: K, value: AssessmentScope[K]) {
    setScope((current) => ({ ...current, [key]: value }));
  }

  function applyRecent(previous: AssessmentScope) {
    setScope(previous);
    setSpecific(previous.workspaces !== '');
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (organizationMissing || workspacesMissing) {
      setShowErrors(true);
      if (organizationMissing) organizationRef.current?.focus();
      return;
    }
    onSubmit(effective);
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-600 py-600 lg:py-800">
      <header className="flex items-start gap-400">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
          <Building2 aria-hidden className="icon-size-400" />
        </span>
        <div className="flex flex-col gap-100">
          <h1 className="font-heading text-hero-700 leading-hero-700 font-bold tracking-tight">What are you assessing?</h1>
          <p className="text-300 leading-300 text-muted-foreground">
            These details label the report, your saved history and the copied summary, so results for different tenants and
            workspaces are never mixed up.
          </p>
        </div>
      </header>

      {recent.length > 0 && (
        <section aria-labelledby={`${ids}-recent`} className="flex flex-col gap-200">
          <h2 id={`${ids}-recent`} className="flex items-center gap-200 text-200 leading-200 font-semibold tracking-wide text-muted-foreground uppercase">
            <History aria-hidden className="icon-size-100" />
            Recently assessed
          </h2>
          <div className="flex flex-wrap gap-200">
            {recent.map((previous) => (
              <button
                key={scopeKey(previous)}
                type="button"
                onClick={() => applyRecent(previous)}
                className={cn(
                  'flex max-w-full flex-col items-start rounded-lg border border-border bg-card px-300 py-200 text-left transition-colors hover:bg-accent',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                  scopeKey(previous) === scopeKey(effective) && 'border-primary ring-1 ring-primary',
                )}
              >
                <span className="max-w-72 truncate text-300 leading-300 font-semibold">{previous.organization}</span>
                <span className="max-w-72 truncate text-200 leading-200 text-muted-foreground">
                  {[previous.tenant, workspacesLabel(previous)].filter(Boolean).join(' · ')}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      <form noValidate onSubmit={submit} className="flex flex-col gap-500 rounded-2xl border border-border bg-card p-600 shadow-sm">
        <Field
          id={`${ids}-org`}
          label="Organisation or client"
          required
          error={showErrors && organizationMissing ? 'Enter the organisation or client you are assessing.' : undefined}
        >
          <input
            ref={organizationRef}
            id={`${ids}-org`}
            className={FIELD}
            value={scope.organization}
            maxLength={SCOPE_LIMITS.organization}
            autoComplete="organization"
            placeholder="e.g. Contoso Retail"
            aria-required
            aria-invalid={showErrors && organizationMissing}
            aria-describedby={showErrors && organizationMissing ? `${ids}-org-error` : undefined}
            onChange={(e) => set('organization', e.target.value)}
          />
        </Field>

        <Field id={`${ids}-tenant`} label="Tenant" hint="Domain or tenant ID.">
          <input
            id={`${ids}-tenant`}
            className={FIELD}
            value={scope.tenant}
            maxLength={SCOPE_LIMITS.tenant}
            placeholder="e.g. contoso.onmicrosoft.com"
            aria-describedby={`${ids}-tenant-hint`}
            onChange={(e) => set('tenant', e.target.value)}
          />
          {domain && scope.tenant.trim().toLowerCase() !== domain && (
            <button
              type="button"
              onClick={() => set('tenant', domain)}
              className="w-fit rounded text-200 leading-200 font-semibold text-brand-foreground underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Use my sign-in domain ({domain})
            </button>
          )}
        </Field>

        <fieldset className="flex flex-col gap-200">
          <legend className="mb-200 text-300 leading-300 font-semibold">Workspaces in scope</legend>
          <div className="flex flex-wrap gap-200">
            <Choice name={`${ids}-ws`} checked={!specific} onSelect={() => setSpecific(false)}>
              Whole tenant
            </Choice>
            <Choice name={`${ids}-ws`} checked={specific} onSelect={() => setSpecific(true)}>
              Specific workspaces
            </Choice>
          </div>
          {specific && (
            <div className="flex flex-col gap-100 pt-100">
              <label htmlFor={`${ids}-ws-names`} className="sr-only">
                Workspace names
              </label>
              <textarea
                id={`${ids}-ws-names`}
                className={cn(FIELD, 'min-h-20 resize-y')}
                value={scope.workspaces}
                maxLength={SCOPE_LIMITS.workspaces}
                placeholder="Sales-Prod, Finance-Prod"
                aria-invalid={showErrors && workspacesMissing}
                aria-describedby={`${ids}-ws-hint${showErrors && workspacesMissing ? ` ${ids}-ws-error` : ''}`}
                onChange={(e) => set('workspaces', e.target.value)}
              />
              <span id={`${ids}-ws-hint`} className="text-200 leading-200 text-muted-foreground">
                Separate names with commas or new lines.
              </span>
              {showErrors && workspacesMissing && (
                <span id={`${ids}-ws-error`} role="alert" className="text-200 leading-200 text-band-critical">
                  Enter at least one workspace, or choose Whole tenant.
                </span>
              )}
            </div>
          )}
        </fieldset>

        <Field id={`${ids}-cap`} label="Capacity" hint="Name or SKU, e.g. F64 prod-capacity-01.">
          <input
            id={`${ids}-cap`}
            className={FIELD}
            value={scope.capacity}
            maxLength={SCOPE_LIMITS.capacity}
            aria-describedby={`${ids}-cap-hint`}
            onChange={(e) => set('capacity', e.target.value)}
          />
        </Field>

        <fieldset className="flex flex-col gap-200">
          <legend className="mb-200 text-300 leading-300 font-semibold">
            Environment <span className="font-normal text-muted-foreground">(optional)</span>
          </legend>
          <div className="flex flex-wrap gap-200">
            {[{ value: '' as ScopeEnvironment, label: 'Not specified' }, ...SCOPE_ENVIRONMENTS].map((option) => (
              <Choice key={option.value || 'none'} name={`${ids}-env`} checked={scope.environment === option.value} onSelect={() => set('environment', option.value)}>
                {option.label}
              </Choice>
            ))}
          </div>
        </fieldset>

        <footer className="flex flex-wrap items-center justify-between gap-300 border-t border-border pt-500">
          <Button variant="secondary" onClick={onBack}>
            <ArrowLeft />
            Back
          </Button>
          <Button type="submit">
            {submitLabel}
            <ArrowRight />
          </Button>
        </footer>
      </form>
    </div>
  );
}

function Field({
  id,
  label,
  hint,
  required,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  required?: boolean;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-100">
      <label htmlFor={id} className="text-300 leading-300 font-semibold">
        {label}
        {required ? (
          <span aria-hidden className="text-band-critical">
            {' '}
            *
          </span>
        ) : (
          <span className="font-normal text-muted-foreground"> (optional)</span>
        )}
      </label>
      {hint && (
        <span id={`${id}-hint`} className="text-200 leading-200 text-muted-foreground">
          {hint}
        </span>
      )}
      {children}
      {error && (
        <span id={`${id}-error`} role="alert" className="text-200 leading-200 text-band-critical">
          {error}
        </span>
      )}
    </div>
  );
}

function Choice({ name, checked, onSelect, children }: { name: string; checked: boolean; onSelect: () => void; children: ReactNode }) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-center gap-200 rounded-lg border px-300 py-200 text-300 leading-300 transition-colors',
        'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
        checked ? 'border-primary bg-accent font-semibold text-accent-foreground' : 'border-border bg-card hover:bg-accent/60',
      )}
    >
      <input type="radio" name={name} checked={checked} onChange={onSelect} className="sr-only" />
      {children}
    </label>
  );
}
