import type { Task } from './types';
import { rid, today } from './utils';

/** Builds a standard bid plan working back from the deadline. */
export function buildPlan(deadline: string | null): Task[] {
  const dl = deadline ? new Date(deadline) : new Date(today().getTime() + 864e5 * 21);
  const st = today();
  const span = Math.max(5, (dl.getTime() - st.getTime()) / 864e5);
  const at = (f: number) => new Date(st.getTime() + f * span * 864e5).toISOString().slice(0, 10);
  const steps: [string, number, number, string][] = [
    ['Kick-off, read pack, compliance matrix', 0, 0.1, 'Bid Manager'],
    ['Clarification questions to buyer', 0.08, 0.3, 'Bid Manager'],
    ['Storyboards for each question', 0.1, 0.3, 'Ops lead'],
    ['First drafts', 0.25, 0.55, 'Bid Manager'],
    ['Pricing and commercial review', 0.3, 0.7, 'Finance'],
    ['Draft review (gate 1)', 0.55, 0.65, 'Director'],
    ['Revisions and evidence', 0.62, 0.8, 'Bid Manager'],
    ['Final review and proofread (gate 2)', 0.8, 0.88, 'Director'],
    ['Upload and submit (48 hours early)', 0.88, 0.92, 'Bid Manager'],
  ];
  return steps.map(([name, a, b, owner]) => ({ id: rid(), name, owner, start: at(a), end: at(b), done: false }));
}
