import type { AnswerOption, Question } from '@rayfin-app/shared';

function hash(text: string): number {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) {
    value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  }
  // Final mix, so ids that differ only in their last character do not sort next to each other.
  value = Math.imul(value ^ (value >>> 15), 2246822507);
  return (value ^ (value >>> 13)) >>> 0;
}

/**
 * Options in a mixed order, so their position does not give away how they are rated.
 * The order depends only on the question, so it never moves while someone is answering.
 */
export function displayOptions(question: Question): AnswerOption[] {
  const key = (option: AnswerOption) => hash(`${question.id}:${option.score}`);
  return [...question.options].sort((a, b) => key(a) - key(b));
}
