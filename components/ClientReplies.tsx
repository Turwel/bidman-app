'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { STATUS_LABEL, unreviewedReplies, type ClientRequest } from '@/lib/requests';
import { useWorkspace } from './Workspace';

/** Dashboard card: client replies from the portal that the admin has not read yet. */
export function ClientReplies() {
  const { tenders, clientName } = useWorkspace();
  const [list, setList] = useState<ClientRequest[]>([]);
  useEffect(() => { unreviewedReplies().then(setList).catch(() => setList([])); }, []);
  if (!list.length) return null;
  return (
    <section className="card mt">
      <h2>Replies from clients</h2>
      <ul className="upkeep">
        {list.slice(0, 6).map((r) => {
          const t = tenders[r.tender_id];
          return (
            <li key={r.id}>
              <span className={`pill ${STATUS_LABEL[r.status][1]}`}>{STATUS_LABEL[r.status][0]}</span>
              <Link href={`/tenders/${r.tender_id}?tab=report`}>{t ? `${clientName(t.client_id) || t.title}: ` : ''}{r.title}</Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
