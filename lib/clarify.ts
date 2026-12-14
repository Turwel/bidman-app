import type { Clarification, Tender } from './types';

/** Answered clarifications that apply to a question: those linked to it and those for the whole tender. */
export const answeredFor = (t: Pick<Tender, 'clarifications'>, questionId: string): Clarification[] =>
  (t.clarifications || []).filter((c) => c.status === 'answered' && c.answer?.trim() && (!c.links?.length || c.links.includes(questionId)));
