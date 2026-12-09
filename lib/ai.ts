import Anthropic from '@anthropic-ai/sdk';
import { CRITERIA } from './constants';
import { bidScore } from './metrics';
import type { LibraryItem, Question, Tender } from './types';
import { stripMarkers, words } from './utils';

export const MODEL_DRAFT = process.env.ANTHROPIC_MODEL_DRAFT || 'claude-sonnet-5-5';
export const MODEL_FAST = process.env.ANTHROPIC_MODEL_FAST || 'claude-haiku-4-5-20251001';

let _client: Anthropic | null = null;
export function anthropic() {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');
  if (!_client) _client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  return _client;
}

/** Documents sent before the prompt (PDF by link, or plain text). The model reads them directly, tables included. */
export type Docs = Anthropic.Messages.DocumentBlockParam[];

export async function complete(prompt: string, model = MODEL_FAST, maxTokens = 2000, docs: Docs = []): Promise<string> {
  const res = await anthropic().messages.create({
    model,
    max_tokens: maxTokens,
    messages: [{
      role: 'user',
      content: docs.length ? [...docs, { type: 'text', text: prompt }] : prompt,
    }],
  });
  return res.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim();
}

/** Asks for JSON and parses the first JSON object in the reply. */
export async function completeJSON<T>(prompt: string, model = MODEL_FAST, maxTokens = 4000, docs: Docs = []): Promise<T> {
  const text = await complete(prompt + '\n\nReply with the JSON object only, no other text.', model, maxTokens, docs);
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('The AI reply did not contain JSON');
  return JSON.parse(text.slice(start, end + 1)) as T;
}

const STYLE = 'Write in British English. Do not use em dashes.';

export const tenderContext = (t: Tender, clientName = '') =>
  `Tender: ${t.title}
Buyer: ${t.buyer}
Bidding company (our client): ${clientName || 'not stated'}
Value: ${t.value || 'n/a'}
Quality/price: ${t.weighting || 'n/a'}
Contract length: ${t.contract_length || 'n/a'}
Notes: ${String(t.notes || '').slice(0, 3000)}`;

export const prompts = {
  advice: (t: Tender, clientName: string) => {
    const sc = CRITERIA.map(([k, n]) => `${n}: ${(t.score || {})[k] || 'not scored'}/5`).join('\n');
    const flagged = (t.compliance || []).filter((x) => x.status === 'flag').map((x) => x.req).join('; ') || 'none';
    return `You are a senior UK public sector bid manager. Give a short bid/no-bid view for this opportunity. ${STYLE}
Use 4 to 6 short bullet points covering: overall recommendation, main risks, what would raise the win probability, and any pass/fail compliance concern. Be honest and do not invent facts.

${tenderContext(t, clientName)}

Scorecard:
${sc}
Total: ${bidScore(t)}/30
Decision note: ${t.decision_note || 'none'}
Compliance flagged items: ${flagged}`;
  },

  extractCompliance: (text: string) =>
    `Read this UK tender text and list every requirement a bidder must meet or provide: pass/fail items, mandatory certificates and accreditations, insurance levels, declarations, forms, registrations, formatting rules and word limits.
Return JSON: {"items":[{"requirement":"short clear requirement with any figures","section":"section or question number if given","type":"Pass/fail|Scored|Declaration|Information","evidence":"what evidence is needed"}]}
Do not invent anything that is not in the text.

TENDER TEXT:
${text.slice(0, 60000)}`,

  extractDetails: (text: string) =>
    `Read this UK tender document and pull out the key tender details. Use only what the document says.
Return JSON: {"title":"tender or contract title","buyer":"contracting authority","value":estimated total contract value in pounds as a number,"deadline":"tender submission deadline as YYYY-MM-DD","deadline_time":"submission time as HH:MM, 24 hour","portal":"e-tendering portal name or link","procedure":"procurement procedure, such as Open, Competitive Flexible or Restricted","weighting":"quality/price split such as 60/40, add social value if separate","contract_length":"initial term and any extension options","facts":["short line for each other key fact a bidder must know: clarification deadline, site visits, lots, TUPE, mobilisation date, insurance levels, framework or call-off rules, minimum turnover"]}
Use null for any detail the document does not give. Never guess dates, values or splits. ${STYLE}

${text.slice(0, 60000)}`,

  splitLibrary: (text: string, existing: string[]) =>
    `You are building a UK bid consultant's evidence library from a company document (such as a company profile, policy, past bid, CV, certificate or case study).
Split the document into separate reusable library items, one per distinct topic a tender question might ask about: for example company overview, quality management, health and safety, environmental management, social value, each case study or contract example, each CV, each certificate or accreditation, insurance cover, key statistics.
For each item:
- "title": short and specific, such as "ISO 9001 certificate" or "Case study: Leeds parks contract 2023"
- "type": one of "answer" (a reusable narrative answer), "case study" (one named contract or project), "policy", "CV" (one person), "stat" (figures such as turnover, staff numbers, KPIs), "certificate" (accreditation, insurance or registration with any number, issuer and expiry date)
- "tags": 3 to 6 comma separated topic words a bid writer would search for
- "body": the document's own content for that topic, kept faithful. Tidy formatting and remove repetition, but keep every fact, figure, name and date exactly as written. Never add, guess or improve facts. Under 600 words.
Skip contents pages, cover pages, headers, footers and anything with no reusable content. At most 30 items.
${existing.length ? `The library already has items with these titles. Skip content that only repeats them:\n${existing.slice(0, 150).join('\n')}\n` : ''}${STYLE}
Return JSON: {"items":[{"title":"","type":"","tags":"","body":""}]}

${text.slice(0, 60000)}`,

  extractQuestions: (text: string) =>
    `Extract the quality questions from this UK tender text.
Return JSON: {"questions":[{"title":"question number and short title","weight":number or null,"limit":word limit number or null,"criteria":"what the evaluator looks for, from the text"}]}
Do not invent weights or limits that are not in the text.

${text.slice(0, 60000)}`,

  draft: (t: Tender, clientName: string, q: Question, evidence: LibraryItem[]) => {
    const ev = evidence.map((x, i) => `[E${i + 1}] (${x.type}) ${x.title}: ${String(x.body).slice(0, 2500)}`).join('\n\n');
    const lim = Number(q.limit) || 0;
    return `You are an expert UK bid writer. Write the answer to this tender quality question for the bidding company. ${STYLE}
Rules: answer exactly what is asked and follow the scoring criteria point by point; use clear headings or short paragraphs as fits a tender portal; be specific and evidence-led; weave in the win themes naturally; use only the facts and evidence given; where a specific fact is needed but not given, write a short placeholder in square brackets such as [number of operatives]; never invent statistics, clients, accreditations or quotes; after any sentence that relies on an evidence item, add that item's marker exactly as given, such as [E1], so the writer can check the source (markers do not count towards the word limit, and placeholders must never look like markers); ${lim ? `stay under ${Math.round(lim * 0.95)} words` : 'keep it concise'}. Output only the answer text.

${tenderContext(t, clientName)}

QUESTION: ${q.title}
SCORING CRITERIA: ${q.criteria || 'not given'}
WIN THEMES: ${q.themes || 'none given'}
FACTS AND NOTES: ${q.facts || 'none'}

EVIDENCE FROM LIBRARY:
${ev || 'none selected'}`;
  },

  matchLibrary: (q: Question, items: LibraryItem[]) =>
    `You help a UK bid writer pick evidence. Rank the library items by how useful each would be as evidence for answering this tender question. Only include items that genuinely help; it is fine to return none.
Return JSON: {"matches":[{"n":item number,"score":0 to 100,"reason":"under 15 words, British English, no em dashes"}]} with at most 5 matches, best first.

QUESTION: ${q.title}
SCORING CRITERIA: ${q.criteria || 'not given'}
WIN THEMES: ${q.themes || 'none given'}

LIBRARY ITEMS:
${items.map((x, i) => `${i + 1}. [${x.type}] ${x.title}${x.tags ? ' (tags: ' + x.tags + ')' : ''}: ${String(x.body).replace(/\s+/g, ' ').slice(0, 500)}`).join('\n')}`,

  review: (q: Question) =>
    `Act as a strict UK public sector tender evaluator. Score this answer 0 to 10 against the question and criteria, where 10 is excellent with full evidence, 7 good, 5 adequate, 3 weak. ${STYLE}
Return JSON: {"score":number,"strengths":["max 3 short points"],"gaps":["max 3 short, specific fixes"]}

QUESTION: ${q.title}
CRITERIA: ${q.criteria || 'not given'}
WORD LIMIT: ${q.limit || 'none'} (answer has ${words(stripMarkers(q.answer))} words)

ANSWER:
${stripMarkers(q.answer).slice(0, 20000)}`,
};
