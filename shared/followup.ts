import { orderTime } from './accounts.ts';
import { airportPlan } from './airport.ts';
import { addDays } from './barnamaj.ts';
import type { BoardState } from './types.ts';

/** One check per movement, even when several vehicles leave together. */
export function followUp({ jobs, allocations, now }: Pick<BoardState, 'jobs' | 'allocations' | 'now'>, date: string) {
  const iraqNow = new Date(now + 3 * 3600_000).toISOString().slice(0, 16);
  const { pairs } = airportPlan(jobs, allocations, false);
  const rows = jobs.filter(j => j.section === 'airport' && j.date === date && !j.cancelled).map(job => {
    const lines = allocations.filter(a => a.job === job.key && a.date === date);
    // The WhatsApp order keeps typed pickups and paired dispatches exact.
    const times = lines.map(a => {
      const time = job.daily?.pickup || a.time || job.time;
      const exact = !!(job.daily?.pickup || a.time) || pairs.some(p => p.out.booking?.id === a.id);
      return time && orderTime(time, exact);
    });
    const time = lines.length ? times.sort()[0] : job.daily?.pickup || job.time;
    const overnight = Boolean(job.type === 'departure' && time && time < '06:00' && job.time && job.time >= '18:00');
    const at = time ? (overnight ? addDays(date, 1) : date) + 'T' + time : '';
    return { job, lines, time, overnight, at, done: job.daily?.completedOn === date, past: !!at && at < iraqNow };
  });
  rows.sort((a, b) => Number(a.done) - Number(b.done) || (a.at || 'z').localeCompare(b.at || 'z'));
  const next = rows.find(r => !r.done && r.at && !r.past);
  if (next) rows.unshift(...rows.splice(rows.indexOf(next), 1));
  return { rows, next };
}
