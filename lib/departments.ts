/** The company's departments. A new one also needs adding to the check constraints in a migration. */
export type Department = 'grounds' | 'highways' | 'landscaping';

export const DEPARTMENTS: { id: Department; lead: string; name: string; where: string; services: string }[] = [
  {
    id: 'grounds', lead: 'Dave', name: 'Grounds and trees',
    where: 'the Raunds office (head office), also serving from the Milton Keynes office',
    services: 'grounds maintenance and tree surgery',
  },
  {
    id: 'highways', lead: 'Adrian', name: 'Highways and vegetation',
    where: 'the Hertfordshire office',
    services: 'highway maintenance, hedge cutting, grounds maintenance, vegetation clearance, weed spraying and tree surgery',
  },
  {
    id: 'landscaping', lead: 'Steve', name: 'Landscaping',
    where: 'projects mostly in London',
    services: 'hard and soft landscaping',
  },
];
const BY_ID = Object.fromEntries(DEPARTMENTS.map((d) => [d.id, d])) as Record<string, (typeof DEPARTMENTS)[number]>;

export const cleanDepartments = (v: unknown): Department[] =>
  Array.isArray(v) ? DEPARTMENTS.map((d) => d.id).filter((id) => v.includes(id)) : [];
export const departmentLabel = (id: string) => (BY_ID[id] ? `${BY_ID[id].lead} · ${BY_ID[id].name}` : id);
export const departmentNames = (ids?: string[] | null) => (ids || []).map((id) => BY_ID[id]?.name || id).join(', ');

/** What AI is told about the departments doing the work. Leads are left out: they are not always the contract manager. */
export const departmentFacts = (ids?: string[] | null) =>
  (ids || []).filter((id) => BY_ID[id]).map((id) => `${BY_ID[id].name} department (${BY_ID[id].services}; works from ${BY_ID[id].where})`).join('; ')
    .replace('works from projects mostly', 'works on projects mostly');

/** True for an item of the whole company, one of the tender's departments, or any item while the tender has none. */
export const fitsDepartments = (item?: string[] | null, tender?: string[] | null) =>
  !item?.length || !tender?.length || item.some((d) => tender.includes(d));

const HERTS = /hertford|\bherts\b|st\.? albans|watford|stevenage|letchworth|hitchin|welwyn|hatfield|dacorum|hemel hempstead|broxbourne|three rivers|hertsmere|stortford/;
const LANDSCAPING = /(hard|soft)(\s*(and|&|\/)\s*(hard|soft))?\s+landscap|landscaping|landscape (works|scheme|construction)|paving|public realm|play (area|park)|playground|roof garden|habitat creation/;
const HIGHWAYS = /highway|\bverges?\b|vegetation|weed|hedge|rights? of way|\bprow\b|\bhtmc\b/;
const GROUNDS = /grounds?[- ]maintenance|grass|mowing|\btrees?\b|arbor|cemeter|landscape maintenance/;

/** A first guess from the title and buyer. Grounds and tree work goes by area: Hertfordshire to its own office. */
export function suggestDepartments(title = '', buyer = ''): Department[] {
  const t = `${title} ${buyer}`.toLowerCase();
  const out: Department[] = [];
  if (HIGHWAYS.test(t) || (GROUNDS.test(t) && HERTS.test(t))) out.push('highways');
  else if (GROUNDS.test(t)) out.push('grounds');
  if (LANDSCAPING.test(t)) out.push('landscaping');
  return out;
}
