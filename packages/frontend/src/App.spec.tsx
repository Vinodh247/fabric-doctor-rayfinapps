import { CATEGORIES, EMPTY_SCOPE, QUESTIONS, evaluateAssessment, type AnswerScore, type AssessmentScope } from '@rayfin-app/shared';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AssessmentPage } from '@/lib/assessment-store';

const store = vi.hoisted(() => ({
  saveAssessment: vi.fn(),
  listAssessments: vi.fn(),
  loadAssessment: vi.fn(),
  deleteAssessment: vi.fn(),
}));

vi.mock('@/lib/assessment-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/assessment-store')>()),
  ...store,
}));

vi.mock('@/lib/rayfin-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/rayfin-client')>()),
  getRayfinClient: vi.fn(async () => ({})),
}));

vi.mock('@/hooks/auth.context', () => ({
  useAuth: () => ({
    session: { user: { id: 'u1', email: 'ada.lovelace@contoso.com' }, isAuthenticated: true, isAnonymous: false },
  }),
}));

import App from '@/App';
import { emptyFarFindings, farFindings, farInventory, skippedInventory } from '@/test/far-fixture';

function jsonFile(name: string, value: unknown): File {
  return new File([JSON.stringify(value)], name, { type: 'application/json' });
}

const emptyPage: AssessmentPage = { items: [], hasNextPage: false, endCursor: null };

beforeEach(() => {
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  store.listAssessments.mockResolvedValue(emptyPage);
  store.saveAssessment.mockResolvedValue('saved-id');
  store.deleteAssessment.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

const CONTOSO: AssessmentScope = {
  organization: 'Contoso Retail',
  tenant: 'contoso.onmicrosoft.com',
  workspaces: 'Sales-Prod, Finance-Prod',
  capacity: 'F64 prod-01',
  environment: 'production',
};

/** Fills in the scope step with an organisation and moves on to the questions. */
function enterScope(organization = 'Contoso Retail') {
  fireEvent.change(screen.getByRole('textbox', { name: /Organisation or client/ }), { target: { value: organization } });
  fireEvent.click(screen.getByRole('button', { name: /Start questions/ }));
}

/** Options are shown in mixed order, so answers are picked by value: a score or 'unsure'. */
function answerCurrentStep(choose: (questionIndex: number) => number | 'unsure') {
  const groups = screen.getAllByRole('group').filter((g) => g.tagName === 'FIELDSET');
  groups.forEach((group, index) => {
    const radios = within(group).getAllByRole('radio') as HTMLInputElement[];
    fireEvent.click(radios.find((radio) => radio.value === String(choose(index)))!);
  });
}

/** Answers "Mature" everywhere except the first security question (critical). */
function completeAssessment() {
  fireEvent.click(screen.getByRole('button', { name: /Start assessment/ }));
  enterScope();
  for (let step = 0; step < CATEGORIES.length; step++) {
    answerCurrentStep((index) => (CATEGORIES[step].id === 'security' && index === 0 ? 0 : 4));
    if (step < CATEGORIES.length - 1) {
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`Next: ${CATEGORIES[step + 1].name}`) }));
    }
  }
  fireEvent.click(screen.getByRole('button', { name: /See results/ }));
}

describe('App', () => {
  it('shows the signed-in account in the header', () => {
    render(<App />);
    expect(screen.getByText('ada.lovelace@contoso.com')).toBeInTheDocument();
    expect(screen.getByText('AL')).toBeInTheDocument();
  });


  it('opens on the welcome screen with an empty history', async () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1, name: 'Architecture health check for Microsoft Fabric' })).toBeVisible();
    expect(await screen.findByText(/No saved assessments yet/)).toBeVisible();
  });

  it('blocks progress until every question in a step is answered', async () => {
    render(<App />);
    await screen.findByText(/No saved assessments yet/);
    fireEvent.click(screen.getByRole('button', { name: /Start assessment/ }));
    enterScope();
    const next = screen.getByRole('button', { name: new RegExp(`Next: ${CATEGORIES[1].name}`) });
    expect(next).toBeDisabled();
    answerCurrentStep(() => 3);
    expect(next).toBeEnabled();
  });

  it('hides ratings while answering and reports "Not sure" answers as not verified', async () => {
    render(<App />);
    await screen.findByText(/No saved assessments yet/);
    fireEvent.click(screen.getByRole('button', { name: /Start assessment/ }));
    enterScope();
    for (let step = 0; step < CATEGORIES.length; step++) {
      const main = screen.getByRole('main');
      for (const label of ['Anti-pattern', 'Weak', 'Developing', 'Good', 'Mature']) {
        expect(within(main).queryByText(label)).toBeNull();
      }
      answerCurrentStep((index) => (CATEGORIES[step].id === 'security' || index === 0 ? 'unsure' : 3));
      if (step < CATEGORIES.length - 1) {
        fireEvent.click(screen.getByRole('button', { name: new RegExp(`Next: ${CATEGORIES[step + 1].name}`) }));
      }
    }
    fireEvent.click(screen.getByRole('button', { name: /See results/ }));

    expect(screen.getByText('Based only on what you could confirm. 8 of 18 questions still to verify.')).toBeVisible();
    const panel = screen.getByRole('region', { name: 'Not verified (8)' });
    expect(within(panel).getByText('How is workspace access granted?')).toBeVisible();
    expect(screen.getByRole('meter', { name: 'Security score' })).toHaveAttribute('aria-valuetext', 'Not verified');
    expect(screen.getByText(/unverified foundational questions cap/)).toBeVisible();
    fireEvent.click(screen.getByRole('tab', { name: 'What-if' }));
    expect(screen.getByText(/Fixes alone cannot lift this rating/)).toBeVisible();
    expect(screen.queryByText(/already rated/)).toBeNull();
  });

  it('does not score an assessment answered only with "Not sure"', async () => {
    render(<App />);
    await screen.findByText(/No saved assessments yet/);
    fireEvent.click(screen.getByRole('button', { name: /Start assessment/ }));
    enterScope();
    for (let step = 0; step < CATEGORIES.length; step++) {
      answerCurrentStep(() => 'unsure');
      if (step < CATEGORIES.length - 1) {
        fireEvent.click(screen.getByRole('button', { name: new RegExp(`Next: ${CATEGORIES[step + 1].name}`) }));
      }
    }
    expect(screen.getByRole('button', { name: /See results/ })).toBeDisabled();
    expect(screen.getByText(/Answer at least one question/)).toBeVisible();
  });

  it('scores a completed assessment and saves it automatically', async () => {
    render(<App />);
    await screen.findByText(/No saved assessments yet/);
    completeAssessment();

    expect(screen.getByRole('img', { name: 'Health score 95 out of 100' })).toBeVisible();
    expect(screen.getByText(/caps the rating at/)).toBeVisible();
    expect(await screen.findByText('Saved to your account')).toBeVisible();
    expect(store.saveAssessment).toHaveBeenCalledTimes(1);
    expect(store.saveAssessment.mock.calls[0][1]).toMatchObject({ overallScore: 95, overallStatus: 'Needs Attention' });

    fireEvent.click(screen.getByRole('tab', { name: `Findings (${QUESTIONS.length})` }));
    fireEvent.click(screen.getByRole('button', { name: /^Critical/ }));
    expect(screen.getAllByRole('article')).toHaveLength(1);

    const doc = screen.getByRole('link', { name: /Roles in workspaces in Microsoft Fabric/ });
    expect(doc).toHaveAttribute('href', 'https://learn.microsoft.com/fabric/fundamentals/roles-workspaces');
    expect(doc).toHaveAttribute('target', '_blank');
    expect(doc).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('skips questions that do not apply using the estate profile', async () => {
    render(<App />);
    await screen.findByText(/No saved assessments yet/);
    fireEvent.click(screen.getByRole('button', { name: /Start assessment/ }));
    enterScope();

    const storage = screen.getByRole('radiogroup', { name: /Lakehouses or Warehouses/ });
    fireEvent.click(within(storage).getByRole('radio', { name: 'No' }));
    expect(within(storage).getByText('2 questions marked not applicable.')).toBeVisible();

    // The platform data-layers question on this step is now answered "Not applicable".
    const dataLayers = screen.getAllByRole('group').find((g) => within(g).queryByText(/organised across Lakehouses and Warehouses/))!;
    expect(within(dataLayers).getByRole('radio', { name: /Not applicable/ })).toBeChecked();

    fireEvent.click(within(storage).getByRole('radio', { name: 'Yes' }));
    expect(within(dataLayers).getByRole('radio', { name: /Not applicable/ })).not.toBeChecked();
  });

  it('simulates fixes in What-if and plans them in the Roadmap', async () => {
    render(<App />);
    await screen.findByText(/No saved assessments yet/);
    completeAssessment();

    // Overview teaser: one fix (the critical finding) reaches the next band.
    fireEvent.click(screen.getByRole('button', { name: /One fix to reach Excellent/ }));
    expect(screen.getByRole('tab', { name: 'What-if' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('img', { name: 'Health score 95 out of 100' })).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: /Simulate this path/ }));
    expect(screen.getByRole('img', { name: 'Health score 99 out of 100' })).toBeVisible();
    expect(screen.getByText('Simulated score 99, Excellent.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.getByRole('img', { name: 'Health score 95 out of 100' })).toBeVisible();

    fireEvent.click(screen.getByRole('tab', { name: 'Roadmap' }));
    expect(screen.getByRole('heading', { name: '30 / 60 / 90-day plan' })).toBeVisible();
    expect(screen.getAllByText('Workspace access is over-privileged').length).toBeGreaterThan(0);
    expect(screen.getByRole('region', { name: 'Quick wins: 1' })).toBeVisible();
  });

  it('explains the app on the How to use page with live-scored examples', async () => {
    render(<App />);
    await screen.findByText(/No saved assessments yet/);
    fireEvent.click(screen.getByRole('button', { name: /How to use it\?/ }));

    expect(screen.getByRole('heading', { level: 1, name: 'How Fabric Doctor works' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'How to use' })).not.toBeInTheDocument();
    // The quick-start guide comes first and is the most prominent heading after the title.
    expect(screen.getByRole('heading', { level: 2, name: 'How to use it?' })).toBeVisible();
    // Every other section starts as a closed teaser card with a question.
    for (const section of ['Glossary', 'Guardrails', 'Limitations and caveats', 'Disclaimer and sources', 'How to interpret results']) {
      expect(screen.getByRole('button', { name: new RegExp(`^${section}`), expanded: false })).toBeVisible();
    }
    expect(screen.getByRole('button', { name: /Can a score of 95 still need attention\?/ })).toBeVisible();
    expect(screen.queryByText('Score alone:')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /^Worked examples/ }));
    const examples = screen.getByRole('region', { name: /^Worked examples/ });
    for (const score of ['74', '52', '95']) {
      expect(within(examples).getByText(score)).toBeVisible();
    }
    expect(within(examples).getByText('Score alone:')).toBeVisible();

    fireEvent.click(screen.getAllByRole('button', { name: /Start assessment/ }).at(-1)!);
    enterScope();
    expect(screen.getByRole('heading', { level: 1, name: CATEGORIES[0].name })).toBeVisible();
  });

  it('explains FAR to first-time users before the run steps', async () => {
    render(<App />);
    await screen.findByText(/No saved assessments yet/);
    fireEvent.click(screen.getByRole('button', { name: /How to use it\?/ }));

    fireEvent.click(screen.getByRole('button', { name: /^FAR explained/ }));
    const primer = screen.getByRole('region', { name: /FAR explained/ });
    expect(within(primer).getByRole('table', { name: 'FAR review dimensions' })).toBeVisible();
    const outputs = within(primer).getByRole('table', { name: 'FAR output files and how Fabric Doctor uses them' });
    expect(within(outputs).getByRole('rowheader', { name: 'findings.json' })).toBeVisible();
    expect(within(primer).getByText(/could not read what it needed/)).toBeVisible();
    expect(within(primer).getByText(/measure different things/)).toBeVisible();
    // The primer comes before Step 1 in the page and in the table of contents.
    const toc = within(screen.getByRole('navigation', { name: 'On this page' })).getAllByRole('link').map((l) => l.textContent);
    expect(toc.indexOf('FAR explained')).toBeLessThan(toc.indexOf('Step 1: Run FAR (local or Fabric)'));
  });

  it('lets the reader compare and switch between local and Fabric mode for running FAR', async () => {
    render(<App />);
    await screen.findByText(/No saved assessments yet/);
    fireEvent.click(screen.getByRole('button', { name: /How to use it\?/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Step 1: Run FAR/ }));

    const comparison = screen.getByRole('table', { name: 'Local mode compared with Fabric mode' });
    expect(within(comparison).getByRole('rowheader', { name: 'What it creates in the tenant' })).toBeVisible();

    const local = screen.getByRole('tab', { name: /Option A: Local mode/ });
    const fabric = screen.getByRole('tab', { name: /Option B: Fabric mode/ });
    expect(local).toHaveAttribute('aria-selected', 'true');
    expect(within(screen.getByRole('tabpanel')).getByText(/az login --tenant/)).toBeVisible();

    // Local mode shows macOS/Linux commands by default and PowerShell commands on request, with no stray indentation.
    expect(screen.getByText(/source \.venv\/bin\/activate/).textContent).toMatch(/\ncd far\n/);
    fireEvent.click(screen.getByRole('button', { name: 'Windows (PowerShell)' }));
    expect(screen.getByRole('button', { name: 'Windows (PowerShell)' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Scripts.Activate\.ps1/, { selector: 'code' }).textContent).toContain('Copy-Item .env.example .env.far');
    expect(screen.getByText(/01_collect\.ps1/, { selector: 'code' })).toBeVisible();
    expect(screen.queryByText(/scripts\/bash/)).toBeNull();

    fireEvent.click(fabric);
    expect(fabric).toHaveAttribute('aria-selected', 'true');
    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getByText('Download the two files')).toBeVisible();
    expect(within(panel).queryByText(/az login --tenant/)).toBeNull();

    fireEvent.keyDown(fabric, { key: 'ArrowLeft' });
    expect(local).toHaveAttribute('aria-selected', 'true');
    expect(local).toHaveFocus();
  });

  it('highlights the guide section being read as the page scrolls', async () => {
    render(<App />);
    await screen.findByText(/No saved assessments yet/);
    fireEvent.click(screen.getByRole('button', { name: /How to use it\?/ }));
    const toc = screen.getByRole('navigation', { name: 'On this page' });
    const ids = within(toc).getAllByRole('link').map((link) => link.getAttribute('href')!.slice(1));
    let reached = -1;
    const rects = ids.map((id, index) =>
      vi.spyOn(document.getElementById(id)!, 'getBoundingClientRect').mockImplementation(
        () => ({ top: index <= reached ? -50 : 900 + index * 400 }) as DOMRect,
      ),
    );
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 10000 });
    const scrollTo = async (y: number) => {
      Object.defineProperty(window, 'scrollY', { configurable: true, value: y });
      await act(async () => {
        window.dispatchEvent(new Event('scroll'));
        await new Promise((resolve) => requestAnimationFrame(resolve));
      });
    };

    // At the top nothing has passed under the header yet, so the first entry is current.
    await scrollTo(0);
    expect(within(toc).getByRole('link', { name: 'How to use it?' })).toHaveAttribute('aria-current', 'location');

    // Scroll until "Glossary" has passed under the header.
    reached = ids.indexOf('glossary');
    await scrollTo(2000);

    expect(within(toc).getByRole('link', { name: 'Glossary' })).toHaveAttribute('aria-current', 'location');
    expect(within(toc).getByRole('link', { name: 'How to use it?' })).not.toHaveAttribute('aria-current');
    rects.forEach((spy) => spy.mockRestore());
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
  });

  it('opens guide cards one at a time, from links, or all at once', async () => {
    render(<App />);
    await screen.findByText(/No saved assessments yet/);
    fireEvent.click(screen.getByRole('button', { name: /How to use it\?/ }));

    // A card opens in place and closes again.
    const glossary = screen.getByRole('button', { name: /^Glossary/ });
    fireEvent.click(glossary);
    expect(glossary).toHaveAttribute('aria-expanded', 'true');
    expect(within(screen.getByRole('region', { name: /^Glossary/ })).getByText('Fabric mode')).toBeVisible();
    fireEvent.click(glossary);
    expect(glossary).toHaveAttribute('aria-expanded', 'false');

    // The quick-start box's "New to FAR?" link opens the FAR card it points to.
    fireEvent.click(screen.getByRole('link', { name: 'New to FAR?' }));
    expect(screen.getByRole('button', { name: /^FAR explained/ })).toHaveAttribute('aria-expanded', 'true');

    // "How to find the IDs" points inside the Step 1 card, so that card opens.
    fireEvent.click(screen.getByRole('link', { name: 'How to find the IDs' }));
    expect(screen.getByRole('button', { name: /^Step 1: Run FAR/ })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('heading', { name: 'Find your tenant ID and workspace IDs' })).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
    expect(screen.queryAllByRole('button', { expanded: false })).toHaveLength(0);
    expect(screen.getAllByRole('button', { expanded: true }).length).toBeGreaterThanOrEqual(15);
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }));
    expect(screen.getByRole('button', { name: /^FAR explained/ })).toHaveAttribute('aria-expanded', 'false');
  });

  it('credits the builder in the footer and in the guide', async () => {
    render(<App />);
    await screen.findByText(/No saved assessments yet/);
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'vinsdata.in' })).toHaveAttribute('href', 'https://vinsdata.in');

    fireEvent.click(screen.getByRole('button', { name: /How to use it\?/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Disclaimer and sources/ }));
    const disclaimer = screen.getByRole('region', { name: /^Disclaimer and sources/ });
    expect(within(disclaimer).getByRole('link', { name: 'vinsdata.in' })).toHaveAttribute('target', '_blank');
  });

  it('returns from the guide to the home screen with Back', async () => {
    render(<App />);
    await screen.findByText(/No saved assessments yet/);
    fireEvent.click(screen.getByRole('button', { name: /How to use it\?/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect(screen.queryByRole('heading', { level: 1, name: 'How Fabric Doctor works' })).toBeNull();
    expect(screen.getByRole('button', { name: /How to use it\?/ })).toBeVisible();
  });

  it('keeps the result on screen when saving fails and lets the user retry', async () => {
    store.saveAssessment.mockRejectedValueOnce(new Error('network down'));
    render(<App />);
    await screen.findByText(/No saved assessments yet/);
    completeAssessment();

    expect(await screen.findByText(/Not saved\. Couldn't save this assessment/)).toBeVisible();
    expect(screen.queryByText(/network down/)).toBeNull();
    expect(screen.getByRole('img', { name: 'Health score 95 out of 100' })).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Saved to your account')).toBeVisible();
    expect(store.saveAssessment).toHaveBeenCalledTimes(2);
  });

  it('opens a saved assessment from history', async () => {
    const answers = Object.fromEntries(QUESTIONS.map((q) => [q.id, 3 as AnswerScore]));
    const result = evaluateAssessment(answers);
    const completedAt = new Date('2026-11-01T09:30:00Z');
    store.listAssessments.mockResolvedValue({
      items: [{ id: 'a1', overallScore: result.overallScore, overallStatus: result.overallStatus, completedAt, criticalCount: 0, warningCount: 0, healthyCount: 18, scope: CONTOSO }],
      hasNextPage: false,
      endCursor: null,
    });
    store.loadAssessment.mockResolvedValue({
      id: 'a1',
      result,
      completedAt,
      rescored: false,
      savedScore: result.overallScore,
      savedStatus: result.overallStatus,
      scope: CONTOSO,
      assessedBy: 'ada.lovelace@contoso.com',
    });

    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Open/ }));

    expect(await screen.findByRole('img', { name: `Health score ${result.overallScore} out of 100` })).toBeVisible();
    expect(screen.getByText('Saved to your account')).toBeVisible();
    expect(store.loadAssessment).toHaveBeenCalledWith(expect.anything(), 'a1');
    expect(store.saveAssessment).not.toHaveBeenCalled();

    const banner = screen.getByRole('region', { name: 'Assessment scope' });
    expect(within(banner).getByText('Contoso Retail')).toBeVisible();
    expect(within(banner).getByText('contoso.onmicrosoft.com')).toBeVisible();
    expect(within(banner).getByText('Sales-Prod, Finance-Prod')).toBeVisible();
    expect(within(banner).getByText('F64 prod-01')).toBeVisible();
    expect(within(banner).getByText('Production')).toBeVisible();
  });

  it('deletes a saved assessment only after confirmation', async () => {
    store.listAssessments.mockResolvedValue({
      items: [{ id: 'a1', overallScore: 74, overallStatus: 'Healthy', completedAt: new Date('2026-11-01T09:30:00Z'), criticalCount: 0, warningCount: 3, healthyCount: 15, scope: EMPTY_SCOPE }],
      hasNextPage: false,
      endCursor: null,
    });
    render(<App />);
    expect(await screen.findByText('Scope not recorded')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /Delete assessment from/ }));
    expect(store.deleteAssessment).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    });
    expect(store.deleteAssessment).toHaveBeenCalledWith(expect.anything(), 'a1');
    await waitFor(() => expect(screen.queryByRole('button', { name: /Open/ })).toBeNull());
  });

  it('records what is being assessed before the questions and shows it on the report', async () => {
    render(<App />);
    await screen.findByText(/No saved assessments yet/);
    fireEvent.click(screen.getByRole('button', { name: /Start assessment/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'What are you assessing?' })).toBeVisible();

    // The organisation is required.
    fireEvent.click(screen.getByRole('button', { name: /Start questions/ }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the organisation or client');
    expect(screen.getByRole('heading', { level: 1, name: 'What are you assessing?' })).toBeVisible();

    fireEvent.change(screen.getByRole('textbox', { name: /Organisation or client/ }), { target: { value: '  Contoso   Retail ' } });
    fireEvent.click(screen.getByRole('button', { name: /Use my sign-in domain \(contoso\.com\)/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'Specific workspaces' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Workspace names' }), { target: { value: 'Sales-Prod\n Finance-Prod ,' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Production' }));
    fireEvent.click(screen.getByRole('button', { name: /Start questions/ }));

    const assessing = screen.getByRole('region', { name: 'Assessing' });
    expect(within(assessing).getByText('Contoso Retail')).toBeVisible();
    expect(within(assessing).getByText('Sales-Prod, Finance-Prod · Production')).toBeVisible();

    // Changing scope mid-way returns to the same step with the answers kept.
    fireEvent.click(within(assessing).getByRole('button', { name: /Change/ }));
    expect(screen.getByRole('textbox', { name: /Organisation or client/ })).toHaveValue('Contoso Retail');
    fireEvent.click(screen.getByRole('button', { name: /Save and return/ }));
    expect(screen.getByRole('heading', { level: 1, name: CATEGORIES[0].name })).toBeVisible();

    for (let step = 0; step < CATEGORIES.length; step++) {
      answerCurrentStep(() => 4);
      if (step < CATEGORIES.length - 1) {
        fireEvent.click(screen.getByRole('button', { name: new RegExp(`Next: ${CATEGORIES[step + 1].name}`) }));
      }
    }
    fireEvent.click(screen.getByRole('button', { name: /See results/ }));

    const banner = screen.getByRole('region', { name: 'Assessment scope' });
    expect(within(banner).getByText('Contoso Retail')).toBeVisible();
    expect(within(banner).getByText('contoso.com')).toBeVisible();
    expect(within(banner).getByText('ada.lovelace@contoso.com')).toBeVisible();
    await screen.findByText('Saved to your account');
    expect(store.saveAssessment.mock.calls[0][3]).toEqual({
      organization: 'Contoso Retail',
      tenant: 'contoso.com',
      workspaces: 'Sales-Prod, Finance-Prod',
      capacity: '',
      environment: 'production',
    });
  });

  it('refuses a FAR review that covered no workspaces and explains why', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Import FAR review/ }));
    fireEvent.change(screen.getByLabelText(/^Findings/), { target: { files: [jsonFile('findings.json', emptyFarFindings())] } });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('FAR reviewed 0 workspaces');
    expect(alert).toHaveTextContent('Premium Per User');
    expect(alert).toHaveTextContent('To see the exact reason, add workspace_inventory.json');
    expect(screen.queryByRole('region', { name: 'FAR review summary' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Continue/ })).toBeDisabled();

    // With the inventory, the message names the workspace and the cause.
    const id = '33333333-3333-4333-8333-333333333333';
    const inventory = skippedInventory([id], [{ id, state: 'Active', isOnDedicatedCapacity: false }]);
    fireEvent.change(screen.getByLabelText(/^Workspace inventory/), { target: { files: [jsonFile('workspace_inventory.json', inventory)] } });
    expect(await screen.findByText(new RegExp(`Workspace ${id} was skipped: it is on Pro \\(shared\\) capacity`))).toBeVisible();
    expect(screen.queryByText(/To see the exact reason/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Continue/ })).toBeDisabled();
  });

  it('offers next steps for an empty FAR review and keeps the files while the guide is open', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>(async () => {});
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }));
    try {
      render(<App />);
      fireEvent.click(await screen.findByRole('button', { name: /Import FAR review/ }));
      const id = '33333333-3333-4333-8333-333333333333';
      const inventory = skippedInventory([id], [{ id, isOnDedicatedCapacity: false }]);
      fireEvent.change(screen.getByLabelText(/^Findings/), { target: { files: [jsonFile('findings.json', emptyFarFindings())] } });
      fireEvent.change(screen.getByLabelText(/^Workspace inventory/), { target: { files: [jsonFile('workspace_inventory.json', inventory)] } });
      const reason = new RegExp(`Workspace ${id} was skipped`);
      await screen.findByText(reason);
      expect(screen.getByRole('region', { name: 'What to do next' })).toHaveTextContent("Fabric Doctor can't rerun FAR for you");

      fireEvent.click(screen.getByRole('button', { name: 'Copy steps for rerunning FAR' }));
      expect(await screen.findByRole('button', { name: 'Steps copied' })).toBeVisible();
      expect(writeText.mock.calls[0][0]).toMatch(reason);
      expect(writeText.mock.calls[0][0]).toContain('01_collect.ps1');

      // The guide opens at the FAR steps, and Back returns to the same files.
      fireEvent.click(screen.getByRole('button', { name: 'Open the FAR guide' }));
      expect(screen.getByRole('button', { name: /Step 1: Run FAR on your tenant/ })).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(screen.getByRole('button', { name: 'Back' }));
      expect(screen.getByText(reason)).toBeVisible();

      fireEvent.click(screen.getByRole('button', { name: 'Import new files' }));
      expect(screen.queryByText(reason)).not.toBeInTheDocument();
      expect(screen.getAllByText('No file chosen')).toHaveLength(2);

      fireEvent.change(screen.getByLabelText(/^Findings/), { target: { files: [jsonFile('findings.json', emptyFarFindings())] } });
      fireEvent.click(await screen.findByRole('button', { name: 'Answer without FAR' }));
      expect(screen.getByRole('textbox', { name: /Organisation or client/ })).toHaveValue('');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('imports a FAR review, pre-fills answers from evidence and saves the evidence', async () => {
    render(<App />);
    await screen.findByText(/No saved assessments yet/);
    fireEvent.click(screen.getByRole('button', { name: /Import FAR review/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Import a FAR review' })).toBeVisible();
    expect(screen.getByRole('button', { name: /Continue/ })).toBeDisabled();

    // A wrong file explains itself.
    fireEvent.change(screen.getByLabelText(/^Findings/), { target: { files: [jsonFile('nope.json', { hello: 'world' })] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('This is not a FAR findings file');

    fireEvent.change(screen.getByLabelText(/^Findings/), { target: { files: [jsonFile('findings.json', farFindings())] } });
    fireEvent.change(screen.getByLabelText(/^Workspace inventory/), { target: { files: [jsonFile('workspace_inventory.json', farInventory())] } });
    const summary = await screen.findByRole('region', { name: 'FAR review summary' });
    expect(within(summary).getByText('Sales-Prod')).toBeVisible();
    expect(within(summary).getByText('Paused')).toBeVisible();
    expect(within(summary).getByText(/could not read item contents in Sales-Dev/)).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    // Scope comes from FAR; only the organisation is typed.
    expect(screen.getByRole('textbox', { name: 'Workspace names' })).toHaveValue('Sales-Prod, Sales-Dev');
    expect(screen.getByRole('textbox', { name: /Capacity/ })).toHaveValue('trial-cap (FT1), dev-cap (F4)');
    expect(screen.getByRole('radio', { name: 'Mixed' })).toBeChecked();
    enterScope();

    // Production on a Trial capacity: pre-filled 0, everything else locked until overridden.
    const capacity = screen.getAllByRole('group').find((g) => within(g).queryByText(/How is Fabric capacity sized/))!;
    expect(within(capacity).getByText('Answered from FAR evidence')).toBeVisible();
    expect(within(capacity).getByRole('radio', { name: /Production runs on a trial capacity/ })).toBeChecked();
    const separate = within(capacity).getByRole('radio', { name: /Production and non-production workloads run on separate/ });
    expect(separate).toBeDisabled();
    fireEvent.click(within(capacity).getByRole('button', { name: /Override FAR evidence/ }));
    expect(separate).toBeEnabled();

    // Answer what FAR could not, using the first answer the evidence allows.
    const answerOpen = () => {
      for (const group of screen.getAllByRole('group').filter((g) => g.tagName === 'FIELDSET')) {
        const radios = within(group).getAllByRole('radio') as HTMLInputElement[];
        if (!radios.some((r) => r.checked)) fireEvent.click(radios.find((r) => !r.disabled)!);
      }
    };
    answerOpen();

    // Data-loads questions are not applicable: the inventory has no pipelines, notebooks or dataflows.
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`Next: ${CATEGORIES[1].name}`) }));
    const ingestion = screen.getAllByRole('group').find((g) => within(g).queryByText(/How do your pipelines load data/))!;
    expect(within(ingestion).getByRole('radio', { name: /Not applicable/ })).toBeChecked();

    for (let step = 1; step < CATEGORIES.length; step++) {
      answerOpen();
      if (step < CATEGORIES.length - 1) {
        fireEvent.click(screen.getByRole('button', { name: new RegExp(`Next: ${CATEGORIES[step + 1].name}`) }));
      }
    }
    fireEvent.click(screen.getByRole('button', { name: /See results/ }));

    const banner = screen.getByRole('region', { name: 'Assessment scope' });
    expect(within(banner).getByText(/Based on a FAR review from/)).toBeVisible();
    await screen.findByText('Saved to your account');
    const saved = store.saveAssessment.mock.calls[0][4];
    expect(saved.farReviewedAt).toBe('2026-12-13T16:05:58.620829+00:00');
    expect(saved.notes['platform-capacity']).toEqual({ kind: 'verified', summary: expect.stringMatching(/Trial/) });
    expect(saved.notes['governance-tenant-settings'].kind).toBe('bounded');

    fireEvent.click(screen.getByRole('tab', { name: /Findings/ }));
    expect(screen.getAllByText(/Answered from FAR evidence\./).length).toBeGreaterThan(0);
  });

  it('offers recently assessed scopes as one-click shortcuts', async () => {
    store.listAssessments.mockResolvedValue({
      items: [{ id: 'a1', overallScore: 74, overallStatus: 'Healthy', completedAt: new Date('2026-11-01T09:30:00Z'), criticalCount: 0, warningCount: 3, healthyCount: 15, scope: CONTOSO }],
      hasNextPage: false,
      endCursor: null,
    });
    render(<App />);
    expect(await screen.findByText(/Contoso Retail/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /Start assessment/ }));

    fireEvent.click(await screen.findByRole('button', { name: /Contoso Retail/ }));
    expect(screen.getByRole('textbox', { name: /Organisation or client/ })).toHaveValue('Contoso Retail');
    expect(screen.getByRole('textbox', { name: 'Workspace names' })).toHaveValue('Sales-Prod, Finance-Prod');
    expect(screen.getByRole('radio', { name: 'Production' })).toBeChecked();
  });

  it('shows an actionable error when history cannot load', async () => {
    store.listAssessments.mockRejectedValueOnce(new Error('boom'));
    render(<App />);
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your saved assessments");
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/No saved assessments yet/)).toBeVisible();
  });
});
