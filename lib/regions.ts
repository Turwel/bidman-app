/**
 * UK regions from postcode areas, for filtering Groundlark tenders.
 * A postcode area can cross a border; it takes the region where most of it lies,
 * with district exceptions where a large part falls elsewhere (Chester and mid Wales).
 */
const AREAS: Record<string, string> = {};
const add = (region: string, areas: string) => areas.split(' ').forEach((a) => { AREAS[a] = region; });

add('London', 'E EC N NW SE SW W WC BR CR EN HA IG KT RM SM TW UB');
add('South East', 'BN CT DA GU HP ME MK OX PO RG RH SL SO TN');
add('South West', 'BA BH BS DT EX GL PL SN SP TA TQ TR');
add('East of England', 'AL CB CM CO IP LU NR PE SG SS WD');
add('East Midlands', 'DE LE LN NG NN');
add('West Midlands', 'B CV DY HR ST TF WR WS WV');
add('Yorkshire and the Humber', 'BD DN HD HG HU HX LS S WF YO');
add('North West', 'BB BL CA CH CW FY L LA M OL PR SK WA WN');
add('North East', 'DH DL NE SR TS');
add('Wales', 'CF LD LL NP SA SY');
add('Scotland', 'AB DD DG EH FK G HS IV KA KW KY ML PA PH TD ZE');
add('Northern Ireland', 'BT');
add('Channel Islands and Isle of Man', 'GY JE IM');

/** Postcode districts that sit in a different region from the rest of their area. */
const DISTRICTS: Record<string, string> = {
  CH5: 'Wales', CH6: 'Wales', CH7: 'Wales', CH8: 'Wales',
  SY1: 'West Midlands', SY2: 'West Midlands', SY3: 'West Midlands', SY4: 'West Midlands', SY5: 'West Midlands', SY6: 'West Midlands',
  SY7: 'West Midlands', SY8: 'West Midlands', SY9: 'West Midlands', SY11: 'West Midlands', SY12: 'West Midlands', SY13: 'West Midlands', SY14: 'North West',
  TD15: 'North East',
};

/** Regions in the order a UK reader expects them. */
export const REGIONS = ['London', 'South East', 'South West', 'East of England', 'East Midlands', 'West Midlands', 'Yorkshire and the Humber', 'North West', 'North East', 'Wales', 'Scotland', 'Northern Ireland', 'Channel Islands and Isle of Man'];

/** The region of a UK postcode such as "MK9 3EJ", or '' when it cannot be told. */
export function regionOf(postcode: string): string {
  const pc = String(postcode || '').toUpperCase().replace(/\s+/g, '');
  // A full postcode ends in a three character inward code ("3EJ"); what is left is the district ("MK9").
  const outward = /\d[A-Z]{2}$/.test(pc) && pc.length >= 5 ? pc.slice(0, -3) : pc;
  const m = outward.match(/^([A-Z]{1,2})(\d{1,2})[A-Z]?$/);
  if (!m) return '';
  return DISTRICTS[m[1] + m[2]] || AREAS[m[1]] || '';
}
