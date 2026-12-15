'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useWorkspace } from './Workspace';
import { NewTenderDialog } from './NewTenderDialog';
import { fmtDate } from '@/lib/utils';

/** Notice text sometimes carries escaped line breaks such as a literal \\r: turn them into real ones. */
const tidy = (s: string) => s.replace(/\\r/g, '').replace(/\\n/g, '\n').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();

export interface Incoming {
  title: string;
  buyer: string;
  value: number;
  deadline: string;
  deadline_time: string;
  url: string;
  source: string;
  ref: string;
  place: string;
  desc: string;
  /** Client to bid for, when the notice came from that client's matches. */
  client?: string;
}

/** Shows a notice sent from Groundlark in the New tender form, or the tender it already became. */
export function ImportNotice({ n }: { n: Incoming }) {
  const { tenders, loaded } = useWorkspace();
  const router = useRouter();
  const close = () => router.push('/dashboard');

  if (!loaded) return <div className="empty">Loading your workspace…</div>;
  if (!n.title) {
    return (
      <div className="card empty mt">
        <h2>Nothing to import</h2>
        <p>This link did not carry a notice. Open a tender in Groundlark and press Send to BIDMAN.</p>
        <Link className="btn" href="/dashboard">Back to the pipeline</Link>
      </div>
    );
  }

  const same = Object.values(tenders).find(
    (t) => (n.url && t.portal === n.url) || (n.ref && (t.notes || '').includes(n.ref)),
  );
  if (same) {
    return (
      <div className="card empty mt">
        <h2>Already in your pipeline</h2>
        <p>{same.title}, added {fmtDate(same.created_at)}.</p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <Link className="btn" href={`/tenders/${same.id}`}>Open the tender</Link>
          <Link className="btn g" href="/dashboard">Back to the pipeline</Link>
        </div>
      </div>
    );
  }

  const notes = [
    `Imported from Groundlark${n.source ? ' (' + n.source + ')' : ''}.`,
    n.ref && `Notice reference: ${n.ref}`,
    n.place && `Location: ${n.place}`,
    n.desc && `\n${tidy(n.desc)}`,
  ].filter(Boolean).join('\n');

  return (
    <NewTenderDialog
      onClose={close}
      heading="Add tender from Groundlark"
      intro={<p className="note">Check the details{n.client ? '' : ' and choose the client you are bidding for'}. Nothing is saved until you press Create tender.{n.deadline && !n.deadline_time ? ' The notice gives no deadline time: add it from the tender documents.' : ''}</p>}
      initial={{
        title: n.title,
        buyer: n.buyer,
        value: n.value,
        deadline: n.deadline || null,
        deadline_time: n.deadline_time,
        client_id: n.client || null,
        portal: n.url,
        notes,
      }}
    />
  );
}
