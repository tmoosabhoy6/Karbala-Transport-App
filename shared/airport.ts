import { airportVehicle, LUGGAGE, listPrice, type VehicleId } from './catalog.ts';
import { remainingSeats } from './daily.ts';
import type { Job, Allocation, Settings } from './types.ts';

// Estimated road times from Karbala. Flight lead times also include check-in.
const driveMinutes = { BA: 150, NA: 90 };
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
  if (rest) add(lines, airportVehicle(rest), 1);
  return lines;
}

function add(lines: VehicleCount[], vehicle: VehicleId, qty: number) {
  const line = lines.find(l => l.vehicle === vehicle);
  if (line) line.qty += qty;
  else lines.push({vehicle,qty});
}

function leg(job: Job, count: VehicleCount, booking?: Allocation): Leg {
  const time = job.daily?.pickup || booking?.time || job.time || '';
  const drive = job.type === 'departure' && (job.port === 'BA' || job.port === 'NA') ? driveMinutes[job.port] : 0;
  const at = Date.parse(`${job.date}T${time}:00Z`) / 60000 + drive;
  return {job, at, time, vehicle:count.vehicle, qty:count.qty, booking};
}

// A saved leg fixes the vehicle. Two drafts can share the larger of their two vehicles.
function compatible(out: Leg, back: Leg) {
  if (!out.qty || out.job.port !== back.job.port || !(back.at >= out.at && back.at-out.at <= maxWait)) return false;
  if ((out.booking?.driver ?? 'ammar') !== (back.booking?.driver ?? 'ammar')) return false;
  if (out.vehicle === back.vehicle) return true;
  if (out.booking && back.booking) return false;
  if (out.booking) return LUGGAGE[out.vehicle] >= LUGGAGE[back.vehicle];
  if (back.booking) return LUGGAGE[back.vehicle] >= LUGGAGE[out.vehicle];
  return true;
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
    if (j.type !== 'arrival' && j.type !== 'departure') continue;
    const mine = byJob.get(j.key) ?? [];
    for (const a of mine) if (!a.noReturn) legs.push(leg(j,a,a));
    if (suggest) {
      defaults.set(j.key,[]);
      for (const line of fleet(remainingSeats(j,mine))) legs.push(leg(j,line));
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
      // For equal drop times, avoid putting a small group on a bus while a car is free.
      const gap = (out: Leg) => Math.abs(LUGGAGE[out.vehicle] - LUGGAGE[back.vehicle]);
      candidates.sort((a,b) => a.at-b.at || gap(a)-gap(b));
      for (const out of candidates) {
        if (!back.qty) break;
        const vehicle = out.booking ? out.vehicle : back.booking ? back.vehicle :
          LUGGAGE[out.vehicle] >= LUGGAGE[back.vehicle] ? out.vehicle : back.vehicle;
        const qty = Math.min(out.qty,back.qty);
        out.qty -= qty;
        back.qty -= qty;
        pairs.push({out,back,vehicle,qty,wait:back.at-out.at});
        // مرجع is planned from the departure: an arrival is always suggested its own vehicle
        if (!out.booking) add(defaults.get(out.job.key)!, vehicle,qty);
        if (!back.booking) add(defaults.get(back.job.key)!, back.vehicle,qty);
      }
    }
  }
  for (const l of legs) if (!l.booking && l.qty) add(defaults.get(l.job.key)!,l.vehicle,l.qty);
  return {defaults,pairs};
}

export const returnProgram = (j: Job) => j.port === 'BA' ? 'baghdadReturn' : 'najafReturn';

// Both legs must use automatic list pricing. Leave legacy bookings and overrides intact.
export function returnQuantities(jobs: Job[], lines: Allocation[], settings: Settings) {
  const counts = new Map<string,number>();
  const automatic = (l: Leg) => l.booking?.returnFare && l.booking.driver === 'ammar'
    && l.booking.price == null && l.booking.program === l.job.program
    && listPrice(settings.prices,'ammar',l.job.program,l.vehicle) != null;
  for (const {out,back,vehicle,qty} of airportPlan(jobs,lines,false).pairs) {
    if (!automatic(out) || !automatic(back) || !listPrice(settings.prices,'ammar',returnProgram(out.job),vehicle)) continue;
    for (const leg of [out,back]) {
      const id = leg.booking!.id;
      counts.set(id,(counts.get(id) ?? 0) + qty);
    }
  }
  return counts;
}
