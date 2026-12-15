'use client';
import Link from 'next/link';
import { useMemo } from 'react';
import { allLessons, lessonsFor } from '@/lib/lessons';
import { useTender } from './useTender';

/** Past lessons that fit this tender, or one of its questions when `about` is given. */
export function LessonsCard({ id, about = '', max = 5, title = 'Lessons from past bids' }: { id: string; about?: string; max?: number; title?: string }) {
  const { t, ws } = useTender(id);
  const all = useMemo(() => allLessons(Object.values(ws.tenders)), [ws.tenders]);
  if (!t) return null;
  const list = lessonsFor(t, all, about, max);
  if (!list.length) return null;
  return (
    <section className="card mt">
      <h3 style={{ margin: 0 }}>{title}</h3>
      <ul className="pastl">
        {list.map((l) => (
          <li key={l.id}>
            <span className={`pill ${l.kind === 'weakness' ? 'w' : 'ok'}`}>{l.kind === 'weakness' ? 'Lost marks' : 'Scored well'}</span> {l.text}
            <div className="note">{l.topic} · <Link href={`/tenders/${l.tenderId}?tab=submit`}>{l.tenderTitle}</Link>{l.buyer && l.buyer.trim().toLowerCase() === String(t.buyer || '').trim().toLowerCase() ? ' · same buyer' : ''}</div>
          </li>
        ))}
      </ul>
      <p className="note" style={{ margin: '6px 0 0' }}>AI drafts and answer checks take these into account.</p>
    </section>
  );
}
