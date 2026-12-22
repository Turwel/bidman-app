export const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export const today = () => new Date(new Date().toDateString());

export const daysTo = (d?: string | null) =>
  d ? Math.round((new Date(d).getTime() - today().getTime()) / 864e5) : null;

export const fmtDate = (d?: string | Date | null) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

export const money = (v?: number | null) => (v ? '£' + Number(v).toLocaleString('en-GB') : '—');

/** Source markers such as [E1] that AI drafts add after sentences that use library evidence. */
export const MARKER = /\s?\[E(\d{1,2})\]/g;
/** A gap left for the writer, such as [number of operatives]. Test after stripMarkers. */
export const PLACEHOLDER = /\[[^\]\n]{1,400}\]/g;
export const stripMarkers = (s?: string | null) => String(s || '').replace(MARKER, '');

export const words = (s?: string | null) => (String(s || '').trim().match(/\S+/g) || []).length;

export const isLive = (stage: string) => ['new', 'qualify', 'bid'].includes(stage);

export const slug = (s: string) => (s || 'tender').replace(/[^\w]+/g, '_');

export function downloadFile(name: string, data: string, type: string) {
  const blob = new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
