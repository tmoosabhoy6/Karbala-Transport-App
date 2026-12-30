import { addDays } from './barnamaj.ts';
import type { Job } from './types.ts';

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
    const latest = check && latestTime(check), desk = check?.desk ?? time;
    const changed = !!check && (check.scheduled !== desk || latest !== desk || latest !== time || !!check.status || (!!check.day && check.day !== date));
    const difference = latest && desk ? (Date.parse(`${check?.day ?? date}T${latest}:00Z`) - Date.parse(`${date}T${desk}:00Z`)) / 60000 : 0;
    const review = !!check && (latest !== time || Math.abs(difference) >= 120 || check.status === 'cancelled' || check.status === 'diverted');
    return { key, date, day: days[i], flight, type, port, time, desk, check, latest, changed, review, difference };
  });
}

// Keep a 04:20 flight visible after midnight even though the bus left the evening before.
export function flightList(jobs: Job[], date: string, today: string) {
  const next = date === today && addDays(date,1);
  const all = jobs.filter(j=>j.date === date || j.date === next || j.flightDate === date || j.flightDays?.includes(date))
    .flatMap(job=>flightLegs(job).map(l=>({...l,job})));
  const onDay = (l: typeof all[number]) => l.job.date === date || l.day === date;
  const legs = all.filter(onDay);
  const alerts = all.filter(l=>l.changed && (onDay(l) || l.job.date === next))
    .sort((a,b)=>Number(b.review)-Number(a.review) || a.difference-b.difference);
  return { legs, alerts };
}
