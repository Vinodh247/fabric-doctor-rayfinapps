import {
  CATEGORIES,
  NOT_APPLICABLE,
  NOT_SURE,
  QUESTIONS,
  getUnansweredQuestions,
  hasScoredAnswer,
  isWithinEvidence,
  type Answer,
  type AssessmentAnswers,
  type AssessmentScope,
  type Question,
  type QuestionEvidence,
} from '@rayfin-app/shared';
import { ArrowLeft, ArrowRight, Ban, Check, ChevronDown, CircleHelp, Gauge, Layers, LockOpen, ScanSearch } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { ScopeCard } from '@/components/scope-summary';
import { Button } from '@/components/ui/button';
import { ESTATE_PROFILE, profileAnswer } from '@/lib/estate-profile';
import { displayOptions } from '@/lib/option-order';
import { CATEGORY_ICONS } from '@/lib/tones';
import { cn } from '@/lib/utils';

interface AssessmentScreenProps {
  answers: AssessmentAnswers;
  step: number;
  /** What is being assessed, shown as a reminder with a way to change it. */
  scope: AssessmentScope;
  onEditScope: () => void;
  /** Per-question evidence from an imported FAR review. */
  evidence?: Record<string, QuestionEvidence>;
  /** Sets an answer; undefined clears it. */
  onAnswer: (questionId: string, answer: Answer | undefined) => void;
  onStepChange: (step: number) => void;
  onComplete: () => void;
}

const QUESTION_NUMBER = new Map(QUESTIONS.map((q, index) => [q.id, index + 1]));

function questionsFor(step: number): Question[] {
  return QUESTIONS.filter((q) => q.category === CATEGORIES[step].id);
}

function answeredCount(questions: Question[], answers: AssessmentAnswers): number {
  return questions.filter((q) => answers[q.id] !== undefined).length;
}

export function AssessmentScreen({ answers, step, scope, onEditScope, evidence, onAnswer, onStepChange, onComplete }: AssessmentScreenProps) {
  const category = CATEGORIES[step];
  const questions = questionsFor(step);
  const stepComplete = answeredCount(questions, answers) === questions.length;
  const isLastStep = step === CATEGORIES.length - 1;
  const unanswered = getUnansweredQuestions(answers);
  const totalAnswered = QUESTIONS.length - unanswered.length;
  const Icon = CATEGORY_ICONS[category.id];

  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  const firstIncompleteStep = CATEGORIES.findIndex((c) => QUESTIONS.some((q) => q.category === c.id && unanswered.includes(q.id)));

  return (
    <div className="grid grid-cols-1 gap-600 py-600 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-800 lg:py-800">
      {/* Progress rail */}
      <nav aria-label="Assessment progress" className="lg:sticky lg:top-20 lg:self-start">
        <div className="mb-400">
          <ScopeCard scope={scope} onChange={onEditScope} />
        </div>
        <div className="mb-400 flex items-center justify-between lg:flex-col lg:items-start lg:gap-200 lg:px-300">
          <span className="text-200 leading-200 font-semibold tracking-wide text-muted-foreground uppercase">
            Step {step + 1} of {CATEGORIES.length}
          </span>
          <span className="font-numeric text-300 leading-300 text-muted-foreground tabular-nums">
            {totalAnswered}/{QUESTIONS.length} answered
          </span>
        </div>
        <div className="mb-400 h-1 overflow-hidden rounded-full bg-muted lg:hidden" aria-hidden>
          <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${(totalAnswered / QUESTIONS.length) * 100}%` }} />
        </div>
        <ol className="hidden flex-col gap-100 lg:flex">
          {CATEGORIES.map((c, index) => {
            const done = answeredCount(questionsFor(index), answers);
            const complete = done === 3;
            const current = index === step;
            const StepIcon = CATEGORY_ICONS[c.id];
            return (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => onStepChange(index)}
                  aria-current={current ? 'step' : undefined}
                  className={cn(
                    'flex w-full items-center gap-300 rounded-lg px-300 py-200 text-left transition-colors',
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                    current ? 'bg-card shadow-sm ring-1 ring-border' : 'hover:bg-card/70',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-7 w-7 shrink-0 items-center justify-center rounded-md',
                      complete ? 'bg-primary text-primary-foreground' : current ? 'bg-accent text-accent-foreground' : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {complete ? <Check aria-hidden className="icon-size-200" /> : <StepIcon aria-hidden className="icon-size-200" />}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className={cn('truncate text-300 leading-300', current ? 'font-semibold' : 'font-medium')}>{c.name}</span>
                    <span className="flex gap-100 pt-100" aria-label={`${done} of 3 answered`}>
                      {[0, 1, 2].map((i) => (
                        <span key={i} className={cn('h-1 w-5 rounded-full', i < done ? 'bg-primary' : 'bg-border')} />
                      ))}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Category step */}
      <section aria-labelledby="step-heading" className="flex min-w-0 flex-col gap-600">
        <header className="flex items-start gap-400">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
            <Icon aria-hidden className="icon-size-400" />
          </span>
          <div className="flex flex-col gap-100">
            <h1 id="step-heading" ref={headingRef} tabIndex={-1} className="font-heading text-hero-700 leading-hero-700 font-bold tracking-tight outline-none">
              {category.name}
            </h1>
            <p className="text-300 leading-300 text-muted-foreground">
              {category.description} Worth {category.maximumScore} of 100 points.
            </p>
          </div>
        </header>

        {step === 0 && evidence && (
          <p className="flex items-start gap-200 rounded-xl border border-border bg-card px-400 py-300 text-300 leading-300">
            <ScanSearch aria-hidden className="mt-100-nudge icon-size-200 shrink-0 text-brand-foreground" />
            <span>
              Answers backed by your FAR review are pre-filled, and answers the evidence rules out are locked. Check each one,
              and override where you know more than FAR can see.
            </span>
          </p>
        )}
        {step === 0 && (
          <p className="text-300 leading-300 text-muted-foreground">
            Choose the description closest to what is true in production today. Options are in no particular order, and you see
            how each answer is rated in the results. If you don&apos;t know, choose <strong className="font-semibold">Not sure</strong> rather than guess.
          </p>
        )}
        {step === 0 && <EstateProfile answers={answers} onAnswer={onAnswer} />}

        {questions.map((question) => (
          <QuestionCard
            key={question.id}
            question={question}
            value={answers[question.id]}
            evidence={evidence?.[question.id]}
            onAnswer={onAnswer}
          />
        ))}

        <footer className="flex flex-wrap items-center justify-between gap-300 border-t border-border pt-600">
          <Button variant="secondary" onClick={() => onStepChange(step - 1)} disabled={step === 0}>
            <ArrowLeft />
            Back
          </Button>
          <div className="flex flex-wrap items-center justify-end gap-300">
            {isLastStep && stepComplete && unanswered.length > 0 && firstIncompleteStep >= 0 && (
              <button
                type="button"
                onClick={() => onStepChange(firstIncompleteStep)}
                className="text-300 leading-300 font-medium text-brand-foreground underline-offset-4 hover:underline"
              >
                {unanswered.length} unanswered in {CATEGORIES[firstIncompleteStep].name}
              </button>
            )}
            {isLastStep && unanswered.length === 0 && !hasScoredAnswer(answers) && (
              <span className="text-300 leading-300 text-muted-foreground">Answer at least one question with something other than Not sure to get a score.</span>
            )}
            {isLastStep ? (
              <Button onClick={onComplete} disabled={unanswered.length > 0 || !hasScoredAnswer(answers)}>
                <Gauge />
                See results
              </Button>
            ) : (
              <Button onClick={() => onStepChange(step + 1)} disabled={!stepComplete}>
                Next: {CATEGORIES[step + 1].name}
                <ArrowRight />
              </Button>
            )}
          </div>
        </footer>
      </section>
    </div>
  );
}

function QuestionCard({
  question,
  value,
  evidence,
  onAnswer,
}: {
  question: Question;
  value: Answer | undefined;
  evidence?: QuestionEvidence;
  onAnswer: (questionId: string, answer: Answer | undefined) => void;
}) {
  const number = QUESTION_NUMBER.get(question.id);
  const promptId = `${question.id}-prompt`;
  const [override, setOverride] = useState(false);
  // An answer already outside the evidence (e.g. chosen earlier with the override) keeps the card unlocked.
  const unlocked = override || (value !== undefined && !isWithinEvidence(evidence, value));
  // When FAR already answers the question, "Not sure" would discard that evidence, so it needs the override.
  const offerNotSure = typeof evidence?.suggested !== 'number' || unlocked || value === NOT_SURE;
  const bounded = evidence !== undefined && (evidence.min > 0 || evidence.max < 4);
  return (
    <fieldset className="rounded-2xl border border-border bg-card p-500 shadow-xs md:p-600" aria-labelledby={promptId}>
      <div className="mb-400 flex flex-col gap-100">
        <span className="font-numeric text-200 leading-200 font-semibold text-brand-foreground">
          Question {number} of {QUESTIONS.length}
        </span>
        <h2 id={promptId} className="text-500 leading-500 font-semibold">
          {question.prompt}
        </h2>
        {question.helpText && <p className="text-300 leading-300 text-muted-foreground">{question.helpText}</p>}
      </div>
      {evidence && <EvidencePanel evidence={evidence} value={value} />}
      <div className="flex flex-col gap-200">
        {displayOptions(question).map((option) => {
          const selected = value === option.score;
          const ruledOut = !unlocked && !isWithinEvidence(evidence, option.score);
          const suggested = evidence?.suggested === option.score;
          return (
            <label
              key={option.score}
              className={cn(
                'group flex items-start gap-300 rounded-xl border px-400 py-300 transition-colors',
                'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
                ruledOut ? 'cursor-not-allowed border-dashed border-border opacity-55' : 'cursor-pointer',
                selected ? 'border-primary bg-accent' : !ruledOut && 'border-border hover:border-input hover:bg-hover',
              )}
            >
              <input
                type="radio"
                name={question.id}
                value={option.score}
                checked={selected}
                disabled={ruledOut}
                onChange={() => onAnswer(question.id, option.score)}
                className="sr-only"
              />
              <span
                aria-hidden
                className={cn(
                  'mt-100-nudge flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
                  selected ? 'border-primary' : 'border-input',
                )}
              >
                {selected && <span className="h-2.5 w-2.5 rounded-full bg-primary" />}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-100-nudge">
                <span className={cn('text-300 leading-300', selected ? 'font-medium text-accent-foreground' : 'text-foreground')}>{option.label}</span>
                {suggested && <span className="text-200 leading-200 font-semibold text-brand-foreground">Suggested by FAR</span>}
                {ruledOut && <span className="text-200 leading-200 text-muted-foreground">Ruled out by FAR evidence</span>}
              </span>
            </label>
          );
        })}
        {bounded && !unlocked && (
          <Button variant="ghost" onClick={() => setOverride(true)} className="w-fit text-[length:var(--text-200)]">
            <LockOpen />
            Override FAR evidence
          </Button>
        )}
        {question.notApplicable && (
          <UnscoredOption
            questionId={question.id}
            answer={NOT_APPLICABLE}
            selected={value === NOT_APPLICABLE}
            icon={<Ban className="icon-size-100" />}
            title="Not applicable"
            detail={`${question.notApplicable.label}. Excluded from the score.`}
            onAnswer={onAnswer}
          />
        )}
        {offerNotSure && (
          <UnscoredOption
            questionId={question.id}
            answer={NOT_SURE}
            selected={value === NOT_SURE}
            icon={<CircleHelp className="icon-size-100" />}
            title="Not sure"
            detail="Left out of the score and listed in the results as something to verify."
            onAnswer={onAnswer}
          />
        )}
      </div>
    </fieldset>
  );
}

/** An answer that is not scored: "Not applicable" or "Not sure". */
function UnscoredOption({
  questionId,
  answer,
  selected,
  icon,
  title,
  detail,
  onAnswer,
}: {
  questionId: string;
  answer: typeof NOT_APPLICABLE | typeof NOT_SURE;
  selected: boolean;
  icon: ReactNode;
  title: string;
  detail: string;
  onAnswer: (questionId: string, answer: Answer | undefined) => void;
}) {
  return (
    <label
      className={cn(
        'group flex cursor-pointer items-start gap-300 rounded-xl border border-dashed px-400 py-300 transition-colors',
        'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
        selected ? 'border-primary bg-accent' : 'border-input hover:bg-hover',
      )}
    >
      <input
        type="radio"
        name={questionId}
        value={answer}
        checked={selected}
        onChange={() => onAnswer(questionId, answer)}
        className="sr-only"
      />
      <span
        aria-hidden
        className={cn(
          'mt-100-nudge flex h-5 w-5 shrink-0 items-center justify-center rounded-full border',
          selected ? 'border-primary bg-primary text-primary-foreground' : 'border-input text-muted-foreground',
        )}
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-100-nudge">
        <span className={cn('text-300 leading-300', selected ? 'font-medium text-accent-foreground' : 'text-foreground')}>{title}</span>
        <span className="text-200 leading-200 text-muted-foreground">{detail}</span>
      </span>
    </label>
  );
}

const EVIDENCE_LABEL: Record<QuestionEvidence['kind'], string> = {
  verified: 'Answered from FAR evidence',
  bounded: 'Narrowed by FAR evidence',
  context: 'Related FAR findings',
};

function EvidencePanel({ evidence, value }: { evidence: QuestionEvidence; value: Answer | undefined }) {
  const [open, setOpen] = useState(false);
  const overridden =
    value !== undefined &&
    (!isWithinEvidence(evidence, value) || (evidence.kind === 'verified' && evidence.suggested !== undefined && value !== evidence.suggested));
  const flagged = evidence.sources.filter((s) => s.flagged === true).length;
  return (
    <div
      className={cn(
        'mb-400 flex flex-col gap-200 rounded-xl border px-400 py-300',
        evidence.kind === 'context' ? 'border-border bg-muted/50' : 'border-primary/40 bg-accent/50',
      )}
    >
      <span className="flex flex-wrap items-center gap-200 text-200 leading-200 font-semibold tracking-wide text-brand-foreground uppercase">
        <ScanSearch aria-hidden className="icon-size-100" />
        {EVIDENCE_LABEL[evidence.kind]}
        {overridden && <span className="rounded-full bg-band-attention/15 px-200 tracking-normal text-band-attention normal-case">You overrode this</span>}
      </span>
      <p className="text-300 leading-300">{evidence.summary}</p>
      {evidence.gaps.length > 0 && (
        <ul className="flex flex-col gap-100 text-200 leading-200 text-muted-foreground">
          {evidence.gaps.map((gap) => (
            <li key={gap}>{gap}</li>
          ))}
        </ul>
      )}
      {evidence.sources.length > 0 && (
        <>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className="flex w-fit items-center gap-100 rounded text-200 leading-200 font-semibold text-brand-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <ChevronDown aria-hidden className={cn('icon-size-100 transition-transform', open && 'rotate-180')} />
            {evidence.sources.length} FAR {evidence.sources.length === 1 ? 'finding' : 'findings'}
            {flagged > 0 && `, ${flagged} flagged`}
          </button>
          {open && (
            <ul className="flex flex-col gap-100 text-200 leading-200">
              {evidence.sources.map((source, index) => (
                <li key={`${source.ruleId}-${source.workspace ?? ''}-${index}`} className="flex flex-wrap gap-x-200">
                  <span className="font-numeric font-semibold">{source.ruleId}</span>
                  <span>{source.title}</span>
                  {source.workspace && <span className="text-muted-foreground">· {source.workspace}</span>}
                  <span
                    className={cn(
                      'font-semibold',
                      source.flagged === true ? 'text-band-risk' : source.flagged === false ? 'text-band-healthy' : 'text-muted-foreground',
                    )}
                  >
                    · {source.flagged === true ? 'flagged' : source.flagged === false ? 'clear' : 'not assessed'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

/** Two quick questions that tailor the assessment by marking irrelevant questions not applicable. */
function EstateProfile({
  answers,
  onAnswer,
}: {
  answers: AssessmentAnswers;
  onAnswer: (questionId: string, answer: Answer | undefined) => void;
}) {
  function choose(questionIds: readonly string[], choice: 'yes' | 'no') {
    for (const id of questionIds) {
      if (choice === 'no') {
        onAnswer(id, NOT_APPLICABLE);
      } else if (answers[id] === NOT_APPLICABLE) {
        onAnswer(id, undefined);
      }
    }
  }

  return (
    <section aria-labelledby="profile-heading" className="flex flex-col gap-400 rounded-2xl border border-border bg-muted/50 p-500 md:p-600">
      <div className="flex items-start gap-300">
        <Layers aria-hidden className="mt-100 icon-size-300 shrink-0 text-brand-foreground" />
        <div className="flex flex-col gap-100">
          <h2 id="profile-heading" className="text-400 leading-400 font-semibold">
            First, your estate
          </h2>
          <p className="text-300 leading-300 text-muted-foreground">
            Two quick questions skip anything that doesn't apply to you. You can change individual answers later.
          </p>
        </div>
      </div>
      {ESTATE_PROFILE.map((item) => {
        const current = profileAnswer(answers, item.questionIds);
        const skipped = item.questionIds.length;
        return (
          <div key={item.id} role="radiogroup" aria-labelledby={`profile-${item.id}`} className="flex flex-col gap-200 md:flex-row md:items-center md:justify-between">
            <div className="flex min-w-0 flex-col">
              <span id={`profile-${item.id}`} className="text-300 leading-300 font-semibold">
                {item.prompt}
              </span>
              <span className="text-200 leading-200 text-muted-foreground">
                {current === 'no' ? `${skipped} questions marked not applicable.` : item.help}
              </span>
            </div>
            <div className="flex shrink-0 gap-200">
              {(['yes', 'no'] as const).map((choice) => (
                <button
                  key={choice}
                  type="button"
                  role="radio"
                  aria-checked={current === choice}
                  onClick={() => choose(item.questionIds, choice)}
                  className={cn(
                    'h-9 w-16 rounded-lg border text-[length:var(--text-300)] font-semibold transition-colors',
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                    current === choice ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-card hover:bg-hover',
                  )}
                >
                  {choice === 'yes' ? 'Yes' : 'No'}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}
