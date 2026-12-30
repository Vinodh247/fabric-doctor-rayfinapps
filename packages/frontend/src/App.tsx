import {
  EMPTY_SCOPE,
  evaluateAssessment,
  evidenceNotes,
  type Answer,
  type AssessmentAnswers,
  type AssessmentEvaluation,
  type AssessmentEvidence,
  type AssessmentScope,
} from '@rayfin-app/shared';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { useRef, useState } from 'react';

import { AppFooter } from '@/components/app-footer';
import { AppHeader } from '@/components/app-header';
import { AboutScreen } from '@/features/about-screen';
import { Button } from '@/components/ui/button';
import { AssessmentScreen } from '@/features/assessment-screen';
import { FarImportScreen, type FarImport } from '@/features/far-import-screen';
import { ResultsScreen, type SaveState } from '@/features/results-screen';
import { ScopeScreen } from '@/features/scope-screen';
import { WelcomeScreen } from '@/features/welcome-screen';
import { loadAssessment, saveAssessment } from '@/lib/assessment-store';
import { NO_FAR_FILES, type FarFiles } from '@/lib/far-files';
import { friendlyDataError } from '@/lib/errors';
import { getRayfinClient } from '@/lib/rayfin-client';
import { useAuth } from '@/hooks/auth.context';

type View =
  | { name: 'welcome' }
  /** Guide. `fromImport` opens it at the steps for running FAR, and Back returns to the import. */
  | { name: 'about'; fromImport?: boolean }
  | { name: 'import' }
  /** Scope form. `returnStep` is set when editing scope mid-assessment. */
  | { name: 'scope'; returnStep?: number }
  | { name: 'assessment'; step: number }
  | { name: 'opening' }
  | { name: 'open-failed'; message: string }
  | {
      name: 'results';
      result: AssessmentEvaluation;
      completedAt: Date;
      assessedBy?: string;
      evidence?: AssessmentEvidence;
      save: SaveState;
      notice?: string;
    };

function App() {
  const [view, setView] = useState<View>({ name: 'welcome' });
  // Answers for the assessment being filled in. Completed results live in Rayfin Data.
  const [answers, setAnswers] = useState<AssessmentAnswers>({});
  // What the current assessment covers: organisation, tenant, workspaces and capacity.
  const [scope, setScope] = useState<AssessmentScope>(EMPTY_SCOPE);
  // The imported FAR review behind the current answers, if any.
  const [far, setFar] = useState<FarImport | null>(null);
  // Files chosen on the import screen. In memory only, and dropped once the user moves on from the import.
  const [farFiles, setFarFiles] = useState<FarFiles>(NO_FAR_FILES);
  // Evidence notes of an opened assessment, kept if its answers are reviewed and saved again.
  const [savedEvidence, setSavedEvidence] = useState<AssessmentEvidence | undefined>(undefined);
  const { session } = useAuth();
  // Guards against a stale async save or load updating a view the user has left.
  const requestId = useRef(0);

  function goTo(next: View) {
    requestId.current++;
    if (next.name !== 'import' && next.name !== 'about' && next.name !== 'scope') setFarFiles(NO_FAR_FILES);
    setView(next);
    window.scrollTo({ top: 0 });
  }

  function start() {
    setAnswers({});
    setScope(EMPTY_SCOPE);
    setFar(null);
    setFarFiles(NO_FAR_FILES);
    setSavedEvidence(undefined);
    goTo({ name: 'scope' });
  }

  function startFromFar(imported: FarImport) {
    const prefilled: AssessmentAnswers = {};
    for (const evidence of Object.values(imported.mapping.evidence)) {
      if (evidence.suggested !== undefined) prefilled[evidence.questionId] = evidence.suggested;
    }
    setAnswers(prefilled);
    setScope({ ...EMPTY_SCOPE, ...imported.mapping.scope });
    setFar(imported);
    setSavedEvidence(undefined);
    goTo({ name: 'scope' });
  }

  function currentEvidence(): AssessmentEvidence | undefined {
    if (far) {
      return { farReviewedAt: far.review.capturedAt, notes: evidenceNotes(far.mapping.evidence, answers) };
    }
    return savedEvidence;
  }

  async function save(result: AssessmentEvaluation, completedAt: Date, savedScope: AssessmentScope, evidence?: AssessmentEvidence) {
    const id = requestId.current;
    const update = (save: SaveState) =>
      setView((current) => (id === requestId.current && current.name === 'results' ? { ...current, save } : current));
    update({ status: 'saving' });
    try {
      await saveAssessment(await getRayfinClient(), result, completedAt, savedScope, evidence);
      update({ status: 'saved' });
    } catch (error) {
      update({ status: 'error', message: friendlyDataError(error, 'save this assessment') });
    }
  }

  function complete() {
    const result = evaluateAssessment(answers);
    const completedAt = new Date();
    const evidence = currentEvidence();
    goTo({ name: 'results', result, completedAt, assessedBy: session?.user?.email ?? undefined, evidence, save: { status: 'saving' } });
    void save(result, completedAt, scope, evidence);
  }

  async function open(assessmentId: string) {
    goTo({ name: 'opening' });
    const id = requestId.current;
    try {
      const loaded = await loadAssessment(await getRayfinClient(), assessmentId);
      if (id !== requestId.current) return;
      setAnswers(loaded.result.answers);
      setScope(loaded.scope);
      setFar(null);
      setSavedEvidence(loaded.evidence);
      setView({
        name: 'results',
        result: loaded.result,
        completedAt: loaded.completedAt,
        assessedBy: loaded.assessedBy || undefined,
        evidence: loaded.evidence,
        save: { status: 'saved' },
        notice: loaded.rescored
          ? `Scored with the current assessment rules. This result was originally saved as ${loaded.savedScore}/100, ${loaded.savedStatus}.`
          : undefined,
      });
    } catch (error) {
      if (id !== requestId.current) return;
      setView({ name: 'open-failed', message: friendlyDataError(error, 'open this assessment') });
    }
  }

  return (
    <div className="flex min-h-full flex-col bg-background bg-instrument-grid">
      <AppHeader
        current={view.name === 'about' ? 'about' : 'assessment'}
        onHome={() => goTo({ name: 'welcome' })}
      />
      <main className="mx-auto w-full max-w-6xl flex-1 px-400 md:px-600">
        {view.name === 'welcome' && <WelcomeScreen
            onStart={start}
            onImport={() => goTo({ name: 'import' })}
            onGuide={() => goTo({ name: 'about' })}
            onOpen={open}
          />}
        {view.name === 'import' && (
          <FarImportScreen
            files={farFiles}
            onFilesChange={setFarFiles}
            onBack={() => goTo({ name: 'welcome' })}
            onGuide={() => goTo({ name: 'about', fromImport: true })}
            onSelfReport={start}
            onContinue={startFromFar}
          />
        )}
        {view.name === 'about' && (
          <AboutScreen
            initialSection={view.fromImport ? 'run-far' : undefined}
            onStart={start}
            onImport={() => goTo({ name: 'import' })}
            onBack={() => goTo({ name: view.fromImport ? 'import' : 'welcome' })}
          />
        )}
        {view.name === 'scope' && (
          <ScopeScreen
            initial={scope}
            submitLabel={view.returnStep === undefined ? 'Start questions' : 'Save and return'}
            onBack={() =>
              view.returnStep !== undefined
                ? goTo({ name: 'assessment', step: view.returnStep })
                : goTo({ name: far ? 'import' : 'welcome' })
            }
            onSubmit={(next) => {
              setScope(next);
              goTo({ name: 'assessment', step: view.returnStep ?? 0 });
            }}
          />
        )}
        {view.name === 'assessment' && (
          <AssessmentScreen
            answers={answers}
            step={view.step}
            scope={scope}
            onEditScope={() => goTo({ name: 'scope', returnStep: view.step })}
            evidence={far?.mapping.evidence}
            onAnswer={(questionId: string, answer: Answer | undefined) =>
              setAnswers((prev) => {
                const next = { ...prev };
                if (answer === undefined) delete next[questionId];
                else next[questionId] = answer;
                return next;
              })
            }
            onStepChange={(step) => setView({ name: 'assessment', step })}
            onComplete={complete}
          />
        )}
        {view.name === 'opening' && (
          <div role="status" className="flex items-center justify-center gap-200 py-800 text-300 leading-300 text-muted-foreground">
            <Loader2 aria-hidden className="icon-size-200 animate-spin" />
            Opening assessment…
          </div>
        )}
        {view.name === 'open-failed' && (
          <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-400 py-800 text-center">
            <p className="text-400 leading-400">{view.message}</p>
            <Button variant="secondary" onClick={() => goTo({ name: 'welcome' })}>
              <ArrowLeft />
              Back to assessments
            </Button>
          </div>
        )}
        {view.name === 'results' && (
          <ResultsScreen
            result={view.result}
            completedAt={view.completedAt}
            scope={scope}
            assessedBy={view.assessedBy}
            evidence={view.evidence}
            save={view.save}
            notice={view.notice}
            onRetrySave={() => void save(view.result, view.completedAt, scope, view.evidence)}
            onReview={() => goTo({ name: 'assessment', step: 0 })}
            onRestart={start}
          />
        )}
      </main>
      <AppFooter />
    </div>
  );
}

export default App;
