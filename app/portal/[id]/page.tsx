import Link from 'next/link';
import { notFound } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';
import { ReportView } from '@/components/ReportView';
import type { ClientReport } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function PortalTender({ params }: { params: { id: string } }) {
  const { data } = await supabaseServer().rpc('client_tender_reports');
  const r = ((data as ClientReport[]) || []).find((x) => x.id === params.id);
  if (!r) notFound();
  return (
    <>
      <div className="row mb"><Link href="/portal" style={{ fontWeight: 600, fontSize: 14 }}>← All your tenders</Link></div>
      <ReportView r={r} />
    </>
  );
}
