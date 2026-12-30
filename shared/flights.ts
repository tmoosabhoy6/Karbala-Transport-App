import type { Job } from './types.ts';

export interface FlightCheck {
  checked: number;
  scheduled: string;
  estimate?: string;
  actual?: string;
  day?: string;
  status?: 'cancelled' | 'diverted' | 'delayed';
  source: string;
}

export function flightLegs(job: Job) {
  if (job.section !== 'airport' || job.cancelled) return [];
  return [job.key, ...job.daily?.joined ?? []].map((key, i) => {
    const [type, date, port, flight] = key.split('|');
    const check = job.checks?.[key], time = job.flightTimes?.[i] ?? job.flightTime;
    const latest = check?.actual || check?.estimate || check?.scheduled;
    const changed = !!check && (check.scheduled !== time || latest !== time || !!check.status || (!!check.day && check.day !== date));
    return { key, date, flight, type, port, time, check, latest, changed };
  });
}

export const flightAlert = (j: Job) => flightLegs(j).some(l => l.changed);
