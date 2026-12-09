'use client';
import { supabaseBrowser } from './supabase/client';
import type { Question } from './types';

export type AnswerVersion = { id: string; answer: string; status: string; reason: string; created_at: string };

const MISSING = 'Version history needs the 0002_answer_versions migration. Run it in the Supabase SQL Editor.';
const friendly = (msg: string) => (/answer_versions|does not exist|schema cache/i.test(msg) ? MISSING : msg);

/** Stores a snapshot of a question's answer. Skips empty answers and exact repeats of the latest version. */
export async function saveVersion(tenderId: string, q: Question, reason: string): Promise<void> {
  const answer = String(q.answer || '');
  if (!answer.trim()) return;
  const sb = supabaseBrowser();
  const { data: last } = await sb
    .from('answer_versions').select('answer').eq('tender_id', tenderId).eq('question_id', q.id)
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (last && (last as { answer: string }).answer === answer) return;
  const { error } = await sb.from('answer_versions').insert({ tender_id: tenderId, question_id: q.id, answer, status: q.status, reason });
  if (error) throw new Error(friendly(error.message));
}

export async function listVersions(tenderId: string, questionId: string): Promise<AnswerVersion[]> {
  const { data, error } = await supabaseBrowser()
    .from('answer_versions').select('id, answer, status, reason, created_at')
    .eq('tender_id', tenderId).eq('question_id', questionId)
    .order('created_at', { ascending: false }).limit(50);
  if (error) throw new Error(friendly(error.message));
  return (data as AnswerVersion[]) || [];
}
