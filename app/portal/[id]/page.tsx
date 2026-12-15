import Link from 'next/link';
import { notFound } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';
import { ReportView } from '@/components/ReportView';
import type { ClientReport } from '@/lib/types';
import { PortalRequests } from '@/components/PortalRequests';
import type { ClientRequest } from '@/lib/requests';

export const dynamic = 'force-dynamic';

export default async function PortalTender({ params }: { params: { id: string } }) {
  const sb = supabaseServer();
  const { data } = await sb.rpc('client_tender_reports');
  const r = ((data as ClientReport[]) || []).find((x) => x.id === params.id);
  if (!r) notFound();
  // Row level security limits this to the client's own tenders. Missing table (before 0009) shows nothing.
  const { data: reqs } = await sb.from('client_requests').select('*').eq('tender_id', r.id).order('created_at', { ascending: false });
  return (
    <>
      <div className="row mb"><Link href="/portal" style={{ fontWeight: 600, fontSize: 14 }}>← All your tenders</Link></div>
      <PortalRequests items={(reqs as ClientRequest[]) || []} />
      <ReportView r={r} />
    </>
  );
}
