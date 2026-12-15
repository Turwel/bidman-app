'use client';
import { ReportView, reportText, toReport } from '../ReportView';
import { downloadFile, slug } from '@/lib/utils';
import { useTender } from './useTender';
import { ClientRequests } from './ClientRequests';

export function ReportTab({ id }: { id: string }) {
  const { t, ws } = useTender(id);
  if (!t) return null;
  const r = toReport(t);
  const client = ws.clientName(t.client_id);

  async function copy() {
    try { await navigator.clipboard.writeText(reportText(r)); ws.toast('Copied'); }
    catch { ws.toast('Copy blocked: select the text and copy manually'); }
  }

  function download() {
    const inner = document.getElementById('rep')?.innerHTML || '';
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${t!.title} status</title><style>body{font:15px/1.55 Arial,sans-serif;color:#1B2433;max-width:820px;margin:40px auto;padding:0 20px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:8px;border-bottom:1px solid #ddd}th{color:#5E6675;font-size:12px}.note{color:#5E6675;font-size:13px}h1{margin:6px 0}</style></head><body>${inner}</body></html>`;
    downloadFile(slug(t!.title) + '_status_report.html', html, 'text/html');
  }

  return (
    <>
      <ClientRequests id={id} />
      <div className="row mb">
        <p className="note" style={{ margin: 0, flex: 1 }}>
          This is what {client || 'your client'} sees in their portal. You can also send it as text or a file.
        </p>
        <button className="btn g" onClick={copy}>Copy as text</button>
        <button className="btn" onClick={download}>Download report</button>
      </div>
      <ReportView r={r} />
    </>
  );
}
