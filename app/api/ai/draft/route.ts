import { adminRoute, fail, loadLessons, loadTender } from '@/lib/api';
import { lessonLines } from '@/lib/lessons';
import { anthropic, MODEL_DRAFT, prompts } from '@/lib/ai';
import { supabaseServer } from '@/lib/supabase/server';
import type { LibraryItem, Question } from '@/lib/types';
import { statusOf } from '@/lib/upkeep';

export const runtime = 'nodejs';
export const maxDuration = 300;

/** Streams the drafted answer back as plain text. The page saves it when the stream ends. */
export const POST = adminRoute(async (req) => {
  const { tenderId, question } = (await req.json()) as { tenderId: string; question: Question };
  if (!tenderId || !question) return fail('tenderId and question are required');
  const { tender, clientName } = await loadTender(tenderId);

  let evidence: LibraryItem[] = [];
  if (question.evidence?.length) {
    const { data } = await supabaseServer().from('library_items').select('*').in('id', question.evidence);
    const byId = new Map(((data as LibraryItem[]) || []).map((x) => [x.id, x]));
    // Keep the order the writer chose, so [E1], [E2] match the list on the page.
    evidence = question.evidence.map((id) => byId.get(id)).filter((x): x is LibraryItem => !!x && statusOf(x) !== 'archived');
  }

  const lessons = lessonLines(await loadLessons(tender, `${question.title} ${question.criteria}`, 8).catch(() => []));

  const stream = await anthropic().messages.create({
    model: MODEL_DRAFT,
    // Room for the model's thinking as well as the answer, so long answers are not cut off.
    max_tokens: 16000,
    stream: true,
    messages: [{ role: 'user', content: prompts.draft(tender, clientName, question, evidence, lessons) }],
    // output_config is newer than this SDK's types; the API reads it from the body.
    ...({ output_config: { effort: 'high' } } as object),
  });

  const encoder = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      try {
        for await (const ev of stream) {
          if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
            controller.enqueue(encoder.encode(ev.delta.text));
          }
          if (ev.type === 'message_delta' && ev.delta.stop_reason === 'max_tokens') {
            controller.enqueue(encoder.encode('\n\n[Drafting stopped: the answer reached its length limit]'));
          }
        }
      } catch (e) {
        controller.enqueue(encoder.encode('\n\n[Drafting stopped: ' + (e instanceof Error ? e.message : 'error') + ']'));
      }
      controller.close();
    },
  });
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
});
