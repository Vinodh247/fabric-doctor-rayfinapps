import { QUESTIONS } from '@rayfin-app/shared';
import { describe, expect, it } from 'vitest';

import { displayOptions } from './option-order';

describe('displayOptions', () => {
  it('keeps every option, in the same order each time', () => {
    for (const q of QUESTIONS) {
      const shown = displayOptions(q);
      expect([...shown].sort((a, b) => a.score - b.score)).toEqual([...q.options]);
      expect(displayOptions(q)).toEqual(shown);
    }
  });

  it('never lists options from worst to best or best to worst', () => {
    for (const q of QUESTIONS) {
      const order = displayOptions(q).map((o) => o.score).join('');
      expect(['01234', '43210']).not.toContain(order);
    }
  });

  it('does not favour one position for the best or worst option', () => {
    for (const score of [0, 4]) {
      const positions = QUESTIONS.map((q) => displayOptions(q).findIndex((o) => o.score === score));
      expect(new Set(positions).size).toBeGreaterThanOrEqual(4);
      for (const p of new Set(positions)) expect(positions.filter((x) => x === p).length).toBeLessThanOrEqual(QUESTIONS.length / 2);
    }
  });
});
