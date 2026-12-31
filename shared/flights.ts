import { addDays, normFlight } from './barnamaj.ts';
import type { Allocation, BookedFlights, Job } from './types.ts';

export interface FlightCheck {
  checked: number;
  scheduled: string;
  estimate?: string;
  actual?: string;
  day?: string;
  status?: 'cancelled' | 'diverted' | 'delayed';
  source: string;
  desk?: string;
}

export interface SelectedFlight {
  time: string;
  day?: string;
  dispatched?: { date: string; time: string };
}

export const latestTime = (c: FlightCheck) => c.actual || c.estimate || c.scheduled;
export const staleCheck = (c: FlightCheck, now = Date.now()) =>
  !c.actual && now - c.checked > (c.source.includes('planemapper') ? 65 : 20) * 60000;

export const flightDays = (j: Job) => j.flightDays ?? [j.key, ...j.daily?.joined ?? []]
  .map((k,i) => (!i && j.flightDate) || k.split('|')[1]);

export function flightLegs(job: Job) {
  if (job.section !== 'airport' || job.cancelled) return [];
  const days = flightDays(job);
  return [job.key, ...job.daily?.joined ?? []].map((key, i) => {
    const [type, date, port, flight] = key.split('|');
    const check = job.checks?.[key], time = job.flightTimes?.[i] ?? job.flightTime;
    const booked = job.bookedFlights?.[key];
    const latest = check && latestTime(check), desk = check?.desk ?? (booked ? deskTime(job, date, flight) : time);
    const deskChanged = !!booked && !!desk && desk !== booked.originalDesk && desk !== booked.time;
    const reportChanged = !!booked && !!check && (check.scheduled !== booked.time || latest !== booked.time ||
      (check.day ?? date) !== (booked.day ?? date));
    const changed = booked ? deskChanged || reportChanged || !!check?.status :
      !!check && (check.scheduled !== desk || latest !== desk || latest !== time || !!check.status || (!!check.day && check.day !== date));
    const difference = latest && desk ? (Date.parse(`${check?.day ?? date}T${latest}:00Z`) - Date.parse(`${date}T${desk}:00Z`)) / 60000 : 0;
    const review = deskChanged || reportChanged || !!check && (check.scheduled !== time || Math.abs(difference) >= 120 ||
      check.status === 'cancelled' || check.status === 'diverted');
    return { key, date, day: days[i], flight, type, port, time, desk, check, latest, changed, review, difference, booked, deskChanged, reportChanged };
  });
}

// Keep a 04:20 flight visible after midnight even though the bus left the evening before.
export function flightList(jobs: Job[], date: string, today: string) {
  const next = date === today && addDays(date,1);
  const all = jobs.filter(j=>j.date === date || j.date === next || j.flightDate === date || j.flightDays?.includes(date)
    || Object.values(j.checks ?? {}).some(c => c.day === date))
    .flatMap(job=>flightLegs(job).map(l=>({...l,job})));
  const onDay = (l: typeof all[number]) => l.job.date === date || l.day === date || l.check?.day === date;
  const legs = all.filter(onDay);
  const alerts = all.filter(l=>l.changed && (onDay(l) || l.job.date === next))
    .sort((a,b)=>Number(b.review)-Number(a.review) || a.difference-b.difference);
  return { legs, alerts };
}

export function deskTime(job: Job, date: string, flight: string) {
  const planned = new Set(job.tours.filter(t => t.date === date && normFlight(t.flight) === flight).map(t => t.time));
  return planned.size === 1 ? [...planned][0] : '';
}

// Capture all legs together. Adding a second vehicle must not reset the first vehicle's baseline.
export function pinFlights(jobs: Job[], lines: Allocation[], selected: Record<string, SelectedFlight> = {}) {
  const plans = new Map<string, BookedFlights>();
  for (const a of lines) if (a.bookedFlights) plans.set(a.job, a.bookedFlights);
  const byKey = new Map(jobs.map(j => [j.key, j]));
  let changed = false;
  for (const a of lines) {
    const job = byKey.get(a.job);
    if (a.bookedFlights || job?.section !== 'airport') continue;
    let plan = plans.get(job.key);
    if (!plan) {
      plan = {};
      for (const l of flightLegs(job)) if (l.time) {
        const prior = selected[l.key];
        plan[l.key] = { time: l.time, day: l.day, originalDesk: deskTime(job, l.date, l.flight),
          dispatched: prior?.time === l.time ? prior.dispatched : undefined };
      }
      if (!Object.keys(plan).length) continue;
      plans.set(job.key, plan);
    }
    a.bookedFlights = plan;
    changed = true;
  }
  return changed;
}
