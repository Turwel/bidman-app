import { ImportNotice, type Incoming } from '@/components/ImportNotice';

/**
 * Landing page for "Send to BIDMAN" links from Groundlark (SiteLink).
 * The link only carries public notice fields; nothing is saved until the admin presses Create tender.
 */
export default function ImportPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const one = (k: string) => {
    const v = searchParams[k];
    return (Array.isArray(v) ? v[0] : v || '').slice(0, 4000);
  };
  const n: Incoming = {
    title: one('title'),
    buyer: one('buyer'),
    value: Number(one('value')) || 0,
    deadline: /^\d{4}-\d\d-\d\d$/.test(one('deadline')) ? one('deadline') : '',
    deadline_time: /^\d\d:\d\d$/.test(one('time')) ? one('time') : '',
    url: /^https:\/\//.test(one('url')) ? one('url') : '',
    source: one('src'),
    ref: one('ref'),
    place: one('place'),
    desc: one('desc'),
    client: one('client'),
  };
  return <ImportNotice n={n} />;
}
