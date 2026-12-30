import {
  FarImportError,
  QUESTIONS,
  mapFarReview,
  readFarReview,
  type FarMapping,
  type FarReadResult,
  type FarReview,
  type FarScopeReport,
} from '@rayfin-app/shared';
import { ArrowLeft, ArrowRight, BookOpen, Check, CircleAlert, ClipboardCopy, FileJson, PauseCircle, RotateCcw, ScanSearch, ShieldCheck } from 'lucide-react';
import { useId, useMemo, useRef, useState, type ChangeEvent, type RefObject } from 'react';

import { Button } from '@/components/ui/button';
import { NO_FAR_FILES, type FarFiles, type Loaded } from '@/lib/far-files';
import { farRerunText } from '@/lib/far-rerun-text';
import { cn } from '@/lib/utils';

export interface FarImport {
  review: FarReview;
  mapping: FarMapping;
}

interface FarImportScreenProps {
  files: FarFiles;
  onFilesChange: (update: (current: FarFiles) => FarFiles) => void;
  onBack: () => void;
  /** Opens the guide at the steps for running FAR. */
  onGuide: () => void;
  /** Starts the questionnaire without FAR evidence. */
  onSelfReport: () => void;
  onContinue: (imported: FarImport) => void;
}

async function readJson(file: File): Promise<unknown> {
  try {
    return JSON.parse(await file.text());
  } catch {
    throw new FarImportError(`${file.name} is not valid JSON.`);
  }
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? 'an unknown date'
    : date.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function FarImportScreen({ files, onFilesChange, onBack, onGuide, onSelfReport, onContinue }: FarImportScreenProps) {
  const { findings, inventory } = files;
  const findingsInput = useRef<HTMLInputElement>(null);

  const result = useMemo<FarReadResult | null>(
    () => (findings.status === 'ready' ? readFarReview(findings.value, inventory.status === 'ready' ? inventory.value : undefined) : null),
    [findings, inventory],
  );
  const preview = useMemo<FarImport | null>(
    () => (result?.review ? { review: result.review, mapping: mapFarReview(result.review) } : null),
    [result],
  );

  async function load(event: ChangeEvent<HTMLInputElement>, key: keyof FarFiles) {
    const set = (loaded: Loaded) => onFilesChange((current) => ({ ...current, [key]: loaded }));
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      set({ status: 'ready', fileName: file.name, value: await readJson(file) });
    } catch (error) {
      set({ status: 'error', message: error instanceof FarImportError ? error.message : `${file.name} could not be read.` });
    }
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-600 py-600 lg:py-800">
      <header className="flex items-start gap-400">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
          <ScanSearch aria-hidden className="icon-size-400" />
        </span>
        <div className="flex flex-col gap-100">
          <h1 className="font-heading text-hero-700 leading-hero-700 font-bold tracking-tight">Import a FAR review</h1>
          <p className="text-300 leading-300 text-muted-foreground">
            The{' '}
            <a
              href="https://github.com/microsoft/fabric-architecture-review"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-brand-foreground underline-offset-2 hover:underline"
            >
              Fabric Architecture Review
            </a>{' '}
            reads your tenant read-only and records what it finds. Fabric Doctor turns those findings into answers, so the
            score rests on evidence rather than recollection. Questions FAR cannot see are still asked.
          </p>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-400 md:grid-cols-2">
        <FilePicker
          label="Findings"
          fileHint="findings.json from the FAR output folder"
          required
          loaded={findings}
          inputRef={findingsInput}
          onChange={(e) => void load(e, 'findings')}
        />
        <FilePicker
          label="Workspace inventory"
          fileHint="raw/workspace_inventory.json. Adds item counts, whether groups are used, and why any workspace was skipped. Names and emails are counted, never kept."
          loaded={inventory}
          onChange={(e) => void load(e, 'inventory')}
        />
      </div>

      <p className="flex items-start gap-200 text-200 leading-200 text-muted-foreground">
        <ShieldCheck aria-hidden className="mt-100-nudge icon-size-200 shrink-0 text-brand-foreground" />
        Files are read in your browser. Only the scored assessment and a one-line evidence note per question are saved to your
        account.
      </p>

      {result?.error && (
        <div role="alert" className="flex items-start gap-200 rounded-xl border border-band-critical/40 bg-card px-400 py-300 text-300 leading-300">
          <CircleAlert aria-hidden className="mt-100-nudge icon-size-200 shrink-0 text-band-critical" />
          <div className="flex min-w-0 flex-col gap-200">
            <p className={cn(result.error.code !== 'invalid' && 'font-semibold')}>{result.error.message}</p>
            {result.error.code !== 'invalid' && <EmptyReviewHelp scope={result.scope} noWorkspaces={result.error.code === 'no-workspaces'} />}
          </div>
        </div>
      )}

      {result?.error && result.error.code !== 'invalid' && (
        <NextSteps
          text={farRerunText(result.error.message, result.scope)}
          onImportNew={() => {
            onFilesChange(() => NO_FAR_FILES);
            findingsInput.current?.click();
          }}
          onGuide={onGuide}
          onSelfReport={onSelfReport}
        />
      )}

      {preview && <ImportSummary imported={preview} scope={result?.scope} />}

      <footer className="flex flex-wrap items-center justify-between gap-300 border-t border-border pt-600">
        <Button variant="secondary" onClick={onBack}>
          <ArrowLeft />
          Back
        </Button>
        <Button onClick={() => preview && onContinue(preview)} disabled={!preview}>
          Continue
          <ArrowRight />
        </Button>
      </footer>
    </div>
  );
}

/** Says exactly why nothing was reviewed when the inventory is there, and asks for it when it is not. */
function EmptyReviewHelp({ scope, noWorkspaces }: { scope?: FarScopeReport; noWorkspaces: boolean }) {
  if (scope?.listingError) return <p>{scope.listingError}</p>;
  if (scope && scope.issues.length > 0) {
    return (
      <>
        <ScopeIssues scope={scope} />
      </>
    );
  }
  return (
    <>
      {!scope && (
        <p>
          <strong>To see the exact reason, add workspace_inventory.json</strong> from the raw folder of the same run. findings.json
          does not record it.
        </p>
      )}
      {noWorkspaces && (
        <p>
          FAR skips workspaces on Pro (shared) or Premium Per User capacity, deleted or inactive workspaces, and the built-in admin
          and Capacity Metrics workspaces. A wrong ID in WORKSPACE_IDS has the same effect.
        </p>
      )}
    </>
  );
}

/** What to do about a review that cannot be imported. FAR runs outside this app, so it can only be rerun there. */
function NextSteps({
  text,
  onImportNew,
  onGuide,
  onSelfReport,
}: {
  text: string;
  onImportNew: () => void;
  onGuide: () => void;
  onSelfReport: () => void;
}) {
  const [copy, setCopy] = useState<{ text: string; state: 'copied' | 'manual' } | null>(null);
  // Adding a file changes the steps, so an earlier copy no longer counts.
  const state = copy?.text === text ? copy.state : 'idle';

  async function copySteps() {
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(text);
      setCopy({ text, state: 'copied' });
    } catch {
      // Clipboard access can be blocked inside embedded hosts; let the user copy by hand.
      setCopy({ text, state: 'manual' });
    }
  }

  return (
    <section aria-labelledby="far-next-steps" className="flex flex-col gap-400 rounded-2xl border border-border bg-card p-500 shadow-xs">
      <div className="flex flex-col gap-100">
        <h2 id="far-next-steps" className="text-500 leading-500 font-semibold">
          What to do next
        </h2>
        <p className="text-300 leading-300 text-muted-foreground">
          Fabric Doctor can&apos;t rerun FAR for you. Fix the problem above, run FAR again on your computer or in Fabric, then import
          the new files.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-300">
        <Button onClick={() => void copySteps()}>
          {state === 'copied' ? <Check /> : <ClipboardCopy />}
          {state === 'copied' ? 'Steps copied' : 'Copy steps for rerunning FAR'}
        </Button>
        <Button variant="secondary" onClick={onImportNew}>
          <RotateCcw />
          Import new files
        </Button>
        <Button variant="secondary" onClick={onGuide}>
          <BookOpen />
          Open the FAR guide
        </Button>
        <span className="sr-only" role="status">
          {state === 'copied' ? 'Steps copied to clipboard' : ''}
        </span>
      </div>
      {state === 'manual' && (
        <div className="flex flex-col gap-200">
          <p className="text-300 leading-300">Copying isn&apos;t available here. Select the steps below and copy them.</p>
          <textarea
            readOnly
            value={text}
            onFocus={(event) => event.currentTarget.select()}
            aria-label="Steps for rerunning FAR"
            rows={10}
            className="w-full rounded-lg border border-input bg-background p-300 font-monospace text-200 leading-200"
          />
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-300 border-t border-border pt-400">
        <p className="min-w-0 flex-1 basis-80 text-300 leading-300 text-muted-foreground">
          Can&apos;t rerun FAR now? You can answer the questions yourself. The result will be self-reported, with no FAR evidence.
        </p>
        <Button variant="secondary" onClick={onSelfReport}>
          Answer without FAR
        </Button>
      </div>
    </section>
  );
}

function FilePicker({
  label,
  fileHint,
  required,
  loaded,
  inputRef,
  onChange,
}: {
  label: string;
  fileHint: string;
  required?: boolean;
  loaded: Loaded;
  inputRef?: RefObject<HTMLInputElement | null>;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  const id = useId();
  const ownInput = useRef<HTMLInputElement>(null);
  const input = inputRef ?? ownInput;
  return (
    <div className={cn('flex flex-col gap-300 rounded-2xl border bg-card p-500 shadow-xs', loaded.status === 'ready' ? 'border-primary' : 'border-border')}>
      <div className="flex flex-col gap-100">
        <label htmlFor={id} className="text-400 leading-400 font-semibold">
          {label} {!required && <span className="text-300 font-normal text-muted-foreground">(optional)</span>}
        </label>
        <span className="text-200 leading-200 text-muted-foreground">{fileHint}</span>
      </div>
      <input ref={input} id={id} type="file" accept=".json,application/json" className="sr-only" onChange={onChange} />
      <div className="flex flex-wrap items-center gap-300">
        <Button variant="secondary" onClick={() => input.current?.click()} aria-describedby={`${id}-state`}>
          <FileJson />
          {loaded.status === 'ready' ? 'Replace file' : 'Choose file'}
        </Button>
        <span id={`${id}-state`} className={cn('min-w-0 truncate text-300 leading-300', loaded.status === 'error' ? 'text-band-critical' : 'text-muted-foreground')}>
          {loaded.status === 'ready' ? loaded.fileName : loaded.status === 'error' ? loaded.message : 'No file chosen'}
        </span>
      </div>
    </div>
  );
}

function ScopeIssues({ scope }: { scope: FarScopeReport }) {
  return (
    <ul className="flex list-disc flex-col gap-100 pl-500 wrap-anywhere">
      {scope.issues.map((issue) => (
        <li key={issue.message}>{issue.message}</li>
      ))}
    </ul>
  );
}

function ImportSummary({ imported, scope }: { imported: FarImport; scope?: FarScopeReport }) {
  const { review, mapping } = imported;
  const evidence = Object.values(mapping.evidence);
  const verified = evidence.filter((e) => e.kind === 'verified').length;
  const bounded = evidence.filter((e) => e.kind === 'bounded').length;
  const selfReported = QUESTIONS.length - verified - bounded;
  const capacityById = new Map(review.capacities.map((c) => [c.id, c]));

  return (
    <section aria-label="FAR review summary" className="flex flex-col gap-500 rounded-2xl border border-border bg-card p-600 shadow-sm">
      <div className="flex flex-col gap-100">
        <h2 className="text-500 leading-500 font-semibold">Review from {formatDate(review.capturedAt)}</h2>
        <p className="text-300 leading-300 text-muted-foreground">
          {review.findings.length} findings. Scored controls: {mapping.controls.pass} passed, {mapping.controls.fail} failed,{' '}
          {mapping.controls.notAssessed} not assessed.
        </p>
      </div>

      <dl className="grid grid-cols-3 gap-300">
        {[
          { label: 'Answered by evidence', value: verified, hint: 'pre-filled' },
          { label: 'Narrowed by evidence', value: bounded, hint: 'some answers ruled out' },
          { label: 'Self-reported', value: selfReported, hint: 'FAR cannot see these' },
        ].map((stat) => (
          <div key={stat.label} className="flex flex-col rounded-xl bg-muted/60 px-400 py-300">
            <dt className="text-200 leading-200 text-muted-foreground">{stat.label}</dt>
            <dd className="font-numeric text-hero-700 leading-hero-700 font-bold tabular-nums">{stat.value}</dd>
            <dd className="text-200 leading-200 text-muted-foreground">{stat.hint}</dd>
          </div>
        ))}
      </dl>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-300 leading-300">
          <caption className="sr-only">Workspaces in the review</caption>
          <thead>
            <tr className="border-b border-border text-200 leading-200 text-muted-foreground">
              <th scope="col" className="py-200 pr-400 font-semibold">Workspace</th>
              <th scope="col" className="py-200 pr-400 font-semibold">Declared</th>
              <th scope="col" className="py-200 pr-400 font-semibold">Capacity</th>
              <th scope="col" className="py-200 font-semibold">Items</th>
            </tr>
          </thead>
          <tbody>
            {review.workspaces.map((ws) => {
              const capacity = ws.capacityId ? capacityById.get(ws.capacityId) : undefined;
              const paused = mapping.pausedWorkspaces.includes(ws.name);
              const items = review.inventory?.workspaces[ws.id];
              const itemCount = items ? Object.values(items.itemTypes).reduce((a, b) => a + b, 0) : undefined;
              return (
                <tr key={ws.id} className="border-b border-border last:border-b-0">
                  <td className="py-200 pr-400 font-semibold">{ws.name}</td>
                  <td className="py-200 pr-400">
                    {ws.environment === 'production' ? 'Production' : ws.environment === 'nonproduction' ? 'Non-production' : 'Not declared'}
                  </td>
                  <td className="py-200 pr-400">
                    <span className="flex flex-wrap items-center gap-200">
                      {capacity ? [capacity.name, capacity.sku && `(${capacity.sku})`].filter(Boolean).join(' ') : '—'}
                      {paused && (
                        <span className="flex items-center gap-100 rounded-full bg-band-attention/15 px-200 text-200 leading-200 font-semibold text-band-attention">
                          <PauseCircle aria-hidden className="icon-size-100" />
                          Paused
                        </span>
                      )}
                    </span>
                  </td>
                  <td className="py-200 font-numeric tabular-nums">{itemCount ?? '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {scope && (scope.listingError || scope.issues.length > 0) && (
        <div className="flex items-start gap-200 rounded-xl bg-band-attention/10 px-400 py-300 text-300 leading-300">
          <CircleAlert aria-hidden className="mt-100-nudge icon-size-200 shrink-0 text-band-attention" />
          <div className="flex min-w-0 flex-col gap-200">
            {scope.listingError ? (
              <p>{scope.listingError} The review is imported without item and access counts.</p>
            ) : (
              <>
                <p className="font-semibold">FAR did not fully cover the workspaces you asked for</p>
                <ScopeIssues scope={scope} />
              </>
            )}
          </div>
        </div>
      )}
      {mapping.pausedWorkspaces.length > 0 && (
        <p className="flex items-start gap-200 rounded-xl bg-band-attention/10 px-400 py-300 text-300 leading-300">
          <PauseCircle aria-hidden className="mt-100-nudge icon-size-200 shrink-0 text-band-attention" />
          FAR could not read item contents in {mapping.pausedWorkspaces.join(', ')} because the capacity is paused. Checks there are
          shown as not assessed, never as passed. Resume the capacity and rerun FAR for full coverage.
        </p>
      )}
      {!review.workspaces.some((w) => w.environment === 'production') && (
        <p className="flex items-start gap-200 rounded-xl bg-band-attention/10 px-400 py-300 text-300 leading-300">
          <CircleAlert aria-hidden className="mt-100-nudge icon-size-200 shrink-0 text-band-attention" />
          No workspace was declared as production in FAR, so production checks (source control, deployment, labels) were skipped.
          Declare production workspaces in FAR's config/policy.yaml and rerun it.
        </p>
      )}
    </section>
  );
}
