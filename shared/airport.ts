import { airportVehicle, LUGGAGE, listPrice, type VehicleId } from './catalog.ts';
import { leadHours } from './barnamaj.ts';
import { overnight, remainingSeats } from './daily.ts';
import { flightDays } from './flights.ts';
import type { Job, Allocation, Settings } from './types.ts';

// Estimated road times from Karbala. Flight lead times also include check-in.
const driveMinutes = { BA: 150, NA: 90 };
const DAY = 24 * 60;
const maxWait = 5 * 60;

export interface VehicleCount { vehicle: VehicleId; qty: number }
interface Leg extends VehicleCount {
  job: Job;
  at: number;
  time: string;
  booking?: Allocation;
}
export interface Pair extends VehicleCount {
  out: Leg;
  back: Leg;
  wait: number;
}

export function fleet(pax: number): VehicleCount[] {
  const lines: VehicleCount[] = [];
  const buses = Math.floor(pax / LUGGAGE.bus);
  if (buses) lines.push({vehicle:'bus', qty:buses});
  const rest = pax % LUGGAGE.bus;
  // For 55–63 passengers the desk often orders two buses instead of a bus and a Coaster 28.
  if (buses && rest >= 10) lines[0].qty++;
  else if (rest) lines.push({vehicle:airportVehicle(rest),qty:1});
  return lines;
}

function leg(job: Job, count: VehicleCount, booking?: Allocation): Leg {
  const time = booking?.time || job.daily?.pickup || job.time || '';
  const drive = job.type === 'departure' && (job.port === 'BA' || job.port === 'NA') ? driveMinutes[job.port] : 0;
  const at = Date.parse(`${job.date}T${time}:00Z`) / 60000 + (overnight(job, time) ? DAY : 0) + drive;
  return {job, at, time, vehicle:count.vehicle, qty:count.qty, booking};
}

function compatible(out: Leg, back: Leg) {
  if (!out.qty || out.job.port !== back.job.port || out.vehicle !== back.vehicle) return false;
  // An arrival with no vehicle yet can take whichever supplier is already at the airport.
  if (back.booking && (out.booking?.driver ?? 'ammar') !== back.booking.driver) return false;
  const wait = back.at - out.at;
  if (wait < 0 || wait > maxWait) return false;
  // Keep the full five-hour allowance for booked vehicles, including manual exceptions.
  if (out.booking && back.booking) return !out.booking.noReturn;
  if (out.vehicle === 'taxi') return false;
  // A booked vehicle will be at the airport whatever the hour, so always say so.
  if (out.booking) return true;

  // Desk orders cluster around night and morning runs.
  return wait <= 270 && (out.job.port === 'BA'
    ? out.time >= '21:00' || (out.time >= '04:00' && out.time < '08:00')
    : out.time >= '22:00' || out.time < '11:00');
}

export function airportPlan(jobs: Job[], allocations: Allocation[], suggest = true) {
  const legs: Leg[] = [];
  const defaults = new Map<string, VehicleCount[]>();
  const byJob = new Map<string,Allocation[]>();
  for (const a of allocations) {
    const existing = byJob.get(a.job);
    if (existing) existing.push(a);
    else byJob.set(a.job,[a]);
  }
  for (const j of jobs) {
    if (j.cancelled || (j.type !== 'arrival' && j.type !== 'departure')) continue;
    const mine = byJob.get(j.key) ?? [];
    // New lines start one-way, so that is no refusal: a one-way departure can still be suggested, never confirmed.
    for (const a of mine) if (!a.noReturn || (suggest && j.type === 'departure')) legs.push(leg(j,a,a));
    if (suggest) {
      const lines = fleet(remainingSeats(j,mine));
      defaults.set(j.key,lines);
      for (const line of lines) legs.push(leg(j,line));
    }
  }
  const timed = legs.filter(l => !l.job.needsTime && (l.job.port === 'BA' || l.job.port === 'NA') && Number.isFinite(l.at))
    .sort((a,b) => a.at-b.at || LUGGAGE[b.vehicle]-LUGGAGE[a.vehicle]);
  const departures = timed.filter(l => l.job.type === 'departure');
  const arrivals = timed.filter(l => l.job.type === 'arrival');
  const pairs: Pair[] = [];
  // Reserve confirmed pairs first, then fill open legs in chronological order.
  for (const confirmed of [true,false]) {
    for (const back of arrivals) {
      if (!back.qty || (confirmed && !back.booking)) continue;
      const candidates = departures.filter(out => (Boolean(out.booking && back.booking) === confirmed) && compatible(out,back));
      // Preserve saved pair ordering for accounts. Prefer shorter waits for suggestions.
      if (!confirmed) candidates.sort((a,b) => b.at-a.at);
      for (const out of candidates) {
        if (!back.qty) break;
        const qty = Math.min(out.qty,back.qty);
        out.qty -= qty;
        back.qty -= qty;
        pairs.push({out,back,vehicle:out.vehicle,qty,wait:back.at-out.at});
      }
    }
  }
  return {defaults,pairs};
}

export interface Run { from: number; to: number; drive: number; spare?: number }
/** One airport run in Iraq-clock minutes: when it starts, when it should get there, and how long before the flight that is. */
export function airportRun(job: Job, booking?: Allocation): Run | undefined {
  if (job.needsTime || job.cancelled || (job.port !== 'BA' && job.port !== 'NA')) return;
  const { at, time } = leg(job, { vehicle: job.vehicle, qty: 1 }, booking);
  if (!Number.isFinite(at)) return;
  const drive = driveMinutes[job.port];
  if (job.type === 'arrival') {
    const lands = Date.parse(`${job.date}T${job.time ?? time}:00Z`) / 60000;
    return { from: lands, to: lands + drive, drive };
  }
  const days = flightDays(job);
  const flights = (job.flightTimes ?? [job.flightTime]).map((t, i) => Date.parse(`${days[i]}T${t}:00Z`) / 60000).filter(Number.isFinite);
  return { from: at - drive, to: at, drive, ...flights.length && { spare: Math.min(...flights) - at } };
}

/** A leaving time that cannot be right: too late to check in, or over two hours before the usual time with no Ziyarat al-Amir or note to say why.
 *  On 31/12/2026 a typed 07:00 went out on the order and the image for a 16:05 flight. */
export function oddTime(job: Job | undefined, a: Allocation): 'early' | 'late' | undefined {
  const run = job?.type === 'departure' && !a.note?.trim() ? airportRun(job, a) : undefined;
  if (run?.spare == null) return;
  if (run.spare < 120) return 'late';
  const usual = leadHours(job!.port!, job!.key.split('|')[1]) * 60 - run.drive;
  if (run.spare > usual + 120 && !a.amir) return 'early';
}

/** One day's booked vehicles with such a time. */
export function oddTimes(date: string, jobs: Job[], allocs: Allocation[]) {
  return allocs.filter(a => a.date === date).flatMap(a => {
    const job = jobs.find(j => j.key === a.job), why = oddTime(job, a);
    return why ? [{ a, job: job!, why, time: leg(job!, a, a).time }] : [];
  });
}

export const returnProgram = (j: Job) => j.port === 'BA' ? 'baghdadReturn' : 'najafReturn';

// Both legs must use automatic list pricing. Leave legacy bookings and overrides intact.
export function returnQuantities(jobs: Job[], lines: Allocation[], settings: Settings) {
  const counts = new Map<string,number>();
  const automatic = (l: Leg) => l.booking?.returnFare && l.booking.driver === 'ammar'
    && l.booking.price == null && l.booking.program === l.job.program
    && listPrice(settings.prices,'ammar',l.job.program,l.vehicle,l.job.date) != null;
  for (const {out,back,vehicle,qty} of airportPlan(jobs,lines,false).pairs) {
    if (!automatic(out) || !automatic(back) || !listPrice(settings.prices,'ammar',returnProgram(out.job),vehicle,out.job.date)) continue;
    for (const leg of [out,back]) {
      const id = leg.booking!.id;
      counts.set(id,(counts.get(id) ?? 0) + qty);
    }
  }
  return counts;
}
