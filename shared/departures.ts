import { openTours, overnight } from './daily.ts';
import { orderClock, orderTime } from './accounts.ts';
import { airportPlan, oddTimes } from './airport.ts';
import { addDays, isNoFlight, lineView, shift } from './barnamaj.ts';
import { vehicle } from './catalog.ts';
import { flightDays } from './flights.ts';
import type { Allocation, Job, Port, Settings } from './types.ts';

/** One card of the "Transport Barnamaj" departure image: the vehicles that leave together for one flight. */
export interface DepartureCard {
  key: string;
  flight: string;      // empty when the tour has no flight number
  port: Port;
  location: string;
  vehicle: string;
  time: string;
  bags: string;
  flies: string;       // the flight's own time, empty when it is not known
  fliesOn: string;     // "SAT 26/12" when the flight is not on the day the vehicles leave
  groups: [name: string, pax: number][];
}

/** Where departures board: buses from the hotel, everything else from Faiz, unless the desk picks. */
export const LOCATIONS = ['Faiz', 'Al Emarah Hotel'];

const flightLabel = (f = '') => isNoFlight(f) ? '' : f.replace(/ (MOR|EVE)\b/g, ''); // NKERP's own morning/evening mark

export const dayLabel = (d: string) =>
  `${new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })} ${d.slice(8)}/${d.slice(5, 7)}`;

/** When the flight itself leaves. Flights that travel together keep their own times, and their own days if those differ. */
function flight(job?: Job): Pick<DepartureCard, 'flies' | 'fliesOn'> {
  const times = job?.flightTimes ?? [job?.flightTime];
  if (!job || isNoFlight(job.flight ?? '') || job.needsTime || !times.every(Boolean)) return { flies: '', fliesOn: '' };
  const days = flightDays(job);
  const together = new Set(days).size === 1;
  const on = (d: string) => d === job.date ? '' : dayLabel(d).toUpperCase();
  const each = times.map((t, i) => [orderClock(t!, 'en', true), together ? '' : on(days[i])].filter(Boolean).join(' '));
  return { flies: [...new Set(each)].join(' / ').replace(/ ([AP]M)(?= \/ [\d:]+ \1$)/, ''), fliesOn: together ? on(days[0]) : '' };
}

function sumGroups(tours: Job['tours']): DepartureCard['groups'] {
  const m = new Map<string, number>();
  for (const t of tours) m.set(t.group.toUpperCase(), (m.get(t.group.toUpperCase()) ?? 0) + t.pax);
  return [...m];
}

/** The booked departures of one day, at the times on the WhatsApp order, the tours no vehicle has been booked for,
 *  and the vehicles kept off the image because their time cannot be right. */
export function departureCards(date: string, jobs: Job[], allocs: Allocation[], s: Settings, today: string) {
  const byKey = new Map(jobs.map(j => [j.key, j]));
  const hired = allocs.filter(a => !a.job.startsWith('faiz|'));
  const { pairs } = airportPlan(jobs, hired, false);
  const odd = oddTimes(date, jobs, hired);
  const cards = new Map<string, { card: DepartureCard; at: string; vehicles: Map<string, number> }>();
  for (const a of hired) {
    const [type, , port, number] = a.job.split('|');
    if (type !== 'departure' || a.date !== date || odd.some(o => o.a === a)) continue;
    const job = byKey.get(a.job), v = lineView(a, job, s);
    // the same rounding as the order: typed and paired times stay exact
    const exact = Boolean(job?.daily?.pickup || a.time) || pairs.some(p => p.out.booking?.id === a.id);
    const next = job && overnight(job, v.time);
    const day = next ? addDays(date, 1) : date;
    const out = v.time && shift(day, orderTime(v.time, exact), -60);
    const stamp = (d: string) => d === date ? '' : ' (' + d.slice(8) + '/' + d.slice(5, 7) + ')';
    const tonight = date === today && v.time && v.time >= '18:00';
    const time = v.time ? orderClock(v.time, 'en', exact) + (tonight ? ' TONIGHT' : stamp(day)) : 'TO CONFIRM';
    const bags = out ? orderClock(out.time, 'en', true) + stamp(out.date) : 'TO CONFIRM';
    const key = [a.job, time, ...[...a.tours ?? []].sort(), ...(Object.keys(a.split ?? {}).length ? [a.id] : [])].join('|');
    let c = cards.get(key);
    if (!c) {
      const tours = job?.tours.filter(t => !a.tours?.length || a.tours.includes(t.code)).map(t => ({ ...t, pax: a.split?.[t.code] ?? t.pax }));
      c = { at: v.time ? (next ? 1 : 0) + v.time : '9', vehicles: new Map(), card: {
        key, flight: flightLabel(job?.flight ?? number), port: port as Port, vehicle: '', time, bags, ...flight(job),
        location: job?.daily?.location ?? '',
        groups: tours ? sumGroups(tours) : [[v.groups.toUpperCase(), v.pax]],
      } };
      cards.set(key, c);
    }
    c.vehicles.set(a.vehicle, (c.vehicles.get(a.vehicle) ?? 0) + a.qty);
  }
  const left = jobs.filter(j => j.type === 'departure' && j.date === date && !j.cancelled).flatMap(j => {
    const lines = hired.filter(a => a.job === j.key);
    const tours = openTours(j, lines) ?? [];
    return tours.length ? [{ key: j.key, flight: flightLabel(j.flight), groups: sumGroups(tours) }] : [];
  });
  return {
    cards: [...cards.values()].sort((a, b) => a.at.localeCompare(b.at)).map(c => ({ ...c.card,
      location: c.card.location || LOCATIONS[c.vehicles.has('bus') || c.vehicles.has('bus55') ? 1 : 0],
      vehicle: [...c.vehicles].map(([id, qty]) => (qty > 1 ? `${qty} × ` : '') + vehicle(id).en.toUpperCase()).join(' + ') })),
    left, odd,
  };
}
