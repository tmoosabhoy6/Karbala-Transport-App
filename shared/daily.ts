import { addDays, carried, defaultVehicle } from './barnamaj.ts';
import { BUS } from './subvenue.ts';
import type { Allocation, Job, TourRow } from './types.ts';
import type { VehicleId } from './catalog.ts';
import { LUGGAGE, vehicle } from './catalog.ts';

export interface DailyFields {
  cancelled?: boolean; // the flight is cancelled
  completedPickups?: string[];
  completedOn?: string; // dispatch day, so a departure moved to another day reopens
  accommodation?: string;
  tags?: string;
  pickup?: string;
  location?: string; // where a departure's passengers board, for the departure image
  joined?: string[];
  fixedFlight?: boolean;
}

/** Pax the vehicles have to move: a cancelled flight has none. */
export const dispatchPax = (jobs: Job[]) => jobs.reduce((n, j) => n + (j.cancelled ? 0 : j.pax), 0);

/** Iraqi Airways arrivals into Najaf are all cancelled from 25/12/2026. The desk wants them off the app until it says otherwise. */
export const grounded = (j: Pick<Job, 'type' | 'port' | 'flight' | 'date'>) =>
  j.type === 'arrival' && j.port === 'NA' && j.date >= '2026-12-25' && /^IA[^A-Z]/.test(j.flight ?? '');

/** When a job's vehicles go: the typed pickup, else the worked-out time. An arrival is met when it lands. */
export const jobTime = (j: Job) => j.type === 'arrival' ? j.time : j.daily?.pickup || j.time;
/** A 23:10 departure with a typed 00:00 pickup leaves after midnight. */
export const overnight = (j: Job, time = jobTime(j)) =>
  Boolean(j.type === 'departure' && time && time < '06:00' && j.time && j.time >= '18:00');
export function firstPickup(job: Job, lines: Allocation[]) {
  const fallback = jobTime(job);
  if (job.type !== 'departure') return fallback;
  const times = lines.filter(a => a.job === job.key).map(a=>a.time || fallback).filter((t): t is string => !!t);
  return times.sort((a,b)=>Number(overnight(job,a))-Number(overnight(job,b)) || a.localeCompare(b))[0] ?? fallback;
}

/** The other way round: a 00:10 departure with a typed 23:30 pickup leaves the evening before, and dailyJobs puts it on that day. */
const eveningBefore = (j: Job) =>
  Boolean(j.type === 'departure' && j.daily?.pickup && j.daily.pickup >= '18:00' && j.time && j.time < '06:00');
/** Jobs in the order their vehicles go, those without a time last. */
export const byTime = (a: Job, b: Job) => {
  const at = (j: Job) => Number(overnight(j)) + (jobTime(j) || '99');
  return at(a).localeCompare(at(b)) || a.key.localeCompare(b.key);
};

export const movementTime = (j: Job) =>
  Date.parse(`${eveningBefore(j) ? addDays(j.date, 1) : j.date}T${j.time}:00Z`) / 60000;

function eligible(j: Job) {
  return !j.cancelled && j.type === 'departure' && (j.port === 'NA' || j.port === 'BA')
    && !j.needsTime && Number.isFinite(movementTime(j));
}

export function canJoin(a: Job, b: Job) {
  return eligible(a) && eligible(b) && a.port === b.port && a.key !== b.key
    && Math.abs(movementTime(a) - movementTime(b)) <= 30;
}

// Anchor the window at the first dispatch. A 10:25 flight cannot bridge 10:00 and 10:50.
export function dailyJobs(all: Job[], fields: Record<string, DailyFields>, lines: Allocation[] = []) {
  const booked = new Set(lines.map(a => a.job));
  // A flight that still has vehicles is never hidden as cancelled.
  const jobs = all.map(j => (fields[j.key]?.cancelled || grounded(j)) && !booked.has(j.key) ? { ...j, cancelled: true, needsTime: false } : j);
  const byKey = new Map(jobs.filter(j => !j.cancelled).map(j => [j.key, j]));
  const hidden = new Set<string>();
  const groups = new Map<string, Job[]>();
  // Booked sets take priority. A hidden anchor would also hide every tour attached to it.
  const saved = jobs.filter(j => !j.cancelled && fields[j.key]?.joined?.length);
  saved.sort((a,b) => Number(booked.has(b.key)) - Number(booked.has(a.key)));
  for (const job of saved) {
    if (hidden.has(job.key)) continue;
    const keys = new Set(fields[job.key].joined);
    const others = [...keys].map(k => byKey.get(k)).filter((j): j is Job =>
      !!j && !booked.has(j.key) && !hidden.has(j.key) && !groups.get(j.key)?.length && (booked.has(job.key) ||
        (canJoin(job,j) && movementTime(job) <= movementTime(j))));
    groups.set(job.key, others);
    others.forEach(j => hidden.add(j.key));
  }
  const anchors = new Map<string, Job>();
  for (const j of [...jobs].filter(eligible).sort((a,b)=>movementTime(a)-movementTime(b))) {
    if (booked.has(j.key) || hidden.has(j.key) || fields[j.key]?.joined) continue;
    const first = anchors.get(j.port!);
    if (!first || !canJoin(first,j)) {
      anchors.set(j.port!,j);
      groups.set(j.key,[]);
    } else {
      groups.get(first.key)!.push(j);
      hidden.add(j.key);
    }
  }
  return jobs.filter(j => !hidden.has(j.key)).map(job => {
    const daily = fields[job.key];
    const others = groups.get(job.key);
    if (!others?.length) return { ...job, daily: daily?.joined?.length ? {...daily,joined:[]} : daily };
    const all = [job, ...others];
    const join = (values: string[]) => [...new Set(values.filter(Boolean))].join('/');
    const tours = all.flatMap(j => j.tours);
    const pax = all.reduce((n,j) => n+j.pax,0);
    // A booked set keeps its key even when a different flight now needs the first pickup.
    const first = all.reduce((a,b) => eligible(b) && movementTime(b) < movementTime(a) ? b : a);
    return { ...job, date: first.date, time: first.time, tours, pax, vehicle: defaultVehicle(job.type,pax),
      groups: join(tours.map(t => t.group)), codes: join(tours.map(t => t.code)),
      flight: all.map(j => j.flight).join('/'), flightTimes: all.map(j => j.flightTime ?? ''),
      flightDays: all.map(j => j.flightDate ?? j.key.split('|')[1]),
      daily: { ...daily, joined: others.map(j=>j.key),
        accommodation: daily?.accommodation ?? join(all.map(j=>fields[j.key]?.accommodation ?? '')) },
    };
  }).map(j => eveningBefore(j) ? { ...j, date: addDays(j.date, -1) } : j);
}

// Earlier days keep the limits they were booked with, because assignLoads rewrites their saved pax.
const OLD_LUGGAGE: Partial<Record<VehicleId, number>> = { bus55: 55, bus: 50 };
export const seats = (job: Job, id: VehicleId) =>
  job.type === 'arrival' || job.type === 'departure' ? (job.date < '2026-12-31' && OLD_LUGGAGE[id]) || LUGGAGE[id] :
  job.type === 'kn' && id === 'bus' && job.date >= '2026-12-29' ? BUS : vehicle(id).seats;

/** The people of each tour that no vehicle carries yet, or nothing when a booking does not name its tours. */
export function openTours(job: Job, lines: Allocation[]): TourRow[] | undefined {
  const mine = lines.filter(a => a.job === job.key);
  if (mine.some(a => !a.tours?.length)) return;
  return job.tours.flatMap(t => {
    const pax = t.pax - mine.filter(a => a.tours!.includes(t.code)).reduce((n, a) => n + carried(a, [t]), 0);
    return pax > 0 ? [{ ...t, pax }] : [];
  });
}

export function remainingSeats(job: Job, lines: Allocation[]) {
  if (job.cancelled) return 0;
  const open = (job.type === 'kn' || job.section === 'airport') && openTours(job, lines);
  if (open) {
    const most = lines.filter(l=>l.job===job.key).reduce((n,l)=>n+seats(job,l.vehicle)*l.qty,0);
    return Math.max(open.reduce((n,t)=>n+t.pax,0), job.pax-most);
  }
  const booked = lines.filter(l=>l.job===job.key).reduce((n,l)=>n+seats(job,l.vehicle)*l.qty,0);
  return Math.max(0,job.pax-booked);
}

// Rebalance automatically split bookings after cancellations, substitutions or a sync.
export function assignLoads(job: Job, lines: Allocation[]) {
  const mine = lines.filter(a=>a.job===job.key);
  const split = mine.filter(a=>a.autoLoad);
  if (!split.length) return;
  const manual = mine.filter(a=>!a.autoLoad).reduce((n,a)=>{
    const selected = carried(a, job.tours.filter(t=>a.tours?.includes(t.code)));
    return n + (a.pax ?? (a.tours?.length ? selected : seats(job,a.vehicle)*a.qty));
  },0);
  let left = Math.max(0,job.pax - manual);
  for (const l of split) {
    l.pax = Math.min(left,seats(job,l.vehicle)*l.qty);
    left -= l.pax;
  }
}

// A booking follows its flight's dispatch day, including an arrival delayed past midnight.
// Once both days have passed it stays where it was worked. Returns whether anything moved.
export function followDeparture(job: Job, lines: Allocation[], today: string) {
  if (job.type !== 'departure' && !(job.type === 'arrival' && job.flightDate === job.date)) return false;
  const moved = lines.filter(a=>a.job===job.key && a.date!==job.date && (a.date>=today || job.date>=today));
  for (const a of moved) a.date = job.date;
  return moved.length > 0;
}
