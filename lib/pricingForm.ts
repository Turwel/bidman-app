// Finds the priced items in a contractor's pricing form (a schedule of rates or a bill of quantities).
// No AI: the header row is found by its labels, then every row with a description and a unit is an item.

type Cell = string | number | boolean | Date | null;
export type FormItem = { section: string; code: string; desc: string; unit: string };

const txt = (c: Cell) => (c == null ? '' : String(c).replace(/\s+/g, ' ').trim());
const UNIT = /^(nr|no|no\.|m|m2|m²|m3|m³|lm|item|sum|ls|hr|hrs|hour|day|days|week|wk|t|tonne|kg|each|ea|visit|ha|l|litre)$/i;

/** The header row: it names a description column and a unit column. */
function header(rows: Cell[][]) {
  for (let r = 0; r < Math.min(rows.length, 40); r++) {
    const cells = rows[r].map(txt);
    const desc = cells.findIndex((c) => /^description$/i.test(c)) >= 0 ? cells.findIndex((c) => /^description$/i.test(c)) : cells.findIndex((c) => /description/i.test(c));
    const unit = cells.findIndex((c) => /^units?$/i.test(c));
    if (desc >= 0 && unit >= 0) {
      const code = cells.findIndex((c) => /^(item|ref|ref\.|code|item no\.?|item ref)$/i.test(c));
      return { row: r, desc, unit, code };
    }
  }
  return null;
}

/** Items of every sheet. A row with a description but no unit is a heading, and names the section of the items below it. */
export function formItems(sheets: { sheet: string; rows: Cell[][] }[]): FormItem[] {
  const out: FormItem[] = [];
  for (const s of sheets) {
    const h = header(s.rows);
    if (!h) continue;
    let section = s.sheet;
    let group = '';
    for (const row of s.rows.slice(h.row + 1)) {
      const desc = txt(row[h.desc]);
      const unit = txt(row[h.unit]);
      const code = h.code >= 0 ? txt(row[h.code]) : '';
      if (!desc) continue;
      if (unit && (UNIT.test(unit) || unit.length <= 6)) {
        // An item under a group line, such as "Remove trees" then "Not exceeding 500mm girth", reads better with both.
        out.push({ section, code, desc: group && !desc.toLowerCase().includes(group.toLowerCase().slice(0, 12)) ? `${group}: ${desc}` : desc, unit });
      } else if (!code || code.length <= 5) {
        // A heading without a code is a section; one with a short code is a group of items.
        if (!code) { section = desc; group = ''; } else group = desc;
      } else group = desc;
    }
  }
  return out;
}
