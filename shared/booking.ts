import { airportPlan, oddTime } from './airport.ts';
import { defaultNida, isNoFlight, lineView } from './barnamaj.ts';
import { byTime, jobTime, overnight, remainingSeats } from './daily.ts';
import { flightLegs, staleCheck } from './flights.ts';
import type { Allocation, BoardState, Job, Settings } from './types.ts';

// Compare the movement and its bookings in the same Worker turn as the write. A repeat tap also fails this check.
export function reviewKey(j: Job, allocations: Allocation[], s: Settings) {
  return JSON.stringify([j.date, j.pax, j.time, j.flightDate, j.flightTime, j.flightDays, j.flightTimes, j.daily, j.cancelled, j.needsTime,
    flightLegs(j).map(l=>[l.latest,l.check?.status,l.review]),
    j.tours.map(t => [t.code,t.pax,t.flight,t.group]), allocations.filter(a => a.job === j.key).map(a => [a.id,a.updatedAt]),
    s.prices[j.program], s.nida, s.amir]);
}

export function suggested(job: Job, vehicle: Allocation['vehicle'], qty: number): Allocation {
  return { id: '', job: job.key, date: job.date, vehicle, qty, driver: 'ammar', program: job.program,
    noReturn: job.type === 'departure', returnFare: true, price: null, nida: defaultNida(job, vehicle),
    tours: [], autoLoad: true, createdAt: 0, updatedAt: 0 };
}

export function suggestions(board: BoardState, date: string) {
  const { jobs, allocations, settings } = board;
  const plan = airportPlan(jobs, allocations);
  const now = new Date(board.now + 10800000).toISOString().slice(0,16);
  return jobs.filter(j => j.date === date && j.section === 'airport' && !j.cancelled && j.pax > 0 &&
    remainingSeats(j,allocations) > 0 && j.daily?.completedOn !== date).sort(byTime).map(job => {
    const lines = (plan.defaults.get(job.key) ?? []).map(({vehicle,qty}) => suggested(job,vehicle,qty));
    const views = lines.map(l => lineView(l,job,settings));
    const time = jobTime(job);
    const reason = allocations.some(a => a.job === job.key) ? 'partial' :
      !time || job.needsTime || flightLegs(job).some(l=>l.review || (l.check && staleCheck(l.check,board.now))) ||
        isNoFlight(job.flight ?? '') || !['BA','NA'].includes(job.port ?? '') ||
        lines.some(l => oddTime(job,l)) ? 'check' :
      !overnight(job) && date + 'T' + time < now ? 'past' :
      plan.pairs.some(p => p.back.job.key === job.key && p.out.booking) ? 'return' :
      views.some((v,i)=>v.price == null || (lines[i].nida && !v.nidaRate)) ? 'price' : undefined;
    return { job, lines, reason, amount: views.reduce((n,v) => n + v.amount + v.nidaAmount,0),
      review: reviewKey(job,allocations,settings) };
  });
}

/** A tour stays live as its headcount changes unless it really is divided between vehicles. */
export function splitTours(job: Job, picked: Record<string, number>) {
  const parts = [0,1].map(() => ({ tours: [] as string[], split: {} as Record<string,number>, count: 0 }));
  for (const t of job.tours) {
    const n = picked[t.code] ?? 0;
    if (!Number.isSafeInteger(n) || n < 0 || n > t.pax) return;
    for (const [i,pax] of [n, t.pax - n].entries()) if (pax) {
      parts[i].tours.push(t.code);
      if (pax !== t.pax) parts[i].split[t.code] = pax;
      parts[i].count += pax;
    }
  }
  if (parts.every(p=>p.count>0) && parts[0].count + parts[1].count === job.pax) return parts;
}

// Never replace a custom fare, a billed line, a return, or an incomplete multi-vehicle assignment.
export function canSplit(job: Job, lines: Allocation[]) {
  if (job.section !== 'airport' || job.pax < 2 || job.cancelled || job.needsTime || !job.time || !job.tours.length ||
    new Set(job.tours.map(t=>t.code)).size !== job.tours.length || lines.length > 2) return false;
  if (lines.some(a=>a.driver !== 'ammar' || a.voucher || a.nidaVoucher || a.amirVoucher || a.bill || a.accountExclusion ||
    a.returnQty || a.price != null || a.nidaRate != null || a.program !== job.program || (job.type === 'departure' && !a.noReturn))) return false;
  if (!lines.length) return true;
  if (lines.length === 1 && !lines[0].tours?.length) return lines[0].autoLoad || lines[0].pax == null || lines[0].pax === job.pax;
  return lines.every(a=>a.tours?.length && a.pax == null) &&
    job.tours.every(t=>lines.reduce((n,a)=>n+(a.tours!.includes(t.code) ? a.split?.[t.code] ?? t.pax : 0),0) === t.pax);
}
