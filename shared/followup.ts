import { orderTime } from './accounts.ts';
import { airportPlan } from './airport.ts';
import { addDays } from './barnamaj.ts';
import { overnight as leavesNextDay } from './daily.ts';
import type { Allocation, BoardState } from './types.ts';

/** One check per pickup, including vehicles that share a flight but leave at different times. */
export function followUp({ jobs, allocations, now }: Pick<BoardState, 'jobs' | 'allocations' | 'now'>, date: string) {
  const iraqNow = new Date(now + 3 * 3600_000).toISOString().slice(0, 16);
  const { pairs } = airportPlan(jobs, allocations, false);
  const rows = jobs.filter(j => j.section === 'airport' && j.date === date && !j.cancelled).flatMap(job => {
    const pickups = new Map<string | undefined,Allocation[]>();
    for (const a of allocations.filter(a => a.job === job.key && a.date === date)) {
      const time = a.time || job.daily?.pickup || job.time;
      const exact = !!(job.daily?.pickup || a.time) || pairs.some(p => p.out.booking?.id === a.id);
      const pickup = time && orderTime(time, exact);
      pickups.set(pickup,[...pickups.get(pickup) ?? [], a]);
    }
    if (!pickups.size) pickups.set(job.daily?.pickup || job.time,[]);
    return [...pickups].map(([time,lines]) => {
      const overnight = leavesNextDay(job, time);
      const at = time ? (overnight ? addDays(date, 1) : date) + 'T' + time : '';
      const done = job.daily?.completedOn === date || !!job.daily?.completedPickups?.includes(at);
      return { job, lines, time, overnight, at, done, past: !!at && at < iraqNow };
    });
  });
  rows.sort((a, b) => Number(a.done) - Number(b.done) || (a.at || 'z').localeCompare(b.at || 'z'));
  const next = rows.find(r => !r.done && r.at && !r.past);
  if (next) rows.unshift(...rows.splice(rows.indexOf(next), 1));
  return { rows, next };
}
