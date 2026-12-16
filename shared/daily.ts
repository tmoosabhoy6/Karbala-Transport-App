import { defaultVehicle } from './barnamaj.ts';
import type { Allocation, Job } from './types.ts';
import type { VehicleId } from './catalog.ts';
import { vehicle } from './catalog.ts';

export interface DailyFields {
  accommodation?: string;
  tags?: string;
  pickup?: string;
  joined?: string[];
}

export function canJoin(a: Job, b: Job) {
  return a.section === 'airport' && a.type === b.type && a.port === b.port && a.date === b.date
    && !a.needsTime && !b.needsTime && a.key !== b.key;
}

// Keep the first movement's dispatch time and key. Source rows stay intact for the next sync or split.
export function dailyJobs(jobs: Job[], fields: Record<string, DailyFields>) {
  const byKey = new Map(jobs.map(j => [j.key, j]));
  const hidden = new Set<string>();
  for (const job of jobs) {
    const data = fields[job.key];
    if (!data) continue;
    job.daily = data;
    const others = (data.joined ?? []).map(k => byKey.get(k)).filter((j): j is Job => !!j && canJoin(job, j));
    if (!others.length) continue;
    const all = [job, ...others];
    const join = (values: string[]) => [...new Set(values.filter(Boolean))].join('/');
    job.tours = all.flatMap(j => j.tours);
    job.groups = join(job.tours.map(t => t.group));
    job.codes = join(job.tours.map(t => t.code));
    job.pax = all.reduce((n, j) => n + j.pax, 0);
    job.vehicle = defaultVehicle(job.type,job.pax);

    job.flight = join(all.map(j => j.flight ?? ''));
    job.flightTimes = all.map(j => j.flightTime ?? '');
    for (const other of others) hidden.add(other.key);
  }
  return jobs.filter(j => !hidden.has(j.key));
}

export const seats = (job: Job, id: VehicleId) => job.type === 'kn' && id === 'coaster' ? 20 : vehicle(id).seats;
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
