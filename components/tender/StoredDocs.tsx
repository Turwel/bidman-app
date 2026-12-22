'use client';
import { useEffect, useState } from 'react';
import { docKey, isImage, listFiles, type TenderFile } from '@/lib/tenderFiles';
import { Icon } from '../Icon';
import { mainFiles } from './SetupTender';

/**
 * The tender documents already uploaded on the Overview tab, ticked for AI to read, so nothing is uploaded twice.
 * Main documents are ticked; blank templates, price sheets and pictures are not. Documents in `done` were read before
 * and are locked, so their items cannot be added twice.
 */
export function StoredDocs({ id, busy, label, done, onRead }: { id: string; busy: boolean; label: string; done: Set<string>; onRead: (files: TenderFile[]) => void }) {
  const [docs, setDocs] = useState<TenderFile[] | null>(null);
  const [picked, setPicked] = useState<Record<string, boolean>>({});

  useEffect(() => {
    listFiles(id).then((f) => {
      const list = f.filter((x) => !isImage(x.name));
      const main = new Set(mainFiles(list).map((x) => x.id));
      setDocs([...list].sort((a, b) => Number(main.has(b.id)) - Number(main.has(a.id))));
      setPicked(Object.fromEntries(list.map((x) => [x.id, main.has(x.id)])));
    }).catch(() => setDocs([]));
  }, [id, busy]);

  if (!docs || !docs.length) return null;
  const chosen = docs.filter((f) => picked[f.id] && !done.has(docKey(f)));
  return (
    <div className="stored-docs">
      <div className="row">
        <b className="grow">Tender documents already uploaded ({docs.length})</b>
        <button className="btn s" onClick={() => onRead(chosen)} disabled={busy || !chosen.length}>
          <Icon name="spark" size={15} />{busy ? `Reading ${chosen.length} document${chosen.length === 1 ? '' : 's'}…` : `${label} (${chosen.length})`}
        </button>
      </div>
      <ul className="files">
        {docs.map((f) => (
          <li key={f.id}>
            <input type="checkbox" aria-label={`Read ${f.name}`} checked={!!picked[f.id] && !done.has(docKey(f))} disabled={busy || done.has(docKey(f))} onChange={(e) => setPicked({ ...picked, [f.id]: e.target.checked })} />
            <Icon name="file" size={16} /><span className="fname">{f.name}</span>{done.has(docKey(f)) && <span className="pill ok" title="Its items are already listed here. Remove all of them to read it again.">Already read</span>}
          </li>
        ))}
      </ul>
      <p className="note">Blank templates and price sheets are left unticked. Large documents take about a minute each.</p>
    </div>
  );
}
