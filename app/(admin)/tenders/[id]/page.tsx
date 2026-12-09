import { Suspense } from 'react';
import { TenderView } from '@/components/tender/TenderView';

export default function TenderPage({ params }: { params: { id: string } }) {
  return (
    <Suspense fallback={<div className="empty">Loading…</div>}>
      <TenderView id={params.id} />
    </Suspense>
  );
}
