import { adminRoute, fail, json, loadTender } from '@/lib/api';
import { complete, MODEL_FAST, prompts } from '@/lib/ai';
import { supabaseServer } from '@/lib/supabase/server';

export const POST = adminRoute(async (req) => {
  const { tenderId } = await req.json();
  if (!tenderId) return fail('tenderId is required');
  const { tender, clientName } = await loadTender(tenderId);
  const text = await complete(prompts.advice(tender, clientName), MODEL_FAST, 1200);
  await supabaseServer().from('tenders').update({ ai_advice: text }).eq('id', tenderId);
  return json({ text });
});
