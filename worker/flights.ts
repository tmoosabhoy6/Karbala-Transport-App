import { addDays } from '../shared/barnamaj.ts';
import { flightLegs, type FlightCheck } from '../shared/flights.ts';
import type { Job } from '../shared/types.ts';

const carriers: Record<string, string> = {
  RJ: 'royal-jordanian', G9: 'air-arabia', MS: 'egyptair', IA: 'iraqi-airways', FZ: 'flydubai',
  QR: 'qatar-airways', TK: 'turkish-airlines', OV: 'salamair', PC: 'pegasus', EK: 'emirates', VF: 'valuair', EW: 'eurowings',
};
const clock = /^((?:[01]\d|2[0-3]):[0-5]\d)\b/;
const plain = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
type Leg = ReturnType<typeof flightLegs>[number];
const flightNo = (l: Leg) => l.flight?.replace(/\s+(MOR|EVE)$/, '').replace(/\s/g, '').match(/^[A-Z0-9]{2}\d{1,4}$/)?.[0];
const airport = (l: Leg) => l.port === 'BA' ? 'BGW' : l.port === 'NA' ? 'NJF' : '';
const rightRun = (l: Leg, time: string) => l.flight.endsWith(' MOR') ? time < '12:00' : !l.flight.endsWith(' EVE') || time >= '12:00';

// PlaneMapper's timetable has weekday, day and month. Require a recent dated page too, including over New Year.
export function timetable(html: string, l: Leg) {
  const stamp = html.match(/itemprop=['"]departureTime['"] content=['"](\d{4}-\d\d-\d\d)T/)?.[1];
  if (!stamp || !(Math.abs(Date.parse(stamp) - Date.parse(l.date)) <= 8 * 86400000)) return;
  const table = html.split(/id=['"]ArrTbl['"]>/)[1]?.split('</table>')[0];
  const hits = new Set<string>();
  for (const row of table?.split('<tr>') ?? []) {
    const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map(m => plain(m[1]));
    const out = l.type === 'departure';
    if (cells[1] !== flightNo(l) || !cells[out ? 2 : 3]?.replace(/\s/g, '').includes('(' + airport(l) + ')')) continue;
    const dep = cells[4]?.match(clock)?.[1], arr = cells[5]?.match(clock)?.[1];
    if (!dep || !arr || !rightRun(l, out ? dep : arr)) continue;
    // Only infer overnight dates on the short regional routes with unambiguous clock differences.
    if (!out && ((arr < dep && dep < '18:00') || (arr >= dep && Number(arr.slice(0,2))-Number(dep.slice(0,2)) > 10))) continue;
    const day = !out && arr < dep ? addDays(l.date, -1) : l.date;
    if (cells[0].replace(/, (\d) /, ', 0$1 ') === new Date(day).toUTCString().slice(0,11)) hits.add(out ? dep : arr);
  }
  if (hits.size === 1) return { scheduled: [...hits][0] };
}

export function statusTimes(html: string, l: Leg) {
  const title = html.match(/<h1[^>]*>([^<]*)<\/h1>/)?.[1];
  if (!title?.includes(' ' + flightNo(l) + ' Flight Status')) return;
  const section = html.split(/<span class="a2_at">(?:Departure|Arrival)<\/span>/)[l.type === 'departure' ? 1 : 2];
  if (!section) return;
  const text = plain(section.slice(0, 3500));
  if (text.match(/IATA: ([A-Z]{3})\b/)?.[1] !== airport(l)) return;
  const read = (kind: string) => {
    const m = text.match(new RegExp(kind + ' (\\d\\d:\\d\\d) (\\d{1,2} [A-Za-z]+ \\d{4})'));
    if (!m || !clock.test(m[1])) return;
    const stamp = Date.parse(m[2] + ' UTC');
    if (Number.isFinite(stamp)) return { time: m[1], day: new Date(stamp).toISOString().slice(0,10) };
  };
  const planned = read('Scheduled');
  if (planned?.day !== l.date || !rightRun(l, planned.time)) return;
  const actual = read('Actual'), estimate = read('Estimated');
  const day = (actual ?? estimate)?.day;
  if (day && Math.abs(Date.parse(day) - Date.parse(l.date)) > 86400000) return;
  const state = html.match(/class="a1_sn">\s*([A-Za-z]+)/)?.[1].toLowerCase();
  const status: FlightCheck['status'] = state === 'canceled' || state === 'cancelled' ? 'cancelled' :
    state === 'diverted' || state === 'delayed' ? state : undefined;
  return { scheduled: planned.time, actual: actual?.time, estimate: estimate?.time, day, status };
}

export interface FlightCache { attempts: Record<string, number>; checks: Record<string, FlightCheck> }

// One shared queue per desk. Only flight numbers go off-site, never tours, names, dates or bookings.
export async function refreshFlights(jobs: Job[], today: string, now: number, old: FlightCache, get = fetch) {
  const cache: FlightCache = { attempts: {}, checks: {} };
  const due = new Map<string, { legs: Leg[]; last: number; live: boolean }>();
  for (const job of jobs) for (const l of flightLegs(job)) {
    const num = flightNo(l);
    if (!num || !airport(l) || l.date < today) continue;
    const prev = old.checks[l.key];
    if (prev) cache.checks[l.key] = prev;
    const carrier = carriers[num.slice(0,2)], live = l.date === today && !!carrier;
    const url = live ? 'https://flight-status.com/' + carrier + '/' + num.slice(0,2).toLowerCase() + '-' + num.slice(2) + '/'
      : 'https://www.planemapper.com/flights/' + num;
    const path = new URL(url).pathname;
    const last = cache.attempts[path] = old.attempts[path] ?? 0;
    if (prev?.actual || now - last < (live ? 8 : 30) * 60000) continue;
    const task = due.get(url) ?? { legs: [], last, live };
    task.legs.push(l);
    due.set(url, task);
  }
  const tasks = [...due].sort((a,b) => a[1].last - b[1].last).slice(0,4);
  await Promise.all(tasks.map(async ([source, {legs, live}]) => {
    cache.attempts[new URL(source).pathname] = now;
    try {
      const res = await get(source, { signal: AbortSignal.timeout(6500), redirect: 'manual' });
      if (!res.ok || !res.headers.get('content-type')?.includes('text/html')) return;
      const html = await res.text();
      for (const l of legs) {
        const match = live ? statusTimes(html,l) : timetable(html,l);
        if (match) cache.checks[l.key] = { ...match, source, checked: now };
      }
    } catch (e) { console.warn('Flight lookup unavailable', new URL(source).hostname, (e as Error).name); }
  }));
  return cache;
}
