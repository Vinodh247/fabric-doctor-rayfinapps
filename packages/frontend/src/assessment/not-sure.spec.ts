import {
  CATEGORIES,
  NOT_APPLICABLE,
  NOT_SURE,
  QUESTIONS,
  buildRoadmap,
  evaluateAssessment,
  evidenceNotes,
  pathToNextBand,
  type Answer,
  type QuestionEvidence,
} from '@rayfin-app/shared';
import { describe, expect, it } from 'vitest';

const all = (answer: Answer) => Object.fromEntries(QUESTIONS.map((q) => [q.id, answer])) as Record<string, Answer>;
const inCategory = (id: string, answer: Answer) =>
  Object.fromEntries(QUESTIONS.filter((q) => q.category === id).map((q) => [q.id, answer]));

describe('"Not sure" answers', () => {
  it('are left out of the score and reported, with no finding', () => {
    const result = evaluateAssessment({ ...all(2), 'security-workspace-access': NOT_SURE });
    expect(result.overallScore).toBe(evaluateAssessment(all(2)).overallScore);
    expect(result.notSure).toEqual(['security-workspace-access']);
    expect(result.notApplicable).toEqual([]);
    expect(result.findings.some((f) => f.questionId === 'security-workspace-access')).toBe(false);
    expect(result.categories.find((c) => c.category === 'security')).toMatchObject({ assessed: true, notSureCount: 1, notApplicableCount: 0 });
  });

  it('never earn a category any points when nothing in it is known', () => {
    const result = evaluateAssessment({ ...all(2), ...inCategory('security', NOT_SURE) });
    expect(result.categories.find((c) => c.category === 'security')).toMatchObject({ assessed: false, score: 0, notSureCount: 3 });
    expect(result.overallScore).toBe(evaluateAssessment(all(2)).overallScore);
    expect(result.maximumScore).toBe(100);
  });

  it('cap the rating at Needs Attention while a foundational question is not verified', () => {
    for (const q of QUESTIONS) {
      const result = evaluateAssessment({ ...all(4), [q.id]: NOT_SURE });
      expect(result.overallStatus).toBe(q.zeroIsCritical ? 'Needs Attention' : 'Excellent');
      expect(result.ratingCapped).toBe(q.zeroIsCritical);
      expect(result.categories.find((c) => c.category === q.category)?.capped).toBe(q.zeroIsCritical);
    }
  });

  it('never rate better than admitting the worst answer to a foundational question', () => {
    const rank = ['Critical', 'High Risk', 'Needs Attention', 'Healthy', 'Excellent'];
    for (const q of QUESTIONS.filter((q) => q.zeroIsCritical)) {
      const admitted = evaluateAssessment({ ...all(4), [q.id]: 0 }).overallStatus;
      const unsure = evaluateAssessment({ ...all(4), [q.id]: NOT_SURE }).overallStatus;
      expect(rank.indexOf(unsure)).toBeLessThanOrEqual(rank.indexOf(admitted));
    }
  });

  it('do not raise a rating that is already lower, and leave no path past the cap', () => {
    expect(evaluateAssessment({ ...all(0), 'security-workspace-access': NOT_SURE }).overallStatus).toBe('Critical');
    expect(pathToNextBand(evaluateAssessment({ ...all(3), 'security-workspace-access': NOT_SURE }))).toBeNull();
  });

  it('list foundational questions first', () => {
    const { notSure } = evaluateAssessment({ ...all(NOT_SURE), [QUESTIONS[0].id]: 3 });
    const critical = notSure.map((id) => QUESTIONS.find((q) => q.id === id)!.zeroIsCritical);
    expect(critical).toEqual([...critical].sort((a, b) => Number(b) - Number(a)));
  });

  it('cannot produce a result on their own', () => {
    expect(() => evaluateAssessment(all(NOT_SURE))).toThrow('no scored answers');
  });

  it('mix with not applicable without being scored', () => {
    const result = evaluateAssessment({ ...all(4), 'engineering-delta-maintenance': NOT_APPLICABLE, 'engineering-ingestion': NOT_SURE });
    expect(result.overallScore).toBe(100);
    expect(result.categories.find((c) => c.category === 'data-engineering')).toMatchObject({ notApplicableCount: 1, notSureCount: 1 });
  });

  it('work with the roadmap and the path to the next band', () => {
    for (const category of CATEGORIES) {
      const result = evaluateAssessment({ ...all(1), ...inCategory(category.id, NOT_SURE) });
      expect(buildRoadmap(result).items).toHaveLength(15);
      expect(pathToNextBand(result)?.steps.length).toBeGreaterThan(0);
    }
  });

  it('count as an override only when FAR already answered the question', () => {
    const base = { questionId: 'q', summary: 's', gaps: [], sources: [], min: 0, max: 0 } as const;
    const evidence = {
      a: { ...base, questionId: 'a', kind: 'verified', suggested: 0 },
      b: { ...base, questionId: 'b', kind: 'bounded', max: 2 },
    } as unknown as Record<string, QuestionEvidence>;
    const notes = evidenceNotes(evidence, { a: NOT_SURE, b: NOT_SURE });
    expect(notes.a.kind).toBe('overridden');
    expect(notes.b.kind).toBe('bounded');
  });
});
