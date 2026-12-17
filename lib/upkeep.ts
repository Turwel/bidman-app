import type { LibraryItem, LibraryStatus } from './types';

/** The item's status; rows from before the status column count as approved. */
export const statusOf = (x: LibraryItem): LibraryStatus => x.status || 'approved';
/** Only approved items are offered as evidence and given to the AI. */
export const isApproved = (x: LibraryItem) => statusOf(x) === 'approved';
import { daysTo } from './utils';

/** Items older than this since their last check are flagged for review. */
export const REVIEW_MONTHS = 12;
/** Certificates and insurance expiring within this many days are flagged. */
export const EXPIRY_WARN_DAYS = 60;

export type Upkeep = { level: 'x' | 'w' | ''; label: string };

/** Whether a library item has expired, expires soon, or has not been checked for a year. */
export function upkeep(x: LibraryItem): Upkeep {
  const d = daysTo(x.expires_on);
  if (d != null && d < 0) return { level: 'x', label: 'Expired ' + Math.abs(d) + (Math.abs(d) === 1 ? ' day' : ' days') + ' ago' };
  if (d != null && d <= EXPIRY_WARN_DAYS) return { level: 'w', label: d === 0 ? 'Expires today' : 'Expires in ' + d + (d === 1 ? ' day' : ' days') };
  const checked = x.reviewed_at || x.updated_at;
  if (checked) {
    const age = (Date.now() - new Date(checked).getTime()) / 864e5;
    if (age > REVIEW_MONTHS * 30.4) return { level: 'w', label: 'Review due' };
  }
  return { level: '', label: '' };
}

/** Archived items are left alone: they are not reused, so they need no upkeep. */
export const needsAttention = (items: LibraryItem[]) => items.filter((x) => statusOf(x) !== 'archived' && upkeep(x).level);

/** Review note for an answer saved from a tender: written for one buyer, so it needs generalising before reuse. */
export const fromTender = (buyer?: string) =>
  `Written for ${buyer || 'one tender'}. Remove buyer and contract specific detail and check every claim is still true before approving.`;
