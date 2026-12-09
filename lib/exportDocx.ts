'use client';
import type { Tender } from './types';
import { fmtDate, slug, stripMarkers, words } from './utils';

/**
 * Builds a Word document with every quality answer of a tender.
 * Source markers are removed and [placeholders] are highlighted so none slip through.
 */
export async function exportAnswersDocx(t: Tender, clientName: string) {
  const { Document, Packer, Paragraph, TextRun, HeadingLevel } = await import('docx');

  const runs = (line: string) => {
    const out: InstanceType<typeof TextRun>[] = [];
    // Split on **bold** and [placeholder] spans, keep the rest as plain text.
    for (const part of line.split(/(\*\*[^*]+\*\*|\[[^\]\n]{1,60}\])/g)) {
      if (!part) continue;
      if (part.startsWith('**') && part.endsWith('**')) out.push(new TextRun({ text: part.slice(2, -2), bold: true }));
      else if (part.startsWith('[') && part.endsWith(']')) out.push(new TextRun({ text: part, highlight: 'yellow', bold: true }));
      else out.push(new TextRun(part));
    }
    return out;
  };

  const answerBlocks = (text: string) =>
    stripMarkers(text)
      .split(/\r?\n/)
      .map((l) => l.trimEnd())
      .filter((l, i, a) => l || (i > 0 && a[i - 1]))
      .map((l) => {
        const h = l.match(/^#{1,3}\s+(.*)$/);
        if (h) return new Paragraph({ heading: HeadingLevel.HEADING_3, children: runs(h[1]) });
        const b = l.match(/^\s*[-*•]\s+(.*)$/);
        if (b) return new Paragraph({ bullet: { level: 0 }, children: runs(b[1]) });
        return new Paragraph({ children: runs(l), spacing: { after: 120 } });
      });

  const qs = t.questions || [];
  const children = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(t.title || 'Tender response')] }),
    new Paragraph({ children: [new TextRun({ text: [t.buyer, clientName && 'Submitted by ' + clientName].filter(Boolean).join(' · '), color: '5E6675' })] }),
    new Paragraph({
      spacing: { after: 360 },
      children: [new TextRun({ text: `Deadline ${fmtDate(t.deadline)}${t.deadline_time ? ', ' + t.deadline_time : ''} · ${qs.length} quality questions`, color: '5E6675' })],
    }),
  ];

  qs.forEach((q, i) => {
    const w = words(stripMarkers(q.answer));
    const meta = [q.weight !== '' && q.weight != null ? `Weighting ${q.weight}%` : '', q.limit ? `Word limit ${q.limit}` : '', `${w} words`].filter(Boolean).join(' · ');
    children.push(
      new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: i > 0, children: [new TextRun(q.title || `Question ${i + 1}`)] }),
      new Paragraph({ spacing: { after: 240 }, children: [new TextRun({ text: meta, color: Number(q.limit) && w > Number(q.limit) ? 'B4473A' : '5E6675', size: 18 })] }),
      ...(q.answer?.trim() ? answerBlocks(q.answer) : [new Paragraph({ children: [new TextRun({ text: '[No answer yet]', highlight: 'yellow', bold: true })] })]),
    );
  });

  const doc = new Document({
    creator: 'BIDMAN Workspace',
    title: t.title,
    styles: { default: { document: { run: { font: 'Arial', size: 22 } } } },
    sections: [{ properties: {}, children }],
  });
  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug(t.title)}_answers.docx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
