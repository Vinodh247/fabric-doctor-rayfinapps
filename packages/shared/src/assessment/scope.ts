/**
 * What an assessment is about: the organisation, tenant, workspaces and capacity it covers.
 *
 * Recorded before the questions so saved results, history and shared summaries can be told
 * apart when one person assesses several tenants or workspaces.
 */

export type ScopeEnvironment = '' | 'production' | 'non-production' | 'mixed';

export interface AssessmentScope {
  /** Organisation or client being assessed. Required. */
  organization: string;
  /** Tenant domain or ID, e.g. contoso.onmicrosoft.com. Optional. */
  tenant: string;
  /** Workspaces covered, comma-separated. Empty means the whole tenant. */
  workspaces: string;
  /** Capacity or capacities covered. Optional. */
  capacity: string;
  environment: ScopeEnvironment;
}

/** Stored column lengths. Keep in step with the Assessment entity. */
export const SCOPE_LIMITS = {
  organization: 200,
  tenant: 200,
  workspaces: 1000,
  capacity: 200,
} as const;

export const SCOPE_ENVIRONMENTS: readonly { value: Exclude<ScopeEnvironment, ''>; label: string }[] = [
  { value: 'production', label: 'Production' },
  { value: 'non-production', label: 'Non-production' },
  { value: 'mixed', label: 'Mixed' },
];

export const EMPTY_SCOPE: AssessmentScope = {
  organization: '',
  tenant: '',
  workspaces: '',
  capacity: '',
  environment: '',
};

function clean(value: string | null | undefined, max: number): string {
  return (value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function isEnvironment(value: unknown): value is ScopeEnvironment {
  return value === '' || SCOPE_ENVIRONMENTS.some((e) => e.value === value);
}

/** Trims, collapses whitespace, tidies the workspace list and enforces stored lengths. */
export function normalizeScope(scope: Partial<Record<keyof AssessmentScope, string | null>>): AssessmentScope {
  const workspaces = (scope.workspaces ?? '')
    .split(/[,\n;]/)
    .map((name) => name.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(', ');
  return {
    organization: clean(scope.organization, SCOPE_LIMITS.organization),
    tenant: clean(scope.tenant, SCOPE_LIMITS.tenant),
    workspaces: workspaces.slice(0, SCOPE_LIMITS.workspaces),
    capacity: clean(scope.capacity, SCOPE_LIMITS.capacity),
    environment: isEnvironment(scope.environment) ? scope.environment : '',
  };
}

/** True once the required fields are filled in. */
export function isScopeComplete(scope: AssessmentScope): boolean {
  return scope.organization.trim().length > 0;
}

/** True when nothing was recorded, e.g. an assessment saved before scope existed. */
export function isScopeEmpty(scope: AssessmentScope): boolean {
  return !scope.organization && !scope.tenant && !scope.workspaces && !scope.capacity && !scope.environment;
}

export function workspaceList(scope: AssessmentScope): string[] {
  return scope.workspaces ? scope.workspaces.split(', ') : [];
}

export function workspacesLabel(scope: AssessmentScope): string {
  const names = workspaceList(scope);
  if (names.length === 0) return 'All workspaces';
  if (names.length <= 2) return names.join(', ');
  return `${names[0]}, ${names[1]} +${names.length - 2} more`;
}

export function environmentLabel(environment: ScopeEnvironment): string {
  return SCOPE_ENVIRONMENTS.find((e) => e.value === environment)?.label ?? '';
}

/** Identity used to de-duplicate recent scopes. */
export function scopeKey(scope: AssessmentScope): string {
  return [scope.organization, scope.tenant, scope.workspaces, scope.capacity, scope.environment]
    .map((part) => part.toLowerCase())
    .join('|');
}
