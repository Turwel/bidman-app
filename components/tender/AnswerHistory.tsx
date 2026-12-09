'use client';
import { useEffect, useState } from 'react';
import { listVersions, type AnswerVersion } from '@/lib/versions';
import { stripMarkers, words } from '@/lib/utils';
import { Icon } from '../Icon';

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Earlier versions of one answer, newest first, with a preview and a restore button. */
export function AnswerHistory({ tenderId, questionId, refresh, onRestore }: {
  tenderId: string; questionId: string; refresh: number; onRestore: (v: AnswerVersion) => void;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AnswerVersion[] | null>(null);
  const [error, setError] = useState('');
  const [view, setView] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setError('');
    listVersions(tenderId, questionId)
      .then((v) => live && setItems(v))
      .catch((e: Error) => live && setError(e.message));
    return () => { live = false; };
  }, [open, tenderId, questionId, refresh]);

  useEffect(() => { setView(null); setItems(null); }, [questionId]);

  return (
    <section className="card">
      <details open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
        <summary className="hist-sum"><Icon name="history" size={16} />Version history{items ? ` (${items.length})` : ''}</summary>
        {error && <p className="err" style={{ fontSize: 13 }}>{error}</p>}
        {!error && items && !items.length && <p className="note">No saved versions yet. A version is saved before each AI draft, when you mark an answer as in review or final, and when you press Save version.</p>}
        {!error && items && items.length > 0 && (
          <ol className="hist">
            {items.map((v) => (
              <li key={v.id}>
                <div className="row">
                  <b>{when(v.created_at)}</b>
                  <span className="note right">{words(stripMarkers(v.answer))} words</span>
                </div>
                <span className="note">{v.reason || 'Saved'}</span>
                <div className="row">
                  <button className="linkbtn" onClick={() => setView(view === v.id ? null : v.id)}>{view === v.id ? 'Hide' : 'Preview'}</button>
                  <button className="linkbtn" onClick={() => onRestore(v)}>Restore</button>
                </div>
                {view === v.id && <pre className="out">{v.answer}</pre>}
              </li>
            ))}
          </ol>
        )}
      </details>
    </section>
  );
}
