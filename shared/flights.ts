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
  return [job.key, ...job.daily?.joined ?? []].map((key, i) => {
    const [type, date, port, flight] = key.split('|');
    const check = job.checks?.[key], time = job.flightTimes?.[i] ?? job.flightTime;
    const latest = check && latestTime(check), desk = check?.desk ?? time;
    const changed = !!check && (check.scheduled !== desk || latest !== desk || latest !== time || !!check.status || (!!check.day && check.day !== date));
    const difference = latest && desk ? (Date.parse(`${check?.day ?? date}T${latest}:00Z`) - Date.parse(`${date}T${desk}:00Z`)) / 60000 : 0;
    const review = !!check && (latest !== time || Math.abs(difference) >= 120 || check.status === 'cancelled' || check.status === 'diverted');
    return { key, date, flight, type, port, time, desk, check, latest, changed, review, difference };
  });
}
