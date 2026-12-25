import { defaultVehicle } from './barnamaj.ts';
import type { Allocation, Job } from './types.ts';
import type { VehicleId } from './catalog.ts';
import { LUGGAGE, vehicle } from './catalog.ts';

export interface DailyFields {
  completedOn?: string; // dispatch day, so a departure moved to another day reopens
  accommodation?: string;
  tags?: string;
  pickup?: string;
  location?: string; // where a departure's passengers board, for the departure image
  joined?: string[];
}

export const movementTime = (j: Job) =>
  Date.parse(`${j.date}T${j.time}:00Z`) / 60000;

function eligible(j: Job) {
  return j.type === 'departure' && (j.port === 'NA' || j.port === 'BA')
    && !j.needsTime && Number.isFinite(movementTime(j));
}

export function canJoin(a: Job, b: Job) {
  return eligible(a) && eligible(b) && a.port === b.port && a.key !== b.key
    && Math.abs(movementTime(a) - movementTime(b)) <= 30;
}

// Anchor the window at the first dispatch. A 10:25 flight cannot bridge 10:00 and 10:50.
export function dailyJobs(jobs: Job[], fields: Record<string, DailyFields>, lines: Allocation[] = []) {
  const byKey = new Map(jobs.map(j => [j.key, j]));
  const booked = new Set(lines.map(a => a.job));
  const hidden = new Set<string>();
  const groups = new Map<string, Job[]>();
  // Booked sets take priority. A hidden anchor would also hide every tour attached to it.
  const saved = jobs.filter(j => fields[j.key]?.joined?.length);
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
    return { ...job, tours, pax, vehicle: defaultVehicle(job.type,pax),
      groups: join(tours.map(t => t.group)), codes: join(tours.map(t => t.code)),
      flight: all.map(j => j.flight).join('/'), flightTimes: all.map(j => j.flightTime ?? ''),
      daily: { ...daily, joined: others.map(j=>j.key),
        accommodation: daily?.accommodation ?? join(all.map(j=>fields[j.key]?.accommodation ?? '')) },
    };
  });
}

export const seats = (job: Job, id: VehicleId) =>
  job.type === 'arrival' || job.type === 'departure' ? LUGGAGE[id] :
  job.type === 'kn' && id === 'coaster' ? 20 : vehicle(id).seats;
export function transferLoads(pax: number) {
  return Array.from({length: Math.ceil(pax / 20)}, (_, i) => Math.min(20, pax - 20 * i));
}

export function remainingSeats(job: Job, lines: Allocation[]) {
  const booked = lines.filter(l=>l.job===job.key).reduce((n,l)=>n+seats(job,l.vehicle)*l.qty,0);
  return Math.max(0,job.pax-booked);
}

// Rebalance automatically split bookings after cancellations, substitutions or a sync.
export function assignLoads(job: Job, lines: Allocation[]) {
  const mine = lines.filter(a=>a.job===job.key);
  const split = mine.filter(a=>a.autoLoad);
  if (!split.length) return;
  const manual = mine.filter(a=>!a.autoLoad).reduce((n,a)=>{
    const selected = job.tours.filter(t=>a.tours?.includes(t.code)).reduce((s,t)=>s+t.pax,0);
    return n + (a.pax ?? (a.tours?.length ? selected : seats(job,a.vehicle)*a.qty));
  },0);
  let left = Math.max(0,job.pax - manual);
  for (const l of split) {
    l.pax = Math.min(left,seats(job,l.vehicle)*l.qty);
    left -= l.pax;
  }
}

// Vehicles work on the day their departure leaves Karbala, so a booking moves with it when a flight time moves that day.
// Once both days have passed it stays where it was worked. Returns whether anything moved.
export function followDeparture(job: Job, lines: Allocation[], today: string) {
  if (job.type !== 'departure') return false;
  const moved = lines.filter(a=>a.job===job.key && a.date!==job.date && (a.date>=today || job.date>=today));
  for (const a of moved) a.date = job.date;
  return moved.length > 0;
}

// Preserve tour order and split a group only when it crosses a coaster boundary.
export function transferPlan(job: Job) {
  let index = 0, used = 0;
  return transferLoads(job.pax).map(load => {
    let space = load;
    const groups: { code: string; group: string; pax: number }[] = [];
    while (space && index < job.tours.length) {
      const t = job.tours[index];
      const pax = Math.min(space, t.pax - used);
      if (pax > 0) groups.push({code:t.code, group:t.group, pax});
      space -= pax;
      used += pax;
      if (used === t.pax) { index++; used = 0; }
    }
    return {load, groups};
  });
}
