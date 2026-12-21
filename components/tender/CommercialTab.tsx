'use client';
import { useEffect, useRef, useState } from 'react';
import { postJSON } from '@/lib/aiClient';
import { dedupeSimilar, isImage, listFiles, type TenderFile } from '@/lib/tenderFiles';
import type { Provision, Risk, Tender } from '@/lib/types';
import { fmtDate, rid } from '@/lib/utils';
import { Icon } from '../Icon';
import { useTender } from './useTender';

type ReadRisk = Omit<Risk, 'id'>;
type ReadSplit = Omit<Provision, 'id'>;

/** The documents worth reading for commercial terms: the contractor's preambles first, then contract terms, then pricing notes. */
const rank = (f: TenderFile) =>
  /read first|preamble|enquiry|subcontract|sub-contract|instructions/i.test(f.name) ? 0
    : /contract data|conditions|terms|order|insurance/i.test(f.name) ? 1
      : /pricing info|pricing note|price/i.test(f.name) && !/\.xlsx$/i.test(f.name) ? 2 : 9;
const LEVEL: Record<Risk['level'], [string, string]> = { high: ['High', 'x'], medium: ['Medium', 'w'], low: ['Low', ''] };
const HAND = 'Added by hand';
const ORDER = { high: 0, medium: 1, low: 2 } as const;
type MergeReply = { risks: { members: number[]; topic: string; detail: string; action: string }[]; split: { members: number[]; item: string }[] };

/**
 * Joins risks and lines that say the same thing, as read from several documents. The wording of a group comes from AI;
 * its level is the highest of its members, and its quote is one a member gave (a checked one first).
 */
async function mergeSimilar(risks: ReadRisk[], split: ReadSplit[]): Promise<{ risks: ReadRisk[]; split: ReadSplit[] }> {
  if (risks.length + split.length < 2) return { risks, split };
  const r = await postJSON<MergeReply>('/api/ai/commercial-merge', { risks, split });
  const sources = (xs: { source: string }[]) => [...new Set(xs.flatMap((x) => x.source.split(', ')))].join(', ');
  const mergedRisks = r.risks.map(({ members, topic, detail, action }) => {
    const ms = members.map((n) => risks[n]);
    if (ms.length === 1) return ms[0];
    const best = ms.find((x) => x.checked && x.quote) || ms.find((x) => x.quote) || ms[0];
    const level = ms.reduce((a, x) => (ORDER[x.level] < ORDER[a] ? x.level : a), ms[0].level);
    return { level, topic: topic || best.topic, detail: detail || best.detail, action: action || best.action, quote: best.quote, checked: best.checked, source: sources(ms) };
  });
  const mergedSplit = r.split.map(({ members, item }) => {
    const ms = members.map((n) => split[n]);
    return ms.length === 1 ? ms[0] : { item: item || ms[0].item, by: ms[0].by, source: sources(ms) };
  });
  return { risks: mergedRisks.sort((a, b) => ORDER[a.level] - ORDER[b.level]), split: mergedSplit };
}

/** Risks in the contractor's terms and who provides what, read from the package documents. */
export function CommercialTab({ id }: { id: string }) {
  const { t, save, ws } = useTender(id);
  const latest = useRef<Tender | undefined>(t);
  latest.current = t;
  const [files, setFiles] = useState<TenderFile[] | null>(null);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState('');
  const [add, setAdd] = useState<{ us: string; contractor: string }>({ us: '', contractor: '' });

  useEffect(() => {
    listFiles(id).then((f) => {
      const docs = f.filter((x) => !/\.xlsx$/i.test(x.name) && !isImage(x.name)).sort((a, b) => rank(a) - rank(b));
      setFiles(docs);
      setPicked(Object.fromEntries(docs.map((x, i) => [x.id, rank(x) < 9 && i < 4])));
    }).catch(() => setFiles([]));
  }, [id]);

  if (!t) return null;
  const c = t.commercial || {};
  const risks = c.risks || [];
  const split = c.split || [];
  const chosen = (files || []).filter((f) => picked[f.id]);

  async function read() {
    if (!chosen.length) return ws.toast('Tick at least one document');
    const found: ReadRisk[] = [];
    const lines: ReadSplit[] = [];
    const skipped: string[] = [];
    for (const [i, f] of chosen.entries()) {
      setBusy(`Reading ${i + 1} of ${chosen.length}: ${f.name}`);
      try {
        const r = await postJSON<{ risks: ReadRisk[]; split: ReadSplit[] }>('/api/ai/commercial', { tenderId: id, fileId: f.id });
        found.push(...r.risks);
        lines.push(...r.split);
      } catch (e) {
        skipped.push(`${f.name}: ${(e as Error).message}`);
      }
    }
    // Lines added by hand stay; the read ones are replaced by this reading.
    const now = latest.current?.commercial || {};
    const keepRisks = (now.risks || []).filter((x) => x.source === HAND);
    const keepSplit = (now.split || []).filter((x) => x.source === HAND);
    let readRisks = dedupeSimilar(found, (x) => `${x.topic} ${x.detail}`, keepRisks.map((x) => `${x.topic} ${x.detail}`)).fresh;
    let readSplit = dedupeSimilar(lines, (x) => x.item, keepSplit.map((x) => x.item)).fresh;
    if (chosen.length > 1) {
      setBusy('Joining what the documents repeat…');
      try {
        ({ risks: readRisks, split: readSplit } = await mergeSimilar(readRisks, readSplit));
      } catch (e) {
        skipped.push('Could not join repeated lines: ' + (e as Error).message);
      }
    }
    const newRisks = readRisks.sort((a, b) => ORDER[a.level] - ORDER[b.level]).map((x) => ({ ...x, id: rid() }));
    const newSplit = readSplit.map((x) => ({ ...x, id: rid() }));
    save({ commercial: { risks: [...keepRisks, ...newRisks], split: [...keepSplit, ...newSplit], read_at: new Date().toISOString() } }, 50);
    ws.toast(skipped.length ? 'Not read: ' + skipped.join('; ') : `${newRisks.length} risks and ${newSplit.length} lines found`);
    setBusy('');
  }

  async function joinNow() {
    setBusy('Joining what the documents repeat…');
    try {
      const now = latest.current?.commercial || {};
      const read = (now.risks || []).filter((x) => x.source !== HAND);
      const lines = (now.split || []).filter((x) => x.source !== HAND);
      const m = await mergeSimilar(read.map(({ id: _id, ...x }) => x), lines.map(({ id: _id, ...x }) => x));
      put({
        risks: [...(now.risks || []).filter((x) => x.source === HAND), ...m.risks.map((x) => ({ ...x, id: rid() }))],
        split: [...(now.split || []).filter((x) => x.source === HAND), ...m.split.map((x) => ({ ...x, id: rid() }))],
      });
      ws.toast(`Joined into ${m.risks.length} risks and ${m.split.length} lines`);
    } catch (e) {
      ws.toast('Could not join: ' + (e as Error).message);
    }
    setBusy('');
  }

  const put = (patch: Partial<NonNullable<Tender['commercial']>>) => save({ commercial: { ...(latest.current?.commercial || {}), ...patch } }, 200);
  const dropRisk = (rid_: string) => put({ risks: (latest.current?.commercial?.risks || []).filter((x) => x.id !== rid_) });
  const dropLine = (lid: string) => put({ split: (latest.current?.commercial?.split || []).filter((x) => x.id !== lid) });
  function addLine(by: 'us' | 'contractor') {
    const item = add[by].trim();
    if (!item) return;
    put({ split: [...(latest.current?.commercial?.split || []), { id: rid(), item, by, source: HAND }] });
    setAdd({ ...add, [by]: '' });
  }

  const column = (by: 'us' | 'contractor', title: string, hint: string) => (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>{title}</h3>
      <p className="note" style={{ marginTop: 0 }}>{hint}</p>
      <ul className="split">
        {split.filter((x) => x.by === by).map((x) => (
          <li key={x.id}>
            <span className="grow">{x.item}<span className="note"> · {x.source}</span></span>
            <button className="iconbtn" title="Move to the other list" aria-label={`Move ${x.item}`}
              onClick={() => put({ split: (latest.current?.commercial?.split || []).map((y) => (y.id === x.id ? { ...y, by: by === 'us' ? 'contractor' : 'us' } : y)) })}>
              <Icon name="back" size={14} />
            </button>
            <button className="x" aria-label={`Remove ${x.item}`} onClick={() => dropLine(x.id)}>×</button>
          </li>
        ))}
      </ul>
      <div className="row mt">
        <input value={add[by]} placeholder="Add a line" aria-label={`Add to ${title}`} onChange={(e) => setAdd({ ...add, [by]: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && addLine(by)} />
        <button className="btn g s" onClick={() => addLine(by)}>Add</button>
      </div>
    </div>
  );

  return (
    <>
      <div className="card mb">
        <div className="row">
          <h2 style={{ margin: 0 }} className="grow">Commercial terms</h2>
          {risks.length > 15 && <button className="btn g s" onClick={joinNow} disabled={!!busy} title="Join risks and lines that say the same thing">Join repeated lines</button>}
          <button className="btn s" onClick={read} disabled={!!busy || !chosen.length}><Icon name="spark" size={15} />{busy ? 'Reading…' : risks.length || split.length ? 'Read again' : 'Read the terms'}</button>
        </div>
        <p className="note" style={{ margin: '4px 0 0' }}>
          Reads the contractor&apos;s preambles and the contract terms for anything that affects your rates: fixed price periods, payment, retention, charges, insurances, indemnities and site rules. It also lists who provides what, for the inclusions and exclusions of your quote. Each risk quotes the document so you can check it.
        </p>
        {busy && <p className="note datenote">{busy}</p>}
        {files && files.length > 0 && (
          <details className="mt" open={!risks.length}>
            <summary>Documents to read ({chosen.length} ticked)</summary>
            <ul className="files">
              {files.map((f) => (
                <li key={f.id}>
                  <input type="checkbox" aria-label={`Read ${f.name}`} checked={!!picked[f.id]} onChange={(e) => setPicked({ ...picked, [f.id]: e.target.checked })} />
                  <Icon name="file" size={16} /><span className="fname">{f.name}</span>
                </li>
              ))}
            </ul>
            <p className="note">The contractor&apos;s own documents are ticked first. Large specifications take longer and rarely hold commercial terms.</p>
          </details>
        )}
        {files && !files.length && <p className="note">Upload the package documents on the Overview tab first.</p>}
        {c.read_at && <p className="note">Last read {fmtDate(c.read_at)}.</p>}
      </div>

      {risks.length > 0 && (
        <div className="card mb">
          <h2>Risks to price or qualify</h2>
          <ul className="risks">
            {risks.map((r) => (
              <li key={r.id}>
                <span className={`pill ${LEVEL[r.level][1]}`}>{LEVEL[r.level][0]}</span>
                <div className="grow">
                  <b>{r.topic}</b> {r.detail}
                  {r.action && <div className="risk-act">{r.action}</div>}
                  {r.quote && (
                    <div className="note risk-q">
                      “{r.quote}” · {r.source}
                      {r.source !== HAND && <span title={r.checked ? 'The quote was found word for word in the document' : 'Not found word for word: check it in the document'}> · {r.checked ? 'quote checked' : 'check the quote'}</span>}
                    </div>
                  )}
                </div>
                <button className="x" aria-label={`Remove ${r.topic}`} onClick={() => dropRisk(r.id)}>×</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(split.length > 0 || risks.length > 0) && (
        <div className="grid split-grid">
          {column('us', 'Included in our price', 'What the rates must allow for.')}
          {column('contractor', 'Provided by the contractor', 'Attendances to list as exclusions in the quote.')}
        </div>
      )}
    </>
  );
}
