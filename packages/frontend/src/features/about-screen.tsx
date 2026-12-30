import {
  CATEGORIES,
  CRITICAL_OVERRIDES,
  HEALTH_BANDS,
  QUESTIONS,
  SUPPORTED_FAR_PROFILES,
  evaluateAssessment,
  type AnswerScore,
  type AssessmentAnswers,
} from '@rayfin-app/shared';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookA,
  BookOpen,
  ChevronDown,
  Calculator,
  ClipboardCheck,
  Cloud,
  Compass,
  Database,
  FlaskConical,
  Laptop,
  Lightbulb,
  ListChecks,
  Map as MapIcon,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  Target,
  Terminal,
} from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { BUILDER_URL } from '@/components/app-footer';
import { StatusBadge } from '@/components/status';
import { Button } from '@/components/ui/button';
import { FindingCard } from '@/features/findings-panel';
import { CATEGORY_ICONS, MATURITY_LABELS, STATUS_TONE } from '@/lib/tones';
import { cn } from '@/lib/utils';

const SECTIONS = [
  { id: 'quick-start', label: 'How to use it?' },
  { id: 'what', label: 'What it is' },
  { id: 'far', label: 'FAR explained' },
  { id: 'run-far', label: 'Step 1: Run FAR (local or Fabric)' },
  { id: 'import', label: 'Step 2: Import and review' },
  { id: 'results', label: 'Step 3: Use the results' },
  { id: 'interpret', label: 'How to interpret results' },
  { id: 'scoring', label: 'How scoring works' },
  { id: 'examples', label: 'Worked examples' },
  { id: 'answering', label: 'Answering well' },
  { id: 'effective', label: 'Effective usage' },
  { id: 'glossary', label: 'Glossary' },
  { id: 'guardrails', label: 'Guardrails' },
  { id: 'limitations', label: 'Limitations and caveats' },
  { id: 'disclaimer', label: 'Disclaimer' },
  { id: 'data', label: 'Your data and where it lives' },
] as const;

const FAR_REPO = 'https://github.com/microsoft/fabric-architecture-review';

function answerAll(score: AnswerScore, overrides: AssessmentAnswers = {}): AssessmentAnswers {
  return { ...Object.fromEntries(QUESTIONS.map((q) => [q.id, score])), ...overrides };
}

/** Example estates, scored live by the real engine so the numbers can never drift from the app. */
const EXAMPLES = [
  {
    name: 'Good practice throughout',
    story: 'Every answer is "Good" (3): separate dev and prod workspaces, group-based access, Git integration, scheduled table maintenance, and so on.',
    answers: answerAll(3),
  },
  {
    name: 'Still developing',
    story: 'Every answer is "Developing" (2). Basics exist, but they are applied inconsistently across the estate.',
    answers: answerAll(2),
  },
  {
    name: 'Mature, with one serious gap',
    story: 'Every answer is "Mature" (4) except workspace access, where most people are Admins or Members (0). That single gap is a critical finding.',
    answers: answerAll(4, { 'security-workspace-access': 0 }),
  },
].map((example) => ({ ...example, result: evaluateAssessment(example.answers) }));

const EXAMPLE_QUESTION = QUESTIONS.find((q) => q.id === 'security-workspace-access')!;
const EXAMPLE_FINDING = evaluateAssessment(answerAll(4, { [EXAMPLE_QUESTION.id]: 0 })).findings[0];

const BAND_RANGES = HEALTH_BANDS.map((band, index) => ({
  status: band.status,
  range: index === 0 ? `${band.minimum}–100` : `${band.minimum}–${HEALTH_BANDS[index - 1].minimum - 1}`,
}));

/** The curiosity question and one-line answer shown on each guide card before it is opened. */
const SECTION_TEASERS: Record<string, { question: string; teaser: string }> = {
  what: {
    question: 'What exactly does Fabric Doctor check?',
    teaser: `${QUESTIONS.length} practices across six weighted areas, scored 0 to 100, with findings and a 30/60/90-day roadmap.`,
  },
  far: {
    question: 'What is FAR, and why is it better than memory?',
    teaser: 'A Microsoft accelerator that checks 75 rules against your real tenant, read-only.',
  },
  'run-far': {
    question: 'Local or Fabric mode: which one is for me?',
    teaser: 'Same files either way. One creates nothing in the tenant; the other keeps history there.',
  },
  import: {
    question: 'What happens when I import a FAR review?',
    teaser: 'Answers FAR can prove are filled in, answers it rules out are locked, and you answer the rest.',
  },
  results: {
    question: 'I have a score. Now what?',
    teaser: 'Turn findings into a 30/60/90-day plan, test fixes in What-if and share a summary.',
  },
  interpret: {
    question: 'Can a score of 95 still need attention?',
    teaser: 'Yes. One critical gap caps the band, and the band matters more than the number.',
  },
  scoring: {
    question: 'How is the score worked out?',
    teaser: 'Six weighted areas, five health bands and a cap for critical gaps.',
  },
  examples: {
    question: 'What do real results look like?',
    teaser: 'Three examples scored live: 74, 52 and 95, and why the 95 is not the healthiest.',
  },
  answering: {
    question: 'How do I answer honestly when I am not sure?',
    teaser: 'Describe what is true in production today, not what is planned.',
  },
  effective: {
    question: 'How do teams get the most out of it?',
    teaser: 'Better evidence going in, and better use of the results coming out.',
  },
  glossary: {
    question: 'What does that term mean?',
    teaser: 'Plain-word definitions of every term in the app and in FAR.',
  },
  guardrails: {
    question: 'What will Fabric Doctor never do?',
    teaser: 'Connect to your tenant, keep FAR files, or treat missing evidence as a pass.',
  },
  limitations: {
    question: 'Where can it be wrong?',
    teaser: 'What it cannot see, and when your judgement should outrank the score.',
  },
  disclaimer: {
    question: 'Who is behind this, and is it official?',
    teaser: 'Not a Microsoft product. Every recommendation links to Microsoft Learn.',
  },
  data: {
    question: 'Where does my data go?',
    teaser: 'Into a database in your own Fabric tenant. FAR files never leave your browser.',
  },
};

interface GuideState {
  isOpen: (id: string) => boolean;
  toggle: (id: string) => void;
}

const GuideContext = createContext<GuideState>({ isOpen: () => true, toggle: () => {} });

/** A guide section: a teaser card with a question and a one-line answer that opens in place to the full content. */
function Section({ id, icon, title, children }: { id: string; icon: ReactNode; title: string; children: ReactNode }) {
  const { isOpen, toggle } = useContext(GuideContext);
  const open = isOpen(id);
  const teaser = SECTION_TEASERS[id];
  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      className={cn(
        'scroll-mt-20 flex flex-col',
        open ? 'gap-400 md:col-span-2' : 'rounded-2xl border border-border bg-card shadow-xs transition-colors hover:border-primary/60',
      )}
    >
      <h2 id={`${id}-heading`} className="font-heading">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-body`}
          onClick={() => toggle(id)}
          className={cn(
            'flex w-full items-start gap-300 rounded-2xl text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
            !open && 'p-500',
          )}
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">{icon}</span>
          <span className="flex min-w-0 flex-1 flex-col gap-100">
            <span
              className={cn(
                open
                  ? 'text-600 leading-600 font-bold tracking-tight'
                  : 'text-200 leading-200 font-semibold tracking-wide text-muted-foreground uppercase',
              )}
            >
              {title}
            </span>
            {teaser && !open && (
              <>
                <span className="text-500 leading-500 font-bold tracking-tight">{teaser.question}</span>
                <span className="font-sans text-300 leading-300 font-normal text-muted-foreground">{teaser.teaser}</span>
              </>
            )}
          </span>
          <ChevronDown
            aria-hidden
            className={cn('mt-100 icon-size-300 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')}
          />
        </button>
      </h2>
      {open && (
        <div id={`${id}-body`} className="flex flex-col gap-400">
          {children}
        </div>
      )}
    </section>
  );
}

function GuideGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-300">
      <h2 className="text-200 leading-200 font-bold tracking-wide text-brand-foreground uppercase">{title}</h2>
      <div className="grid grid-cols-1 gap-400 md:grid-cols-2">{children}</div>
    </div>
  );
}

function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('rounded-2xl border border-border bg-card p-500 shadow-xs md:p-600', className)}>{children}</div>;
}

function Strong({ children }: { children: ReactNode }) {
  return <strong className="font-semibold">{children}</strong>;
}

function Code({ children }: { children: ReactNode }) {
  return <code className="rounded bg-muted px-100 font-monospace text-[0.92em]">{children}</code>;
}

function CodeBlock({ label, children }: { label: string; children: string }) {
  return (
    <figure className="flex flex-col gap-100">
      <figcaption className="text-200 leading-200 font-semibold text-muted-foreground">{label}</figcaption>
      <pre className="overflow-x-auto rounded-xl bg-foreground px-400 py-300 font-monospace text-200 leading-300 text-background">
        <code>{children}</code>
      </pre>
    </figure>
  );
}

function Bullets({ children }: { children: ReactNode }) {
  return <ul className="flex list-disc flex-col gap-200 pl-500 text-300 leading-300">{children}</ul>;
}

function Steps({ steps }: { steps: { title: string; body: ReactNode }[] }) {
  return (
    <ol className="flex flex-col gap-300">
      {steps.map((step, index) => (
        <li key={step.title} className="flex gap-300">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary font-numeric text-200 font-bold text-primary-foreground">
            {index + 1}
          </span>
          <span className="flex min-w-0 flex-col gap-100">
            <span className="text-300 leading-300 font-semibold">{step.title}</span>
            <span className="text-300 leading-300 text-muted-foreground">{step.body}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

type FarMode = 'local' | 'fabric';

const FAR_MODES: { id: FarMode; title: string; tagline: string; icon: ReactNode; bestFor: string }[] = [
  {
    id: 'local',
    title: 'Option A: Local mode',
    tagline: 'Run FAR on your own computer',
    icon: <Laptop aria-hidden className="icon-size-400" />,
    bestFor: 'One-off reviews, consultants visiting a client, and trying FAR for the first time.',
  },
  {
    id: 'fabric',
    title: 'Option B: Fabric mode',
    tagline: "Deploy FAR into the client's tenant",
    icon: <Cloud aria-hidden className="icon-size-400" />,
    bestFor: 'Repeat or scheduled reviews owned by the client, and teams that cannot install tools locally.',
  },
];

const MODE_COMPARISON: { aspect: string; local: ReactNode; fabric: ReactNode }[] = [
  { aspect: 'Where it runs', local: 'Your computer (Python)', fabric: 'Notebooks and a pipeline in a Fabric workspace' },
  { aspect: 'Who it signs in as', local: 'You, through the Azure CLI', fabric: "The notebook's identity, or a service principal" },
  {
    aspect: 'What it creates in the tenant',
    local: <Strong>Nothing</Strong>,
    fabric: (
      <>
        <Strong>A Lakehouse, notebooks, a pipeline and Variable Libraries</Strong>, plus a Power BI report if enabled
      </>
    ),
  },
  {
    aspect: 'Which tenant',
    local: 'Any tenant you are a member or guest of',
    fabric: 'Only the tenant that hosts the FAR workspace, so deploy it inside the tenant being reviewed',
  },
  { aspect: 'Capacity', local: 'None to run FAR, but the workspaces it reviews must be on Fabric, Premium or Trial capacity', fabric: 'Runs on an active Fabric capacity in that tenant' },
  { aspect: 'Setup', local: 'About 20 minutes', fabric: 'About 30 minutes, then reusable and schedulable' },
  { aspect: 'Review history', local: 'Folders on your disk', fabric: "Kept in FAR's Lakehouse, with a change view between runs" },
  {
    aspect: 'Files to import',
    local: (
      <>
        Your output folder: <Code>findings.json</Code>, <Code>raw/workspace_inventory.json</Code>
      </>
    ),
    fabric: (
      <>
        Lakehouse <Code>Files/far/&lt;run-id&gt;/</Code>: the same two files
      </>
    ),
  },
];

type Shell = 'unix' | 'windows';

const SHELLS: { id: Shell; label: string }[] = [
  { id: 'unix', label: 'macOS or Linux' },
  { id: 'windows', label: 'Windows (PowerShell)' },
];

const INSTALL_COMMANDS: Record<Shell, string> = {
  unix: `git clone --branch v2026.12.0 ${FAR_REPO}.git far
cd far
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env.far`,
  windows: String.raw`git clone --branch v2026.12.0 ${FAR_REPO}.git far
cd far
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env.far`,
};

const RUN_COMMANDS: Record<Shell, string> = {
  unix: `az login --tenant <tenant-id>
bash scripts/bash/01_collect.sh && bash scripts/bash/02_analyze.sh`,
  windows: String.raw`az login --tenant <tenant-id>
.\scripts\powershell\01_collect.ps1
.\scripts\powershell\02_analyze.ps1`,
};

/** Prints why FAR skipped a workspace, from the collected inventory. */
const EXCLUDED_COMMANDS: Record<Shell, string> = {
  unix: `python -c "import json; d = json.load(open('output/far/contoso/raw/workspace_inventory.json', encoding='utf-8')); print([w for w in d['excludedWorkspaces'] if w['id'].lower() == '<workspace-id>'.lower()])"`,
  windows: String.raw`(Get-Content output\far\contoso\raw\workspace_inventory.json -Raw | ConvertFrom-Json).excludedWorkspaces | Where-Object id -eq '<workspace-id>'`,
};

const TENANT_ID_COMMAND = 'az account show --query tenantId -o tsv';
const WORKSPACE_LIST_COMMAND =
  'az rest --method get --resource "https://api.fabric.microsoft.com" --url "https://api.fabric.microsoft.com/v1/workspaces" --query "value[].{name:displayName,workspaceId:id,capacityId:capacityId}" -o table';

/** Quick ways to find the IDs FAR asks for. Used by both FAR modes, and linked to as #find-ids. */
function FindIds() {
  const link = 'font-semibold text-brand-foreground underline-offset-2 hover:underline';
  return (
    <div id="find-ids" className="scroll-mt-20 flex flex-col gap-400 rounded-2xl border border-border p-500">
      <div className="flex flex-col gap-100">
        <h3 className="text-400 leading-400 font-semibold">Find your tenant ID and workspace IDs</h3>
        <p className="text-300 leading-300 text-muted-foreground">
          Both are GUIDs: 32 letters and digits in the pattern <Code>xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx</Code>. Start in the{' '}
          <a href="https://app.fabric.microsoft.com" target="_blank" rel="noopener noreferrer" className={link}>
            Fabric portal
          </a>
          , signed in to the tenant you are reviewing.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-400 md:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-200">
          <h4 className="text-300 leading-300 font-semibold">Tenant ID</h4>
          <ol className="flex list-decimal flex-col gap-100 pl-500 text-300 leading-300">
            <li>
              Select <Strong>?</Strong> (Help &amp; Support) at the top right, then <Strong>About</Strong>.
            </li>
            <li>
              Find <Strong>Tenant URL</Strong>. The tenant ID is the part after <Code>ctid=</Code>.
            </li>
          </ol>
          <p className="text-300 leading-300 text-muted-foreground">
            Only know the organisation&apos;s domain? Open{' '}
            <Code>login.microsoftonline.com/&lt;domain&gt;/v2.0/.well-known/openid-configuration</Code> in a browser. The tenant ID
            is the GUID in <Code>issuer</Code>.
          </p>
        </div>
        <div className="flex min-w-0 flex-col gap-200">
          <h4 className="text-300 leading-300 font-semibold">Workspace ID</h4>
          <ol className="flex list-decimal flex-col gap-100 pl-500 text-300 leading-300">
            <li>Open the workspace in the Fabric portal.</li>
            <li>
              In the browser&apos;s address bar, copy the GUID between <Code>/groups/</Code> and the next <Code>/</Code>.
            </li>
          </ol>
          <p className="text-300 leading-300 text-muted-foreground">
            If the address says <Code>/groups/me/</Code>, you are in My workspace. Open a shared workspace instead.
          </p>
        </div>
      </div>

      <p className="text-300 leading-300">
        <Strong>Or use the Azure CLI</Strong>, after <Code>az login</Code>. The commands are the same on every operating system.
      </p>
      <CodeBlock label="Tenant ID of the account you are signed in with">{TENANT_ID_COMMAND}</CodeBlock>
      <CodeBlock label="Names, IDs and capacity IDs of the workspaces you can access">{WORKSPACE_LIST_COMMAND}</CodeBlock>
    </div>
  );
}

function LocalModeSteps() {
  const [shell, setShell] = useState<Shell>('unix');
  const label = SHELLS.find((s) => s.id === shell)!.label;
  return (
    <>
      <p className="text-300 leading-300">
        FAR runs on your computer with your own sign-in, reads metadata only and <Strong>creates nothing in the tenant</Strong>.
        Choose your operating system to see the matching commands. FAR&apos;s{' '}
        <a href={`${FAR_REPO}/blob/main/docs/local-review.md`} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-foreground underline-offset-2 hover:underline">
          local review guide
        </a>{' '}
        has the same steps.
      </p>

      <div role="group" aria-label="Operating system" className="flex w-fit flex-wrap gap-100 rounded-xl bg-muted p-100">
        {SHELLS.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={shell === option.id}
            onClick={() => setShell(option.id)}
            className={cn(
              'h-9 rounded-lg px-300 text-[length:var(--text-300)] font-semibold whitespace-nowrap transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
              shell === option.id ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-200">
        <h3 className="text-400 leading-400 font-semibold">You need</h3>
        <Bullets>
          <li>
            Python 3.11 or later, Git, and the Azure CLI
            {shell === 'windows' ? ', run from a PowerShell window' : ''}.
          </li>
          <li>
            An account in the tenant. <Strong>Fabric Administrator</Strong> gives full coverage, including tenant settings. Without
            it, use workspace <Strong>Admin</Strong> on the workspaces to review: Admin is needed for the Git check, and Member or
            higher to read semantic model, pipeline and notebook definitions (Viewer is not enough).
          </li>
          <li>
            The IDs of the workspaces to review, and which of them are production. Each must be on a{' '}
            <Strong>Fabric, Premium or Trial capacity</Strong>: FAR skips Pro (shared) and Premium Per User workspaces.
          </li>
        </Bullets>
      </div>

      <CodeBlock label={`1. Install FAR, outside any project folder (${label})`}>{INSTALL_COMMANDS[shell]}</CodeBlock>
      {shell === 'windows' && (
        <p className="text-300 leading-300 text-muted-foreground">
          If PowerShell refuses to run <Code>Activate.ps1</Code> because scripts are disabled, run{' '}
          <Code>Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass</Code> in the same window first. It applies to that
          window only.
        </p>
      )}

      <div className="flex flex-col gap-200">
        <h3 className="text-400 leading-400 font-semibold">2. Set the scope in .env.far</h3>
        <Bullets>
          <li>
            <Code>TENANT_ID</Code>: the tenant you are reviewing.{' '}
            <a href="#find-ids" className="font-semibold text-brand-foreground underline-offset-2 hover:underline">
              Where to find the IDs
            </a>
          </li>
          <li>
            <Code>WORKSPACE_IDS</Code>: comma-separated workspace IDs. Start with one or two. Leaving it empty reviews every
            workspace you can see. Keep a single <Code>WORKSPACE_IDS</Code> line in the file.
          </li>
          <li>
            <Code>OUTPUT_DIR</Code>: a folder per engagement, for example <Code>output/far/contoso</Code>.
          </li>
        </Bullets>
      </div>

      <div className="flex flex-col gap-200">
        <h3 className="text-400 leading-400 font-semibold">3. Declare production workspaces</h3>
        <p className="text-300 leading-300">
          In <Code>config/policy.yaml</Code>, list production workspace IDs under <Code>production_workspace_ids</Code> and the
          rest under <Code>nonproduction_workspace_ids</Code>.{' '}
          <Strong>Without this, FAR skips its production checks</Strong> (source control, deployment, labels, endorsement, OneLake
          roles) and Fabric Doctor can pre-fill much less.
        </p>
        <p className="text-300 leading-300 text-muted-foreground">
          <Code>production_capacity_ids</Code> declares every reviewed workspace on that capacity instead. It has no effect on a
          workspace that is on another capacity, and a workspace listed by ID always takes priority.
        </p>
      </div>

      <CodeBlock label={`4. Sign in and run (${label})`}>{RUN_COMMANDS[shell]}</CodeBlock>
      {shell === 'windows' && (
        <p className="text-300 leading-300 text-muted-foreground">
          Run the two scripts one at a time and stop if the first reports a failure.
        </p>
      )}

      <div className="flex flex-col gap-200">
        <h3 className="text-400 leading-400 font-semibold">5. Check before you import</h3>
        <p className="text-300 leading-300">
          In the output of the collect script, find <Code>Workspace inventory: N workspace(s) in review scope</Code>.{' '}
          <Strong>N should match the number of workspaces you listed.</Strong> If it is 0, stop: the scripts still finish without
          an error, but the review is empty and Fabric Doctor will refuse it.
        </p>
        <p className="text-300 leading-300">
          Import both files and Fabric Doctor names each skipped workspace, the reason and the fix. To check without importing, run
          the command below with your <Code>OUTPUT_DIR</Code> and workspace ID:
        </p>
        <Bullets>
          <li>
            <Code>isOnDedicatedCapacity</Code> is false: the workspace is on Pro (shared) capacity.
          </li>
          <li>
            <Code>capacitySku</Code> is <Code>PP3</Code>, or <Code>isOnPremiumPerUserCapacity</Code> is true: it is on Premium Per
            User.
          </li>
          <li>
            <Code>state</Code> is not Active: it is deleted or inactive.
          </li>
          <li>Nothing is returned: check the workspace ID and that you signed in to the right tenant.</li>
        </Bullets>
        <p className="text-300 leading-300">
          Move the workspace to a Fabric or Premium capacity, or choose another one, then run both scripts again.
        </p>
      </div>
      <CodeBlock label={`Why was a workspace skipped? (${label})`}>{EXCLUDED_COMMANDS[shell]}</CodeBlock>

      <CodeBlock label="6. Optional: FAR's own readable report (any operating system)">{`python -m reports.render_report --findings output/far/contoso/findings.json --out output/far/contoso/report.md --raw-dir output/far/contoso/raw`}</CodeBlock>
      <p className="text-300 leading-300 text-muted-foreground">
        Replace <Code>output/far/contoso</Code> with your <Code>OUTPUT_DIR</Code>. Open <Code>report.md</Code> in any Markdown
        viewer. Fabric Doctor does not need it.
      </p>

      <p className="flex items-start gap-200 rounded-xl bg-muted p-400 text-300 leading-300">
        <Lightbulb aria-hidden className="mt-100-nudge icon-size-200 shrink-0 text-brand-foreground" />
        <span>
          The two files to import are in your output folder: <Code>findings.json</Code> and{' '}
          <Code>raw/workspace_inventory.json</Code>.{' '}
          {shell === 'windows'
            ? 'In the file picker, paste the folder path into the address bar to jump straight to it.'
            : 'On a Mac, press Cmd+Shift+G in the file picker to type the folder path.'}{' '}
          Keep the output folder out of source control: it holds tenant metadata.
        </span>
      </p>
    </>
  );
}

function FabricModeSteps() {
  return (
    <>
      <p className="text-300 leading-300">
        FAR is installed as items in a workspace <Strong>inside the tenant you are reviewing</Strong> and runs there as a
        pipeline. No local installation is needed. Follow FAR's{' '}
        <a href={`${FAR_REPO}/blob/main/fabric/DEPLOYMENT.md`} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-foreground underline-offset-2 hover:underline">
          Fabric deployment guide
        </a>{' '}
        for the full detail; the steps that matter for Fabric Doctor are below.
      </p>

      <div className="flex flex-col gap-200">
        <h3 className="text-400 leading-400 font-semibold">You need</h3>
        <Bullets>
          <li>
            A workspace in the reviewed tenant on an <Strong>active</Strong> Fabric capacity. Use a dedicated workspace: FAR
            leaves it out of its own review.
          </li>
          <li>
            <Strong>Contributor or higher</Strong> on that workspace to deploy. The identity that runs the review needs the same
            roles as in local mode: <Strong>Fabric Administrator</Strong> for tenant settings, workspace <Strong>Admin</Strong>{' '}
            for the Git check, and Member or higher to read definitions.
          </li>
          <li>Agreement from the tenant owner, because this creates items and uses their capacity.</li>
        </Bullets>
      </div>

      <Steps
        steps={[
          {
            title: 'Import and run setup',
            body: (
              <>
                Download <Code>fabric/setup.ipynb</Code> from the FAR release, then in the workspace choose{' '}
                <Strong>Import › Notebook</Strong>. Set <Code>RELEASE_TAG</Code> to <Code>v2026.12.0</Code> and{' '}
                <Code>DEPLOY_ONTOLOGY</Code> to <Code>&quot;false&quot;</Code> for a first run, then select <Strong>Run all</Strong>.
                Setup creates the Lakehouse, notebooks, pipeline and Variable Libraries. It does not run a review.
              </>
            ),
          },
          {
            title: 'Declare production workspaces',
            body: (
              <>
                In the <Code>FAR_Thresholds</Code> Variable Library, set <Code>scope__production_workspace_ids</Code> and{' '}
                <Code>scope__nonproduction_workspace_ids</Code>.{' '}
                <Strong>Without this, FAR skips its production checks</Strong> and Fabric Doctor can pre-fill much less.
              </>
            ),
          },
          {
            title: 'Run a scoped review',
            body: (
              <>
                Open <Strong>Fabric Arch Review Pipeline</Strong> and select <Strong>Run</Strong>. Set <Code>WORKSPACE_IDS</Code>{' '}
                to one or two workspace IDs to start; <Strong>leaving it blank reviews every workspace the identity can see</Strong>.
                Each workspace must be on a Fabric, Premium or Trial capacity, and cannot be the one FAR is installed in. Wait for
                Collect, Analyze, Report and Gold to finish, and check that the Collect output does not say{' '}
                <Code>0 workspace(s) in review scope</Code>. FAR&apos;s own results are then in the{' '}
                <Strong>Fabric Arch Review - Governance</Strong> Power BI report and in <Code>report.md</Code> in the run folder.
              </>
            ),
          },
          {
            title: 'Download the two files',
            body: (
              <>
                In FAR&apos;s Lakehouse, open <Code>Files › far</Code> and the folder for the run (its run ID). Download{' '}
                <Code>findings.json</Code> and <Code>raw/workspace_inventory.json</Code>, then import them here exactly as in local
                mode.
              </>
            ),
          },
        ]}
      />

      <p className="flex items-start gap-200 rounded-xl bg-muted p-400 text-300 leading-300">
        <Lightbulb aria-hidden className="mt-100-nudge icon-size-200 shrink-0 text-brand-foreground" />
        <span>
          FAR&apos;s Lakehouse and report hold review metadata about every workspace in scope. Limit that workspace to the review
          team, and never give workspace owners a role on it. Fabric mode also gives you FAR&apos;s own Power BI report; Fabric
          Doctor adds the scored health check, findings and roadmap on top.
        </span>
      </p>
    </>
  );
}

const FAR_DIMENSIONS: { name: string; examples: string }[] = [
  { name: 'Architecture', examples: 'Workspace boundaries, capacity hosting, storage modes, pipeline and notebook contracts, dependencies' },
  { name: 'Governance', examples: 'Administrator continuity, naming, documentation, endorsement, sensitivity labels' },
  { name: 'Operations', examples: 'Source control, deployment pipelines, capacity state and SKU fit' },
  { name: 'Reliability', examples: 'Production concentration, pipeline failure paths, dependencies on non-production, recovery readiness' },
  { name: 'Security', examples: 'Sharing, direct access, tenant settings, network controls, OneLake roles, semantic-model RLS and OLS' },
];

const FAR_PHASES: { title: string; body: ReactNode }[] = [
  {
    title: 'Configure',
    body: 'You choose the workspaces in scope and declare which are production, plus any requirements you want checked. FAR never guesses these from names.',
  },
  {
    title: 'Collect',
    body: (
      <>
        FAR reads metadata from the Fabric and Power BI APIs for the workspaces in scope and saves it in the <Code>raw/</Code>{' '}
        folder.
      </>
    ),
  },
  {
    title: 'Analyze',
    body: (
      <>
        Each of the 75 rules is checked: workspace rules per workspace, capacity rules per capacity, tenant rules once. The result
        is <Code>findings.json</Code>, <Strong>the file Fabric Doctor imports</Strong>.
      </>
    ),
  },
  {
    title: 'Report (optional for Fabric Doctor)',
    body: (
      <>
        FAR renders its own readable report, <Code>report.md</Code>, with its score and a table of every rule. In Fabric mode a
        Power BI report is built as well.
      </>
    ),
  },
];

const FAR_OUTPUTS: { file: string; what: string; use: ReactNode }[] = [
  { file: 'findings.json', what: 'Every rule result, one row per rule and workspace, capacity or tenant', use: <Strong>Import (required)</Strong> },
  {
    file: 'raw/workspace_inventory.json',
    what: 'The workspaces, their items and who has access',
    use: <Strong>Import (recommended)</Strong>,
  },
  { file: 'report.md', what: "FAR's own readable report", use: 'Read alongside, or share with the review team' },
  { file: 'raw/ (other files)', what: 'The collected metadata behind each finding', use: 'Not needed' },
  { file: 'review_config.json, run_manifest.json', what: 'The settings and FAR version used for the run', use: 'Not needed' },
];

const FAR_STATUSES: { status: string; meaning: string }[] = [
  { status: 'pass', meaning: 'The control was checked and met.' },
  { status: 'fail', meaning: 'The control was checked and not met. The finding names the workspace and a recommendation.' },
  { status: 'info', meaning: 'A signal: something worth a look. It never passes, fails or changes the score.' },
  { status: 'not_applicable', meaning: 'The rule does not apply, for example a production-only rule on a development workspace.' },
  { status: 'unknown', meaning: 'A requirement was not declared, so FAR could not judge it. Declare it and rerun.' },
  {
    status: 'missing_evidence',
    meaning: 'FAR could not read what it needed, for example without permission or on a paused capacity. Not a pass.',
  },
];

/** A primer on FAR for people who have never used it: what it is, how a run works, what it produces and how to read it. */
function FarExplainedSection() {
  return (
    <Section id="far" icon={<BookOpen aria-hidden className="icon-size-300" />} title="FAR explained: what it is and how it works">
      <Card className="flex flex-col gap-600 text-300 leading-300">
        <div className="flex flex-col gap-200">
          <p>
            The{' '}
            <a href={FAR_REPO} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-foreground underline-offset-2 hover:underline">
              Fabric Architecture Review (FAR)
            </a>{' '}
            is an open-source solution accelerator published by Microsoft. It inspects how a Fabric estate is built and
            configured, checks it against <Strong>75 rules</Strong>, and explains each finding with a next action.
          </p>
          <Bullets>
            <li>
              <Strong>It reads metadata only:</Strong> workspaces, items, roles, settings and structure. It does not read business
              data, notebook code, DAX or M expressions, parameter values or secrets.
            </li>
            <li>
              <Strong>It is not an official Microsoft product</Strong> and comes with no support. Check its results before acting on
              them.
            </li>
            <li>
              <Strong>Fabric Doctor does not run FAR for you.</Strong> You run it (Step 1), then bring its output here (Step 2).
            </li>
          </Bullets>
        </div>

        <div className="flex flex-col gap-200">
          <h3 className="text-400 leading-400 font-semibold">What it checks</h3>
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[32rem] text-left">
              <caption className="sr-only">FAR review dimensions</caption>
              <thead className="bg-muted">
                <tr>
                  <th scope="col" className="px-400 py-200 font-semibold">
                    Dimension
                  </th>
                  <th scope="col" className="px-400 py-200 font-semibold">
                    Examples
                  </th>
                </tr>
              </thead>
              <tbody>
                {FAR_DIMENSIONS.map((row) => (
                  <tr key={row.name} className="border-t border-border align-top">
                    <th scope="row" className="px-400 py-200 font-semibold">
                      {row.name}
                    </th>
                    <td className="px-400 py-200 text-muted-foreground">{row.examples}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-muted-foreground">
            Rules come in three kinds. <Strong>Controls</Strong> pass or fail and make up FAR&apos;s score.{' '}
            <Strong>Signals</Strong> point to something worth a look. <Strong>Coverage</Strong> rules say whether evidence was
            available. The full list is in FAR&apos;s{' '}
            <a href={`${FAR_REPO}/blob/main/docs/checklist-reference.md`} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-foreground underline-offset-2 hover:underline">
              rule catalogue
            </a>
            .
          </p>
        </div>

        <div className="flex flex-col gap-300">
          <h3 className="text-400 leading-400 font-semibold">How a review runs</h3>
          <Steps steps={FAR_PHASES} />
        </div>

        <div className="flex flex-col gap-200">
          <h3 className="text-400 leading-400 font-semibold">What a run produces</h3>
          <p>
            Everything goes into one output folder: <Code>OUTPUT_DIR</Code> in local mode, or the Lakehouse folder{' '}
            <Code>Files/far/&lt;run-id&gt;/</Code> in Fabric mode.
          </p>
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[36rem] text-left">
              <caption className="sr-only">FAR output files and how Fabric Doctor uses them</caption>
              <thead className="bg-muted">
                <tr>
                  <th scope="col" className="px-400 py-200 font-semibold">
                    File
                  </th>
                  <th scope="col" className="px-400 py-200 font-semibold">
                    What it holds
                  </th>
                  <th scope="col" className="px-400 py-200 font-semibold">
                    In Fabric Doctor
                  </th>
                </tr>
              </thead>
              <tbody>
                {FAR_OUTPUTS.map((row) => (
                  <tr key={row.file} className="border-t border-border align-top">
                    <th scope="row" className="px-400 py-200 font-monospace text-200 font-semibold">
                      {row.file}
                    </th>
                    <td className="px-400 py-200 text-muted-foreground">{row.what}</td>
                    <td className="px-400 py-200">{row.use}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex flex-col gap-200">
          <h3 className="text-400 leading-400 font-semibold">What each result means</h3>
          <dl className="grid grid-cols-1 gap-x-400 gap-y-200 sm:grid-cols-[max-content_1fr]">
            {FAR_STATUSES.map((row) => (
              <div key={row.status} className="contents">
                <dt>
                  <Code>{row.status}</Code>
                </dt>
                <dd className="text-muted-foreground">{row.meaning}</dd>
              </div>
            ))}
          </dl>
          <p>
            <Strong>unknown and missing_evidence are never passes.</Strong> A review full of them usually means production was not
            declared or the account lacked a role. Fix that and rerun before drawing conclusions.
          </p>
        </div>

        <div className="flex flex-col gap-200">
          <h3 className="text-400 leading-400 font-semibold">Reading FAR&apos;s own report</h3>
          <p>
            You do not need FAR&apos;s report to use Fabric Doctor, but it is worth a look. FAR&apos;s guidance is to read it in
            this order:
          </p>
          <ol className="flex list-decimal flex-col gap-100 pl-500 marker:font-semibold">
            <li>The architectural score and how many controls were assessed.</li>
            <li>
              Results with status <Code>fail</Code>: each names the workspace and a recommendation.
            </li>
            <li>
              <Code>unknown</Code> and <Code>missing_evidence</Code>: gaps to close, not passes.
            </li>
            <li>Signals, to decide where to look next.</li>
            <li>After making changes, rerun the same scope and compare.</li>
          </ol>
          <p className="flex items-start gap-200 rounded-xl bg-muted p-400">
            <Lightbulb aria-hidden className="mt-100-nudge icon-size-200 shrink-0 text-brand-foreground" />
            <span>
              <Strong>FAR&apos;s score and Fabric Doctor&apos;s score measure different things.</Strong> FAR&apos;s architectural
              score is the share of assessed controls that pass, for example 5 of 13 is 38.5%. Fabric Doctor&apos;s health score is
              a weighted 0 to 100 across {QUESTIONS.length} practices, some answered from FAR and some by you. Expect them to
              differ, and quote each with its own name.
            </span>
          </p>
        </div>

        <div className="flex flex-col gap-200">
          <h3 className="text-400 leading-400 font-semibold">Before your first run</h3>
          <ol className="flex list-decimal flex-col gap-100 pl-500 marker:font-semibold">
            <li>
              <Strong>Get permission</Strong> from whoever owns the tenant. FAR reads its configuration.
            </li>
            <li>
              <Strong>Choose local or Fabric mode</Strong> (compared in Step 1). If unsure, start with local mode.
            </li>
            <li>
              <Strong>Check your roles:</Strong> Fabric Administrator for full coverage, otherwise workspace Admin or Member on the
              workspaces to review.
            </li>
            <li>
              <Strong>Pick one or two workspaces</Strong> for the first run and copy their IDs, plus the tenant ID.{' '}
              <a href="#find-ids" className="font-semibold text-brand-foreground underline-offset-2 hover:underline">
                How to find the IDs
              </a>
            </li>
            <li>
              <Strong>Check their capacity</Strong> in each workspace&apos;s settings, under the license or workspace type. FAR
              reviews workspaces on Fabric, Premium or Trial capacity and skips Pro (shared) and Premium Per User ones.
            </li>
            <li>
              <Strong>Decide which are production.</Strong> You will declare this in FAR&apos;s configuration.
            </li>
            <li>
              <Strong>Resume paused capacities</Strong> you want fully assessed. FAR cannot read items on a paused capacity.
            </li>
          </ol>
        </div>

        <div className="flex flex-wrap items-center gap-200 rounded-xl border border-border p-400">
          <Strong>The whole journey:</Strong>
          {['Prepare', 'Run FAR', 'Find the output folder', 'Import into Fabric Doctor', 'Check pre-filled answers', 'Read the report'].map(
            (stage, index, all) => (
              <span key={stage} className="flex items-center gap-200">
                <span className="rounded-full bg-accent px-300 py-100 text-200 leading-200 font-semibold text-accent-foreground">
                  {stage}
                </span>
                {index < all.length - 1 && <ArrowRight aria-hidden className="icon-size-100 text-muted-foreground" />}
              </span>
            ),
          )}
        </div>
      </Card>
    </Section>
  );
}

/** Step 1: the two ways to run FAR, compared side by side, then the chosen option's steps. */
function RunFarSection() {
  const [mode, setMode] = useState<FarMode>('local');

  function onKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const next: FarMode = mode === 'local' ? 'fabric' : 'local';
    setMode(next);
    document.getElementById(`far-mode-tab-${next}`)?.focus();
  }

  return (
    <Section id="run-far" icon={<Terminal aria-hidden className="icon-size-300" />} title="Step 1: Run FAR on your tenant">
      <Card className="flex flex-col gap-600">
        <p className="text-300 leading-300">
          Skip this step if you are answering the questions yourself. FAR can run in{' '}
          <Strong>two ways, and both produce the same files</Strong>, so the import works the same either way. Compare them, then
          open the option you want to follow.
        </p>

        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[36rem] text-left text-300 leading-300">
            <caption className="sr-only">Local mode compared with Fabric mode</caption>
            <thead className="bg-muted">
              <tr>
                <th scope="col" className="w-1/4 px-400 py-200 font-semibold">
                  <span className="sr-only">Aspect</span>
                </th>
                <th scope="col" className="px-400 py-200 font-semibold">
                  Local mode
                </th>
                <th scope="col" className="px-400 py-200 font-semibold">
                  Fabric mode
                </th>
              </tr>
            </thead>
            <tbody>
              {MODE_COMPARISON.map((row) => (
                <tr key={row.aspect} className="border-t border-border align-top">
                  <th scope="row" className="px-400 py-200 font-semibold">
                    {row.aspect}
                  </th>
                  <td className="px-400 py-200 text-muted-foreground">{row.local}</td>
                  <td className="px-400 py-200 text-muted-foreground">{row.fabric}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <FindIds />

        <div className="flex flex-col gap-400">
          <div role="tablist" aria-label="Ways to run FAR" className="grid grid-cols-1 gap-300 md:grid-cols-2">
            {FAR_MODES.map((option) => {
              const selected = mode === option.id;
              return (
                <button
                  key={option.id}
                  id={`far-mode-tab-${option.id}`}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  aria-controls="far-mode-panel"
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setMode(option.id)}
                  onKeyDown={onKey}
                  className={cn(
                    'flex items-start gap-300 rounded-2xl border-2 p-400 text-left transition-colors',
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                    selected ? 'border-primary bg-accent' : 'border-border bg-background/60 hover:border-primary/50',
                  )}
                >
                  <span
                    className={cn(
                      'flex size-10 shrink-0 items-center justify-center rounded-xl',
                      selected ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {option.icon}
                  </span>
                  <span className="flex min-w-0 flex-col gap-100">
                    <span className="text-400 leading-400 font-bold">{option.title}</span>
                    <span className="text-300 leading-300 font-semibold">{option.tagline}</span>
                    <span className="text-200 leading-200 text-muted-foreground">Best for: {option.bestFor}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <div
            role="tabpanel"
            id="far-mode-panel"
            aria-labelledby={`far-mode-tab-${mode}`}
            className="flex flex-col gap-500 rounded-2xl border border-border p-500"
          >
            {mode === 'local' ? (
              <LocalModeSteps />
            ) : (
              <FabricModeSteps />
            )}
          </div>
        </div>
      </Card>
    </Section>
  );
}

/** The first thing on the page: two short paths a first-time user can follow without reading further. */
function QuickStart({ onStart, onImport }: { onStart: () => void; onImport: () => void }) {
  const paths = [
    {
      icon: <ScanSearch aria-hidden className="icon-size-400" />,
      title: 'With tenant evidence',
      badge: 'Recommended',
      time: 'about 30 minutes the first time, 10 after',
      steps: [
        <>
          <Strong>Run FAR</Strong> against your tenant, read-only, on your computer (local mode) or inside the tenant (Fabric mode).{' '}
          <a href="#far" className="font-semibold text-brand-foreground underline-offset-2 hover:underline">
            New to FAR?
          </a>{' '}
          <a href="#run-far" className="font-semibold text-brand-foreground underline-offset-2 hover:underline">
            How to run it
          </a>
        </>,
        <>
          Choose <Strong>Import FAR review</Strong> on the home page and add <Code>findings.json</Code>, plus{' '}
          <Code>workspace_inventory.json</Code> if you have it.
        </>,
        <>Type the organisation name. Workspaces and capacities come from FAR.</>,
        <>
          <Strong>Check the pre-filled answers</Strong> and answer the questions FAR cannot see.
        </>,
        <>
          <Strong>Read the results</Strong>, plan fixes in Roadmap and What-if, and copy the summary.
        </>,
      ],
      action: (
        <Button size="lg" onClick={onImport}>
          <ScanSearch />
          Import FAR review
        </Button>
      ),
    },
    {
      icon: <ClipboardCheck aria-hidden className="icon-size-400" />,
      title: 'Questions only',
      badge: 'No setup',
      time: 'about 8 minutes',
      steps: [
        <>
          Choose <Strong>Start assessment</Strong> on the home page.
        </>,
        <>Enter what you are assessing: organisation, tenant, workspaces.</>,
        <>
          Answer {QUESTIONS.length} questions in six short steps.{' '}
          <Strong>Describe what is true in production today.</Strong>
        </>,
        <>
          <Strong>Read the results</Strong>, plan fixes in Roadmap and What-if, and copy the summary.
        </>,
      ],
      action: (
        <Button size="lg" variant="secondary" onClick={onStart}>
          Start assessment
          <ArrowRight />
        </Button>
      ),
    },
  ];

  return (
    <section
      id="quick-start"
      aria-labelledby="quick-start-heading"
      className="scroll-mt-20 flex flex-col gap-500 rounded-3xl border-2 border-primary bg-card p-500 shadow-sm md:p-700"
    >
      <div className="flex flex-col gap-200">
        <span className="flex w-fit items-center gap-200 rounded-full bg-primary px-300 py-100 text-200 leading-200 font-bold tracking-wide text-primary-foreground uppercase">
          <Compass aria-hidden className="icon-size-100" />
          Start here
        </span>
        <h2 id="quick-start-heading" className="font-heading text-hero-900 leading-hero-900 font-bold tracking-tight">
          How to use it?
        </h2>
        <p className="max-w-2xl text-400 leading-400 text-muted-foreground">
          Pick one of two paths. Both end in the same scored report, findings and 30/60/90-day roadmap. The evidence path is more
          accurate because answers come from your tenant, not from memory.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-400 lg:grid-cols-2">
        {paths.map((path) => (
          <div key={path.title} className="flex flex-col gap-400 rounded-2xl border border-border bg-background/60 p-500">
            <div className="flex items-start gap-300">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">{path.icon}</span>
              <div className="flex flex-col">
                <span className="flex flex-wrap items-center gap-200">
                  <h3 className="text-600 leading-600 font-bold">{path.title}</h3>
                  <span className="rounded-full bg-accent px-200 text-200 leading-200 font-semibold text-accent-foreground">{path.badge}</span>
                </span>
                <span className="text-300 leading-300 text-muted-foreground">Takes {path.time}</span>
              </div>
            </div>
            <ol className="flex flex-col gap-300">
              {path.steps.map((step, index) => (
                <li key={index} className="flex gap-300 text-400 leading-400">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary font-numeric text-300 font-bold text-primary-foreground">
                    {index + 1}
                  </span>
                  <span className="min-w-0">{step}</span>
                </li>
              ))}
            </ol>
            <div className="mt-auto">{path.action}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

const GLOSSARY: { term: string; definition: ReactNode }[] = [
  { term: 'Assessment', definition: 'One completed run of Fabric Doctor for one scope: answers, score, findings and roadmap, saved to your account.' },
  { term: 'Scope', definition: 'What an assessment covers: organisation, tenant, workspaces, capacity and environment. Shown on every report.' },
  {
    term: 'FAR (Fabric Architecture Review)',
    definition: 'An open-source Microsoft solution accelerator that reads a Fabric tenant read-only and records findings against 75 rules. Fabric Doctor imports its results.',
  },
  {
    term: 'Local mode',
    definition: 'Running FAR on your own computer, signed in as you. Creates nothing in the tenant and can review any tenant you belong to.',
  },
  {
    term: 'Fabric mode',
    definition: "Running FAR as notebooks and a pipeline in a workspace inside the reviewed tenant. Creates FAR's own items there and keeps review history.",
  },
  { term: 'FUAM', definition: 'Fabric Unified Admin Monitoring. An optional monitoring solution FAR can read for usage, failure and capacity history. Not required.' },
  { term: 'FAR finding', definition: 'One rule checked against one workspace, capacity or the tenant, with a status such as pass, fail, info or not assessed.' },
  { term: 'Control, signal, coverage', definition: 'FAR rule types. Controls pass or fail. Signals flag something to review but never pass or fail. Coverage says whether evidence was available.' },
  { term: 'Answered from FAR evidence', definition: 'FAR evidence points to one answer, which is pre-filled. You can still change it; the change is recorded as an override.' },
  { term: 'Narrowed by FAR evidence', definition: 'FAR rules out some answers, which are locked. You choose among the rest.' },
  { term: 'Related FAR findings', definition: 'FAR has no direct evidence for the question. Related findings are shown for context and you answer as usual.' },
  { term: 'Self-reported', definition: 'An answer that rests only on what you chose, without FAR evidence.' },
  { term: 'Override', definition: 'Choosing an answer the evidence ruled out or did not suggest. Allowed, and marked "Overrode FAR evidence" on the report.' },
  { term: 'Not assessed / could not be read', definition: 'FAR could not check something, for example on a paused capacity or without permission. Never treated as a pass.' },
  { term: 'Not declared in FAR', definition: 'A FAR rule needs a requirement you set in FAR first, such as allowed roles. Until then it is skipped.' },
  { term: 'Declared production', definition: 'Workspaces you list as production in FAR. FAR never guesses from names, and its production checks run only on these.' },
  { term: 'Health score', definition: 'The overall score out of 100, the sum of six weighted category scores.' },
  { term: 'Health band', definition: 'Excellent, Healthy, Needs Attention, High Risk or Critical, set by the score and capped by critical findings or unverified foundational questions.' },
  { term: 'Critical finding', definition: 'A 0 on one of six foundational questions. It caps the rating, however high the score.' },
  { term: 'Not applicable', definition: 'A question that does not apply to your estate. It is left out of the score.' },
  { term: 'Not sure / Not verified', definition: 'You did not know the answer. It is left out of the score and listed as something to verify. On one of the six foundational questions, it also keeps the rating at Needs Attention or lower.' },
  { term: 'Capacity', definition: 'The Fabric compute that workspaces run on, for example F64. Trial, Premium Per User and Embedded capacities are not suited to production.' },
  { term: 'Paused capacity', definition: 'A capacity that is switched off (FAR reports it as "Suspended"). Its workspaces are visible but item contents cannot be read.' },
  { term: 'RLS and OLS', definition: 'Row-level and object-level security in semantic models: who sees which rows, tables and columns.' },
  { term: 'OneLake data access roles', definition: 'Roles that restrict which Lakehouse folders and tables a workspace member can read.' },
  { term: 'Sensitivity label', definition: 'A Microsoft Purview label such as Confidential, applied to Fabric items to classify data.' },
  { term: 'Endorsement', definition: 'Marking a semantic model or report as Promoted or Certified so people know which to trust.' },
  { term: 'Deployment pipeline', definition: 'A Fabric feature that promotes content from development to test to production.' },
  { term: 'Git integration', definition: 'Connecting a workspace to a Git repository so every change has history and review.' },
  { term: 'What-if', definition: 'A simulator: change answers and see how the score and band would move. Nothing is saved.' },
  { term: 'Roadmap (30/60/90)', definition: 'Every gap placed in a 30, 60 or 90-day plan by impact and effort.' },
];

/** Distance from the top of the window, below the sticky header, at which a section counts as the one being read. */
const ACTIVE_SECTION_OFFSET = 120;

/**
 * Tracks which guide section is being read as the page scrolls: the last section whose top has passed just below the
 * sticky header, or the final section once the page is scrolled to the bottom.
 */
function useActiveSection(ids: readonly string[]): string {
  const [active, setActive] = useState(ids[0]);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      let current = ids[0];
      if (atBottom && window.scrollY > 0) {
        current = ids[ids.length - 1];
      } else {
        for (const id of ids) {
          const element = document.getElementById(id);
          if (element && element.getBoundingClientRect().top <= ACTIVE_SECTION_OFFSET) current = id;
        }
      }
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [ids]);

  return active;
}

const SECTION_IDS: readonly string[] = SECTIONS.map((section) => section.id);
const CARD_IDS = SECTION_IDS.filter((id) => id !== 'quick-start');

interface AboutScreenProps {
  /** Section to open and scroll to when the guide opens. */
  initialSection?: string;
  onStart: () => void;
  onImport: () => void;
  onBack: () => void;
}

export function AboutScreen({ initialSection, onStart, onImport, onBack }: AboutScreenProps) {
  const active = useActiveSection(SECTION_IDS);
  const activeLink = useRef<HTMLAnchorElement>(null);
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => {
    const hash = initialSection ?? window.location.hash.slice(1);
    return new Set(CARD_IDS.includes(hash) ? [hash] : []);
  });
  const toggle = useCallback((id: string) => {
    setOpened((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const guide = useMemo<GuideState>(() => ({ isOpen: (id) => opened.has(id), toggle }), [opened, toggle]);
  const cardIds = CARD_IDS;
  const allOpen = cardIds.every((id) => opened.has(id));

  useEffect(() => {
    if (initialSection) document.getElementById(initialSection)?.scrollIntoView?.();
  }, [initialSection]);

  // A link to a section, from the contents list or the quick-start box, opens that card before the page jumps to it.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href^="#"]') : null;
      const target = link?.getAttribute('href')?.slice(1);
      const id = target === 'find-ids' ? 'run-far' : target;
      if (id && CARD_IDS.includes(id)) setOpened((current) => (current.has(id) ? current : new Set(current).add(id)));
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  // Only the contents list scrolls here, never the page, so this cannot fight the reader's own scrolling.
  useEffect(() => {
    const link = activeLink.current;
    const list = link?.closest('nav');
    if (!link || !list) return;
    const top = link.offsetTop - list.offsetTop;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (top + link.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top + link.offsetHeight - list.clientHeight;
  }, [active]);

  return (
    <GuideContext.Provider value={guide}>
    <div className="grid grid-cols-1 gap-800 py-600 lg:grid-cols-[220px_minmax(0,1fr)] lg:py-800">

      <nav aria-label="On this page" className="hidden lg:sticky lg:top-20 lg:block lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto">
        <span className="mb-300 block px-300 text-200 leading-200 font-semibold tracking-wide text-muted-foreground uppercase">On this page</span>
        <ul className="flex flex-col gap-100">
          {SECTIONS.map((section) => (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                ref={section.id === active ? activeLink : undefined}
                aria-current={section.id === active ? 'location' : undefined}
                className={cn(
                  'block rounded-lg px-300 py-200 text-300 leading-300 transition-colors hover:bg-card hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                  section.id === active ? 'bg-accent font-bold text-accent-foreground' : 'text-muted-foreground',
                )}
              >
                {section.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <article className="flex min-w-0 flex-col gap-800">
        <header className="flex flex-col-reverse gap-400 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-300">
            <span className="text-200 leading-200 font-semibold tracking-wide text-muted-foreground uppercase">Guide</span>
            <h1 className="font-heading text-hero-800 leading-hero-800 font-bold tracking-tight">How Fabric Doctor works</h1>
            <p className="max-w-2xl text-400 leading-400 text-muted-foreground">
              Start with the box below. Everything else is a question away: open only what you need.
            </p>
          </div>
          <Button variant="secondary" onClick={onBack} className="self-start">
            <ArrowLeft />
            Back
          </Button>
        </header>

        <QuickStart onStart={onStart} onImport={onImport} />

        <div className="flex flex-wrap items-end justify-between gap-300">
          <div className="flex flex-col gap-100">
            <h2 className="font-heading text-600 leading-600 font-bold tracking-tight">What do you want to know?</h2>
            <p className="text-300 leading-300 text-muted-foreground">Open any card for the full answer.</p>
          </div>
          <Button variant="secondary" onClick={() => setOpened(allOpen ? new Set() : new Set(cardIds))}>
            {allOpen ? 'Collapse all' : 'Expand all'}
          </Button>
        </div>

        <GuideGroup title="Get started">
        <Section id="what" icon={<Sparkles aria-hidden className="icon-size-300" />} title="What it is">
          <Card className="flex flex-col gap-300 text-300 leading-300">
            <p>
              Fabric Doctor is an architecture health check for Microsoft Fabric. It scores {QUESTIONS.length} practices across six
              disciplines, flags anti-patterns by severity and turns every gap into a specific recommendation backed by Microsoft
              documentation, a 30/60/90-day roadmap and a What-if simulator.
            </p>
            <div className="flex flex-col gap-200">
              <p>Answers can come from two places:</p>
              <ol className="flex list-decimal flex-col gap-200 pl-500 marker:font-semibold">
                <li>
                  <Strong>Tenant evidence:</Strong> you run the open-source{' '}
                  <a href={FAR_REPO} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-foreground underline-offset-2 hover:underline">
                    Fabric Architecture Review (FAR)
                  </a>
                  , which reads your tenant read-only, and import its results. Fabric Doctor pre-fills or narrows the answers FAR
                  can see.
                </li>
                <li>
                  <Strong>Your own answers:</Strong> you answer every question yourself, with no setup.
                </li>
              </ol>
            </div>
            <p>
              Fabric Doctor does not scan your tenant itself. It reads the output of a FAR review that you run, and otherwise relies
              on your answers.
            </p>
            <p className="text-muted-foreground">
              Typical users are platform owners, data architects, Centre of Excellence leads and consultants preparing a review, a
              roadmap or a conversation with stakeholders.
            </p>
          </Card>
        </Section>

        <FarExplainedSection />

        <RunFarSection />

        <Section id="import" icon={<ScanSearch aria-hidden className="icon-size-300" />} title="Step 2: Import and review the answers">
          <Card>
            <Steps
              steps={[
                {
                  title: 'Import the files',
                  body: (
                    <>
                      On the home page choose <Strong>Import FAR review</Strong>. Add <Code>findings.json</Code> (required) and{' '}
                      <Code>workspace_inventory.json</Code> (optional, recommended: it shows whether groups are used, which
                      questions do not apply, and exactly why FAR skipped a workspace). Both must come from the same run. Files are read in your browser.
                    </>
                  ),
                },
                {
                  title: 'Check the review summary',
                  body: 'Confirm the review date, the workspaces, which are declared production, and any warnings about paused capacities or workspaces FAR did not cover. If production was not declared or a capacity was paused, fix that and rerun FAR for a fuller result.',
                },
                {
                  title: 'Confirm the scope',
                  body: 'Workspaces, capacities and environment are filled in from FAR. Type the organisation, and the tenant if you want it on the report.',
                },
                {
                  title: 'Review every question',
                  body: 'Each question shows what FAR found. Pre-filled answers are marked "Answered from FAR evidence"; answers the evidence rules out are locked. Expand the FAR findings to see the rules and workspaces behind each one.',
                },
                {
                  title: 'Override only when you know more',
                  body: 'If FAR cannot see something that changes the answer, for example Git-based CI/CD instead of deployment pipelines, choose Override FAR evidence. Overrides are allowed and are shown on the report.',
                },
                {
                  title: 'Answer the rest',
                  body: 'Questions FAR cannot see, such as Delta table maintenance and testing, are answered as usual.',
                },
              ]}
            />
          </Card>
        </Section>

        <Section id="results" icon={<MapIcon aria-hidden className="icon-size-300" />} title="Step 3: Use the results">
          <div className="grid grid-cols-1 gap-300 md:grid-cols-2">
            {[
              ['Overview', 'The overall score and band, category scores, your top priorities, and the fewest fixes that reach the next band.'],
              ['Findings', 'Every gap and healthy control. Filter by severity or category. Each shows why it matters, what to do, Microsoft Learn links and, for imported reviews, the FAR evidence behind it.'],
              ['Roadmap', 'Gaps placed in a 30/60/90-day plan and an impact × effort matrix. Copy roadmap puts it on your clipboard.'],
              ['What-if', 'Change answers and watch the score move, to test a plan before committing to it. Nothing is saved.'],
              ['Copy summary', 'A plain-text report with scope, evidence source, scores and top priorities, ready for email, Teams or a ticket.'],
              ['Past assessments', 'Every result is saved to your account with its scope. Reassess after changes and compare. Recently assessed scopes are offered as shortcuts.'],
            ].map(([title, body]) => (
              <Card key={title} className="flex flex-col gap-100 p-400!">
                <h3 className="text-300 leading-300 font-semibold">{title}</h3>
                <p className="text-300 leading-300 text-muted-foreground">{body}</p>
              </Card>
            ))}
          </div>
        </Section>

        </GuideGroup>

        <GuideGroup title="Read your results">
        <Section id="interpret" icon={<Target aria-hidden className="icon-size-300" />} title="How to interpret results">
          <Card className="flex flex-col gap-400">
            <Bullets>
              <li>
                <Strong>Read the band before the score.</Strong> The band includes the critical-finding cap. A 95 rated "Needs Attention"
                means one foundational control is missing, which matters more than the 95.
              </li>
              <li>
                <Strong>Fix critical findings first.</Strong> They are the only thing that can lift a capped rating, and they are the
                risks most likely to cause an incident.
              </li>
              <li>
                <Strong>Check where each answer came from.</Strong> On an imported review, the report states how many answers were
                answered or narrowed by evidence and how many were overridden. Treat a self-reported or overridden answer as a claim
                to verify, not a fact.
              </li>
              <li>
                <Strong>"Not assessed" is a gap in evidence, not a pass.</Strong> Resume paused capacities, grant the missing role or
                declare the requirement in FAR, then rerun.
              </li>
              <li>
                <Strong>Compare like with like.</Strong> Compare assessments with the same scope. A score change after you add or remove
                workspaces is not progress or regression.
              </li>
              <li>
                <Strong>A healthy control is not a guarantee.</Strong> It means the practice exists at the level described, not that it
                is applied perfectly everywhere.
              </li>
            </Bullets>
            <div className="grid grid-cols-1 gap-300 md:grid-cols-2">
              {[
                ['Answered from FAR evidence', 'FAR evidence decided the answer.'],
                ['Narrowed by FAR evidence', 'FAR ruled some answers out; you chose among the rest.'],
                ['Self-reported; related FAR findings', 'FAR has no direct evidence; your answer stands alone.'],
                ['Overrode FAR evidence', 'You chose against the evidence. Worth a second look.'],
              ].map(([label, body]) => (
                <div key={label} className="flex items-start gap-200 rounded-xl bg-muted/60 px-300 py-200 text-300 leading-300">
                  <ScanSearch aria-hidden className="mt-100-nudge icon-size-200 shrink-0 text-brand-foreground" />
                  <span>
                    <Strong>{label}.</Strong> <span className="text-muted-foreground">{body}</span>
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </Section>

        <Section id="scoring" icon={<Calculator aria-hidden className="icon-size-300" />} title="How scoring works">
          <div className="grid grid-cols-1 gap-400 md:grid-cols-2">
            <Card className="flex flex-col gap-300">
              <h3 className="text-400 leading-400 font-semibold">1. Answers score 0 to 4</h3>
              <ul className="flex flex-col gap-200">
                {MATURITY_LABELS.map((label, score) => (
                  <li key={label} className="flex items-center justify-between gap-300 text-300 leading-300">
                    <span>{label}</span>
                    <span className="font-numeric font-semibold tabular-nums">{score}</span>
                  </li>
                ))}
              </ul>
              <p className="text-300 leading-300 text-muted-foreground">
                0 to 2 creates a finding to fix. 3 or 4 is recorded as a healthy control. A few questions can be marked{' '}
                <Strong>Not applicable</Strong>; they are left out and the category is scored on the questions that apply.{' '}
                <Strong>Not sure</Strong> is left out too, but listed as not verified. A category with only Not sure answers gets no
                score, and the overall score uses the other categories. Imported
                evidence changes which answers are available, never how they are scored.
              </p>
            </Card>

            <Card className="flex flex-col gap-300">
              <h3 className="text-400 leading-400 font-semibold">2. Categories are weighted</h3>
              <ul className="flex flex-col gap-200">
                {CATEGORIES.map((category) => {
                  const Icon = CATEGORY_ICONS[category.id];
                  return (
                    <li key={category.id} className="flex items-center gap-300 text-300 leading-300">
                      <Icon aria-hidden className="icon-size-200 text-muted-foreground" />
                      <span className="flex-1">{category.name}</span>
                      <span className="font-numeric font-semibold tabular-nums">{category.maximumScore}</span>
                    </li>
                  );
                })}
              </ul>
              <p className="text-300 leading-300 text-muted-foreground">
                Category score = points earned ÷ 12 × weight, rounded. The overall score is the sum, out of 100.
              </p>
            </Card>

            <Card className="flex flex-col gap-300">
              <h3 className="text-400 leading-400 font-semibold">3. The score sets a health band</h3>
              <ul className="flex flex-col gap-200">
                {BAND_RANGES.map(({ status, range }) => (
                  <li key={status} className="flex items-center justify-between gap-300">
                    <StatusBadge status={status} size="sm" />
                    <span className="font-numeric text-300 tabular-nums">{range}</span>
                  </li>
                ))}
              </ul>
            </Card>

            <Card className="flex flex-col gap-300">
              <h3 className="text-400 leading-400 font-semibold">4. Critical findings cap the rating</h3>
              <p className="text-300 leading-300">
                Six answers are serious enough that a 0 is a <Strong>critical</Strong> finding. These are no workspace isolation, bad
                data reaching users, over-privileged access, unrestricted sensitive data, personal or embedded credentials, and
                editing production directly.
              </p>
              <ul className="flex flex-col gap-200 text-300 leading-300">
                {[...CRITICAL_OVERRIDES].reverse().map((rule) => (
                  <li key={rule.cap} className="flex items-center justify-between gap-300">
                    <span>{rule.minimumCriticalFindings === 1 ? '1 or 2 critical findings' : `${rule.minimumCriticalFindings} or more`}</span>
                    <span className="flex items-center gap-200">
                      at most <StatusBadge status={rule.cap} size="sm" />
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-300 leading-300 text-muted-foreground">
                <Strong>Not sure</Strong> on any of these six questions also keeps the rating at Needs Attention or lower, because a
                serious gap cannot be ruled out. A high score cannot hide a foundational risk. The same rule applies to each category.
              </p>
            </Card>
          </div>
        </Section>

        <Section id="examples" icon={<FlaskConical aria-hidden className="icon-size-300" />} title="Worked examples">
          <p className="text-300 leading-300 text-muted-foreground">Three example estates, scored by the same engine the app uses.</p>
          <div className="grid grid-cols-1 gap-400 lg:grid-cols-3">
            {EXAMPLES.map(({ name, story, result }) => (
              <Card key={name} className="flex flex-col gap-300">
                <h3 className="text-400 leading-400 font-semibold">{name}</h3>
                <p className="text-300 leading-300 text-muted-foreground">{story}</p>
                <div className="mt-auto flex items-end justify-between gap-300 border-t border-border pt-300">
                  <span className="flex flex-col">
                    <span className="text-200 leading-200 text-muted-foreground">Score</span>
                    <span className="font-numeric text-hero-800 leading-hero-800 font-bold tabular-nums">{result.overallScore}</span>
                  </span>
                  <span className="flex flex-col items-end gap-100">
                    <StatusBadge status={result.overallStatus} />
                    {result.ratingCapped && (
                      <span className="text-200 leading-200 text-muted-foreground">
                        Score alone: <span className={cn('font-semibold', STATUS_TONE[result.numericStatus].text)}>{result.numericStatus}</span>
                      </span>
                    )}
                  </span>
                </div>
                <p className="text-200 leading-200 text-muted-foreground">
                  {result.criticalCount} critical · {result.warningCount} warnings · {result.healthyCount} healthy
                </p>
              </Card>
            ))}
          </div>

          <Card className="flex flex-col gap-200 text-300 leading-300">
            <h3 className="text-400 leading-400 font-semibold">An imported review, in practice</h3>
            <p className="text-muted-foreground">
              A test review of one production workspace on a Trial capacity and one development workspace on a paused F4 capacity
              gave:
            </p>
            <Bullets>
              <li>
                <Strong>Capacity answered 0</Strong>: production on a Trial capacity is a critical gap.
              </li>
              <li>
                <Strong>Data-level security and classification answered 0</Strong>: no semantic model used RLS or OLS, and no
                production item had a sensitivity label.
              </li>
              <li>
                <Strong>Source control and deployment capped at 1</Strong>: production was not connected to Git or in a deployment
                pipeline.
              </li>
              <li>
                <Strong>Tenant settings and ownership capped at 2</Strong>: five of six key settings, including Publish to web, were
                open to everyone, and no models were endorsed.
              </li>
              <li>
                <Strong>The paused workspace was reported as not assessed</Strong>, not as healthy.
              </li>
            </Bullets>
          </Card>

          <div className="flex flex-col gap-300">
            <h3 className="text-400 leading-400 font-semibold">What a finding looks like</h3>
            <p className="text-300 leading-300 text-muted-foreground">
              Answering 0 to "{EXAMPLE_QUESTION.prompt}" produces this finding in your results:
            </p>
            <FindingCard finding={EXAMPLE_FINDING} />
          </div>
        </Section>

        <Section id="answering" icon={<ClipboardCheck aria-hidden className="icon-size-300" />} title="Answering well">
          <Card className="flex flex-col gap-400">
            <Bullets>
              <li>
                <Strong>Describe what is true today,</Strong> not what is planned. A policy that exists only on paper does not count.
              </li>
              <li>
                <Strong>Ratings are hidden while you answer,</Strong> and options are in mixed order, so the wording of a rating does
                not sway you. The results show how each answer was rated.
              </li>
              <li>
                <Strong>Choose Not sure rather than guess.</Strong> It is left out of the score and listed in the results as something
                to verify. On a foundational question it also keeps the rating at Needs Attention or lower until you find out.
              </li>
              <li>
                <Strong>Answer for production.</Strong> If practice varies between teams, answer for the weakest team that runs
                production workloads, or run one assessment per team.
              </li>
              <li>
                <Strong>When torn between two options, choose the less advanced one.</Strong> An honest baseline produces more useful
                recommendations.
              </li>
            </Bullets>
            <div className="flex flex-col gap-300 rounded-xl bg-muted p-400">
              <span className="text-200 leading-200 font-semibold tracking-wide text-muted-foreground uppercase">Example question, with the ratings the app hides while you answer</span>
              <p className="text-400 leading-400 font-semibold">{EXAMPLE_QUESTION.prompt}</p>
              <ul className="flex flex-col gap-200">
                {EXAMPLE_QUESTION.options.map((option) => (
                  <li key={option.score} className="flex items-start gap-300 text-300 leading-300">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-input bg-card font-numeric text-200 font-semibold">
                      {option.score}
                    </span>
                    <span className="flex flex-col">
                      <span>{option.label}</span>
                      <span className="text-200 leading-200 text-muted-foreground">{MATURITY_LABELS[option.score]}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="flex items-start gap-200 text-300 leading-300 text-muted-foreground">
                <Lightbulb aria-hidden className="mt-100-nudge icon-size-200 shrink-0 text-brand-foreground" />
                If roles are assigned to individuals but are mostly least-privilege, choose &quot;{EXAMPLE_QUESTION.options[2].label}&quot;, even if you plan to move to groups next
                quarter.
              </p>
            </div>
          </Card>
        </Section>

        <Section id="effective" icon={<ListChecks aria-hidden className="icon-size-300" />} title="Effective usage">
          <div className="grid grid-cols-1 gap-400 md:grid-cols-2">
            <Card className="flex flex-col gap-200">
              <h3 className="text-400 leading-400 font-semibold">Get better evidence</h3>
              <Bullets>
                <li>Declare production workspaces in FAR before running it.</li>
                <li>Resume paused capacities first, or expect "not assessed" for their items.</li>
                <li>Run FAR as a Fabric Administrator for tenant settings and full inventory.</li>
                <li>Always import the workspace inventory as well as the findings.</li>
                <li>Use the same FAR version and settings between reviews so results compare.</li>
              </Bullets>
            </Card>
            <Card className="flex flex-col gap-200">
              <h3 className="text-400 leading-400 font-semibold">Get more from the results</h3>
              <Bullets>
                <li>One assessment per tenant or per meaningful scope, such as a business domain.</li>
                <li>Work critical findings first, then use What-if to find the cheapest path to the next band.</li>
                <li>Turn the 30-day column of the Roadmap into tickets straight away.</li>
                <li>Reassess after each round of changes, with the same scope, and compare in Past assessments.</li>
                <li>Share the copied summary with owners; it states where answers came from.</li>
              </Bullets>
            </Card>
          </div>
        </Section>

        </GuideGroup>

        <GuideGroup title="Reference">
        <Section id="glossary" icon={<BookA aria-hidden className="icon-size-300" />} title="Glossary">
          <Card>
            <dl className="grid grid-cols-1 gap-x-600 gap-y-400 md:grid-cols-2">
              {GLOSSARY.map(({ term, definition }) => (
                <div key={term} className="flex flex-col gap-100">
                  <dt className="text-300 leading-300 font-semibold">{term}</dt>
                  <dd className="text-300 leading-300 text-muted-foreground">{definition}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </Section>

        <Section id="guardrails" icon={<ShieldCheck aria-hidden className="icon-size-300" />} title="Guardrails">
          <Card className="flex flex-col gap-300">
            <p className="text-300 leading-300 text-muted-foreground">What Fabric Doctor does to keep results honest and data safe:</p>
            <Bullets>
              <li>
                <Strong>Read-only evidence.</Strong> In both modes FAR reads metadata, not business data, and does not change the
                workspaces it reviews (its temporary-access option is off by default; leave it off). Local mode creates nothing in
                the tenant; Fabric mode creates FAR&apos;s own items in one workspace. Fabric Doctor never connects to your tenant
                itself.
              </li>
              <li>
                <Strong>Files stay in your browser.</Strong> Imported files are read locally. From the inventory only counts are kept;
                names, emails and IDs of people are discarded. Only the scored assessment and a one-line evidence note per question
                are saved.
              </li>
              <li>
                <Strong>Missing evidence is never a pass.</Strong> Anything FAR could not read or was not asked to check is shown as not
                assessed, and a semantic model FAR could not open never counts as secured.
              </li>
              <li>
                <Strong>Evidence cannot be silently ignored.</Strong> Answers the evidence rules out are locked until you override, and
                every override is shown on the report and in the summary.
              </li>
              <li>
                <Strong>Critical gaps cap the rating,</Strong> so a high score cannot hide a foundational risk.
              </li>
              <li>
                <Strong>Only supported FAR versions are imported</Strong> ({SUPPORTED_FAR_PROFILES.join(', ')}). Other files are refused
                with a reason rather than misread.
              </li>
              <li>
                <Strong>Private by default.</Strong> Sign-in is required, you only see your own assessments, and no passwords are stored.
              </li>
            </Bullets>
          </Card>
        </Section>

        <Section id="limitations" icon={<AlertTriangle aria-hidden className="icon-size-300" />} title="Limitations and caveats">
          <Card className="flex flex-col gap-300">
            <Bullets>
              <li>
                <Strong>FAR does not see everything.</Strong> Delta table maintenance, testing, ingestion design, data layering and how
                monitoring is done stay self-reported. About half the questions rest on your answers even with evidence.
              </li>
              <li>
                <Strong>Without FUAM</Strong>, FAR has no usage, failure-rate or capacity history, so about 14 of its rules are skipped
                and the monitoring questions stay self-reported.
              </li>
              <li>
                <Strong>Production must be declared in FAR.</Strong> It is never inferred from workspace names.
              </li>
              <li>
                <Strong>Permissions shape coverage.</Strong> Tenant settings need Fabric Administrator; Git status needs workspace
                Admin; definitions need Member or higher. Missing roles show as not assessed.
              </li>
              <li>
                <Strong>Pro (shared) and Premium Per User workspaces are not reviewed.</Strong> FAR skips them, and a review with no
                workspaces left cannot be imported.
              </li>
              <li>
                <Strong>Paused capacities</Strong> hide item contents: models, pipelines and notebooks there cannot be checked.
              </li>
              <li>
                <Strong>Group membership is not expanded.</Strong> FAR counts groups and users with direct access, not who is in a
                group.
              </li>
              <li>
                <Strong>Notebook scans are heuristic.</Strong> Pattern matches for credentials or hard-coded values can miss things or
                flag harmless code.
              </li>
              <li>
                <Strong>A snapshot in time.</Strong> Results reflect the estate when FAR ran, shown as the review date. Rerun after
                changes.
              </li>
              <li>
                <Strong>The tenant ID is not in FAR's output</Strong>, so the tenant field is typed or taken from your sign-in domain.
              </li>
              <li>
                <Strong>The scoring model is opinionated.</Strong> Weights, thresholds and how FAR findings map to answers are Fabric
                Doctor's judgement of common practice, not a standard.
              </li>
              <li>
                <Strong>Self-reported answers are only as good as the person answering.</Strong>
              </li>
            </Bullets>
          </Card>
        </Section>

        <Section id="disclaimer" icon={<BookOpen aria-hidden className="icon-size-300" />} title="Disclaimer and sources">
          <Card className="flex flex-col gap-300 text-300 leading-300">
            <p>
              Fabric Doctor is <Strong>not a Microsoft product</Strong> and is not affiliated with or endorsed by Microsoft. FAR is an
              open-source Microsoft solution accelerator that its authors describe as not an official Microsoft product, with no
              official support.
            </p>
            <p>
              Results are guidance, not a security audit, compliance certification or guarantee. They are provided as is, without
              warranty. Validate recommendations against your organisation's standards and the Microsoft documentation before acting,
              especially for security and tenant settings.
            </p>
            <p className="text-muted-foreground">
              Every recommendation links to the official <Strong>Microsoft Learn</Strong> pages for that topic so you can check the
              guidance against the source. Links open in a new tab.
            </p>
            <p>
              Fabric Doctor is built by{' '}
              <a href={BUILDER_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-foreground underline-offset-2 hover:underline">
                vinsdata.in
              </a>
              .
            </p>
          </Card>
        </Section>

        <Section id="data" icon={<Database aria-hidden className="icon-size-300" />} title="Your data and where it lives">
          <Card className="flex flex-col gap-300 text-300 leading-300">
            <Bullets>
              <li>
                <Strong>Fabric Doctor is a Fabric App built on Rayfin.</Strong> It runs in your Microsoft Fabric tenant: the site is
                hosted by Fabric, and its backend and database are a Fabric item in the workspace the app is deployed to.
              </li>
              <li>
                <Strong>FAR is a separate tool, not part of this app.</Strong> It is an open-source Microsoft solution accelerator, not
                an official product. You run it yourself, on your computer (local mode) or inside the tenant (Fabric mode), then
                import its output files here.
              </li>
              <li>
                Completed assessments are saved in this app's SQL database in Microsoft Fabric: scores, ratings, answers, findings,
                the scope you entered and, for imported reviews, the review date and a one-line evidence note per question. Your
                email address and Microsoft Entra user ID are saved with them.
              </li>
              <li>
                <Strong>FAR files are not uploaded or stored.</Strong> Raw findings, workspace IDs and the people listed in the
                inventory never leave your browser.
              </li>
              <li>
                <Strong>No passwords or credentials are stored.</Strong> You sign in with your Microsoft account, and the app never sees
                your password.
              </li>
              <li>Within the app you can only see, open and delete your own assessments. Fabric enforces this on the server.</li>
              <li className="text-muted-foreground">
                People with access to the app's Fabric workspace can query its database directly, so share workspace access only with
                the app's administrators. Before importing a client's FAR review, make sure the client agrees to its summary being
                stored here.
              </li>
            </Bullets>
          </Card>
        </Section>

        </GuideGroup>

        <div className="flex flex-wrap items-center justify-between gap-400 rounded-2xl border border-border bg-accent p-600">
          <p className="text-400 leading-400 font-semibold text-accent-foreground">Ready to check your Fabric estate?</p>
          <div className="flex flex-wrap gap-300">
            <Button size="lg" variant="secondary" onClick={onStart}>
              Start assessment
            </Button>
            <Button size="lg" onClick={onImport}>
              <ScanSearch />
              Import FAR review
            </Button>
          </div>
        </div>
      </article>
    </div>
    </GuideContext.Provider>
  );
}
