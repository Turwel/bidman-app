'use client';
import { BIDDER } from './bidder';
import { STAGE_NAME } from './constants';
import { DEPARTMENTS } from './departments';
import { deadlineRows, timeLeft, urgency } from './deadlines';
import { download } from './download';
import type { Tender } from './types';
import { fmtDate, money } from './utils';

const COLOUR = { ok: '2E7D5B', warn: 'B7791F', risk: 'B4473A', over: 'B4473A' };
const GREY = '5E6675';

/** Answers written and checked, in counts: a percentage of checked answers alone would hide drafted work. */
const answersLine = (t: Tender) => {
  const q = t.questions || [];
  if (!q.length) return 'No questions yet';
  const written = q.filter((x) => x.answer?.trim()).length;
  const ready = q.filter((x) => x.status === 'review' || x.status === 'final').length;
  return `${written} of ${q.length} written, ${ready} ready`;
};
const tasksLine = (t: Tender) => {
  const k = t.tasks || [];
  return k.length ? `${k.filter((x) => x.done).length} of ${k.length} tasks done` : 'No tasks listed yet';
};

/** One landscape Word page or more for the company's directors: every chosen tender, its deadline and progress. */
export async function exportDeadlinesDocx(tenders: Tender[]) {
  const { AlignmentType, BorderStyle, Document, Footer, Header, HeadingLevel, ImageRun, Packer, PageNumber, PageOrientation, Paragraph, ShadingType, Table, TableCell, TableLayoutType, TableRow, TextRun, VerticalAlign } = await import('docx');
  const res = await fetch(BIDDER.logo);
  if (!res.ok) throw new Error('the company logo could not be loaded');
  const logo = await res.arrayBuffer();

  const rows = deadlineRows(tenders);
  const undated = tenders.filter((t) => !t.deadline);
  const soon = rows.filter((r) => r.d >= 0 && r.d <= 14).length;
  const priced = tenders.filter((t) => Number(t.value) > 0);
  const total = priced.reduce((s, t) => s + Number(t.value), 0);

  const text = (s: string, o: { bold?: boolean; color?: string; size?: number } = {}) => new TextRun({ text: s, size: 19, ...o });
  const para = (...children: InstanceType<typeof TextRun>[]) => new Paragraph({ spacing: { after: 30 }, children });
  const none = { style: BorderStyle.NONE, size: 0, color: 'auto' };
  const line = { style: BorderStyle.SINGLE, size: 4, color: 'D5DAE1' };
  const noBorders = { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none };

  // Column widths in twentieths of a point; they add up to the text width of a landscape A4 page.
  const W = [3900, 2050, 2150, 2600, 2600, 1298];
  const FULL = W.reduce((a, b) => a + b, 0);
  const BAR = W[3] - 240;
  const cell = (i: number, children: (InstanceType<typeof Paragraph> | InstanceType<typeof Table>)[], fill?: string) =>
    new TableCell({
      width: { size: W[i], type: 'dxa' },
      verticalAlign: VerticalAlign.CENTER,
      margins: { top: 90, bottom: 90, left: 120, right: 120 },
      borders: { top: line, bottom: line, left: none, right: none },
      shading: fill ? { type: ShadingType.CLEAR, color: 'auto', fill } : undefined,
      children,
    });
  const bar = (used: number, fill: string) => {
    const on = Math.round((BAR * Math.max(1, Math.min(99, used))) / 100);
    const part = (w: number, colour: string) =>
      new TableCell({
        width: { size: w, type: 'dxa' },
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
        borders: { top: none, bottom: none, left: none, right: none },
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: colour },
        children: [new Paragraph({ children: [new TextRun({ text: '', size: 8 })] })],
      });
    return new Table({
      layout: TableLayoutType.FIXED, width: { size: BAR, type: 'dxa' }, columnWidths: [on, BAR - on], borders: noBorders,
      rows: [new TableRow({ height: { value: 150, rule: 'exact' }, children: [part(on, fill), part(BAR - on, 'E4E8ED')] })],
    });
  };

  /** The head's name first, so each of them finds their own tenders at a glance. */
  const departments = (t: Tender) => {
    const own = DEPARTMENTS.filter((x) => t.departments?.includes(x.id));
    return own.length
      ? own.flatMap((x) => [para(text(x.lead, { bold: true })), para(text(x.name, { color: GREY, size: 17 }))])
      : [para(text('Not set', { color: GREY, size: 18 }))];
  };

  const head = new TableRow({
    tableHeader: true,
    children: ['Tender', 'Department', 'Deadline', 'Time used', 'Answers and tasks', 'Value'].map((h, i) => cell(i, [para(text(h, { bold: true, color: 'FFFFFF' }))], '1B2A41')),
  });
  const body = rows.map(({ t, d, used, start }) => {
    const u = urgency(d);
    return new TableRow({
      cantSplit: true,
      children: [
        cell(0, [para(text(t.title, { bold: true })), para(text([t.buyer || 'Buyer not set', STAGE_NAME[t.stage]].filter(Boolean).join(' · '), { color: GREY, size: 17 }))]),
        cell(1, departments(t)),
        cell(2, [para(text(fmtDate(t.deadline) + (t.deadline_time ? ', ' + t.deadline_time : ''), { bold: true })), para(text(timeLeft(d), { bold: true, color: COLOUR[u] }))]),
        cell(3, [bar(used, COLOUR[u]), new Paragraph({ spacing: { before: 50 }, children: [text(`${Math.round(used)}% used since ${fmtDate(new Date(start))}`, { color: GREY, size: 16 })] })]),
        cell(4, [para(text(answersLine(t), { size: 18 })), para(text(tasksLine(t), { size: 18 }))]),
        cell(5, [para(text(Number(t.value) > 0 ? money(Number(t.value)) : 'Not stated', { size: 18 }))]),
      ],
    });
  });

  const n = tenders.length;
  const summary = [
    `${n} live ${n === 1 ? 'tender' : 'tenders'}`,
    `${soon} due in the next 14 days`,
    priced.length ? `${money(total)} total value${priced.length < n ? ` (stated for ${priced.length} of ${n})` : ''}` : '',
  ].filter(Boolean).join(' · ');

  const doc = new Document({
    creator: BIDDER.name,
    title: 'Tender deadline report',
    styles: { default: { document: { run: { font: 'Arial', size: 20 } } } },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838, orientation: PageOrientation.LANDSCAPE }, margin: { top: 1000, bottom: 800, left: 1120, right: 1120 } } },
      headers: {
        default: new Header({
          children: [new Paragraph({
            spacing: { after: 160 },
            children: [new ImageRun({
              type: 'jpg', data: logo,
              transformation: { width: 150, height: Math.round((150 * BIDDER.logoHeight) / BIDDER.logoWidth) },
              altText: { name: 'Logo', title: BIDDER.name, description: BIDDER.name + ' logo' },
            })],
          })],
        }),
      },
      footers: {
        default: new Footer({
          children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ size: 16, color: GREY, children: ['Page ', PageNumber.CURRENT, ' of ', PageNumber.TOTAL_PAGES] })] })],
        }),
      },
      children: [
        new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: 'Tender deadline report', size: 40, bold: true })] }),
        new Paragraph({ children: [text(`${BIDDER.name} · ${fmtDate(new Date())}`, { color: GREY })] }),
        new Paragraph({ spacing: { before: 120, after: 200 }, children: [text(summary, { bold: true, size: 22 })] }),
        ...(rows.length ? [new Table({ layout: TableLayoutType.FIXED, width: { size: FULL, type: 'dxa' }, columnWidths: W, borders: noBorders, rows: [head, ...body] })] : []),
        ...(undated.length ? [new Paragraph({ spacing: { before: 200 }, children: [text('No deadline recorded yet: ', { bold: true }), text(undated.map((t) => t.title).join('; '))] })] : []),
      ],
    }],
  });
  const now = new Date();
  const stamp = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((x) => String(x).padStart(2, '0')).join('-');
  download(await Packer.toBlob(doc), `Tender_deadlines_${stamp}.docx`);
}
