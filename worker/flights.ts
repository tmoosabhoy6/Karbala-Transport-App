import { addDays } from '../shared/barnamaj.ts';
import { flightLegs, latestTime, staleCheck, type FlightCheck, type SelectedFlight } from '../shared/flights.ts';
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
  const hits = new Map<string, string | undefined>();
  for (const row of table?.split('<tr>') ?? []) {
    const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map(m => plain(m[1]));
    const out = l.type === 'departure';
    if (cells[1] !== flightNo(l) || !cells[out ? 2 : 3]?.replace(/\s/g, '').includes('(' + airport(l) + ')')) continue;
    const dep = cells[4]?.match(clock)?.[1], arr = cells[5]?.match(clock)?.[1];
    if (!dep || !arr || !rightRun(l, out ? dep : arr)) continue;
    // Only infer overnight dates on the short regional routes with unambiguous clock differences.
    if (!out && ((arr < dep && dep < '18:00') || (arr >= dep && Number(arr.slice(0,2))-Number(dep.slice(0,2)) > 10))) continue;
    const day = !out && arr < dep ? addDays(l.date, -1) : l.date;
    if (cells[0].replace(/, (\d) /, ', 0$1 ') !== new Date(day).toUTCString().slice(0,11)) continue;
    const scheduled = out ? dep : arr;
    // The estimate column has no date. Ignore it if the time could wrap around midnight.
    const estimate = cells[out ? 7 : 8]?.match(clock)?.[1];
    const sameDay = estimate && Math.abs(+estimate.slice(0,2) - +scheduled.slice(0,2)) < 12;
    hits.set(scheduled, sameDay && table?.includes('>Estimated</th>') ? estimate : undefined);
  }
  if (hits.size === 1) {
    const [[scheduled, estimate]] = hits;
    return estimate ? { scheduled, estimate } : { scheduled };
  }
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

export interface FlightCache {
  attempts: Record<string, number>;
  checks: Record<string, FlightCheck>;
  selected?: Record<string, SelectedFlight>;
}

// One shared queue per desk. Only flight numbers go off-site, never tours, names, dates or bookings.
export async function refreshFlights(jobs: Job[], today: string, now: number, old: FlightCache, get = fetch, booked = new Set<string>()) {
  const cache: FlightCache = { attempts: {}, checks: {} };
  const due = new Map<string, { legs: Leg[]; last: number; live: boolean }>();
  const queue = (url: string, l: Leg, live: boolean, minutes: number) => {
    const path = new URL(url).pathname;
    const last = cache.attempts[path] = old.attempts[path] ?? 0;
    if (now - last >= minutes * 60000) {
      const task = due.get(url) ?? { legs: [], last, live };
      task.legs.push(l);
      due.set(url, task);
    }
    return last;
  };
  for (const job of jobs) for (const l of flightLegs(job)) {
    const num = flightNo(l);
    const prev = old.checks[l.key];
    if (!num || !airport(l) || (l.date < today && (!prev?.day || prev.day < today))) continue;
    if (prev) cache.checks[l.key] = prev;
    if (prev?.actual) continue;
    const carrier = carriers[num.slice(0,2)];
    if (l.date <= today && carrier) {
      const last = queue('https://flight-status.com/' + carrier + '/' + num.slice(0,2).toLowerCase() + '-' + num.slice(2) + '/',l,true,8);
      if (!last || (prev?.source.includes('flight-status') && !staleCheck(prev,now))) continue;
    }
    queue('https://www.planemapper.com/flights/' + num,l,false,l.date <= today ? 8 : 30);
  }
  const tasks = [...due].sort((a,b) => a[1].last - b[1].last).slice(0,4);
  await Promise.all(tasks.map(async ([source, {legs, live}]) => {
    cache.attempts[new URL(source).pathname] = now;
    try {
      const res = await get(source, { signal: AbortSignal.timeout(6500), redirect: 'manual', headers: { Accept: 'text/html' } });
      if (!res.ok || !res.headers.get('content-type')?.includes('text/html')) {
        console.warn('Flight lookup unavailable', new URL(source).hostname, res.status);
        return;
      }
      const html = await res.text();
      for (const l of legs) {
        const match = live ? statusTimes(html,l) : timetable(html,l);
        const current = cache.checks[l.key];
        if (!live && current?.source.includes('flight-status') && (current.checked === now || current.status || current.estimate)) continue;
        if (match) cache.checks[l.key] = { ...match, source, checked: now };
      }
    } catch (e) { console.warn('Flight lookup unavailable', new URL(source).hostname, (e as Error).name); }
  }));
  // Keep the last accepted time with the desk's 120-day history, even if the next lookup fails.
  const cutoff = addDays(today,-120), local = new Date(now + 10800000).toISOString().slice(0,16);
  const selected = Object.fromEntries(Object.entries(old.selected ?? {}).filter(([key])=>key.split('|')[1] >= cutoff));
  for (const job of jobs) for (const { key, date } of flightLegs(job)) {
    const check = cache.checks[key];
    if (!check || staleCheck(check,now) || check.status === 'cancelled' || check.status === 'diverted') continue;
    const time = latestTime(check);
    const next: SelectedFlight = { time };
    if (check.day && check.day !== date) next.day = check.day;
    // Updating a flight after dispatch must not rewrite the time a vehicle already left.
    if (job.time && (job.daily?.completedOn === job.date || (job.type === 'departure' && booked.has(job.key)
      && job.date + 'T' + (job.daily?.pickup || job.time) <= local))) next.dispatched = { date: job.date, time: job.time };
    selected[key] = next;
  }
  return { ...cache, selected };
}
