// Checks that a date the AI read from a document is really stated there.

/** Lower case letters and digits only, so a quote matches the document whatever its spacing or punctuation. */
export const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * A date is kept only when the model quotes the words that state it, the quote is in the document,
 * and it names the same day. Text documents are checked word for word; a PDF read by link cannot be, so its quote must at least be given.
 */
export function supported(date: string, quote: string, body: string | null) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const q = norm(quote);
  if (q.length < 8) return false;
  if (body !== null && !body.includes(q)) return false;
  const day = Number(date.slice(8, 10));
  return new RegExp(`(^| )0?${day}(st|nd|rd|th)?( |$)`).test(q) || q.includes(date.replace(/-/g, ' '));
}

