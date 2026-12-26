import type { Job } from './types.ts';

/** Every word typed has to be found in the flight, groups, tour IDs, leaders or day of a job. Today and later come first. */
export function findJobs(jobs: Job[], query: string, today: string, label: (j: Job) => string = () => '') {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return jobs.filter(j => {
    const flight = (j.flight ?? '').toLowerCase();
    // "ms628" finds MS 628, and 26/12 finds the day
    const text = [flight, flight.replaceAll(' ', ''), j.groups, j.codes, j.route, ...j.tours.flatMap(t => [t.code, t.office, t.leader]),
      `${j.date.slice(8)}/${j.date.slice(5, 7)}`, label(j)].join(' ').toLowerCase();
    return words.every(w => text.includes(w));
  }).sort((a, b) => Number(a.date < today) - Number(b.date < today)
    || (a.date < today ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)) || (a.time ?? '99').localeCompare(b.time ?? '99'));
}
