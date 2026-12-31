/**
 * The Karbala Daily Barnamaj logic (from the Barnamaj Transformer), applied to live NKERP rows:
 * group names, flight consolidation, conflicting times, departure out timing and Karbala → Najaf sub-venue totals.
 * Changes from the Transformer, as the desk asked: departures leave at the hours in leadHours,
 * Safwan is handled externally, and a departure sits on the day it leaves Karbala.
 */
import { airportVehicle, AMIR, AMMAR_PRICES, NIDA, isBigVehicle, listPrice, type ProgramId, type VehicleId } from './catalog.ts';
import type { Allocation, BookedFlights, Job, JobType, KrbDay, Port, Settings, TourRow } from './types.ts';
import type { DailyFields } from './daily.ts';
import type { SelectedFlight } from './flights.ts';

export const DEFAULT_SETTINGS: Settings = { prices: AMMAR_PRICES, nida: NIDA, amir: AMIR, daysAhead: 10 };

/* ---------------- group names (Barnamaj rule 1, deterministic version) ---------------- */

export function groupName(rawName: string): string {
  const cleaned = (rawName || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Unknown';
  const fh = /^(?:fa[iy]z[\s-]*e[\s-]*husa[iy]n[iy]|fh)\b/i;
  if (fh.test(cleaned)) {
    const location = cleaned.replace(fh, '')
      .replace(/\b(international|trust|travels|travel|tours|tour|llc|ltd|inc|pvt|co|and|&)\b/gi, '')
      .replace(/\s+/g, ' ').trim().toUpperCase();
    return location ? `FH ${location}` : 'FH';
  }
  const words = cleaned.split(' ');
  if (words[0].toLowerCase() === 'al' && words.length >= 2) {
    return `Al ${words[1].charAt(0).toUpperCase()}${words[1].slice(1).toLowerCase()}`;
  }
  const first = words[0];
  if (first.length <= 3 && first === first.toUpperCase()) return first;
  return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
}

export const tourCode = (ref: string) => (ref.match(/(\d+)\s*$/)?.[1] ?? ref).trim();

export function portOf(place: string): Port {
  if (/baghdad/i.test(place)) return 'BA';
  if (/najaf/i.test(place)) return 'NA';
  if (/saff?w?an|saffron/i.test(place)) return 'SF';
  return 'OT';
}

export const normFlight = (f: string) => (f || 'NA').replace(/\s+/g, ' ').trim().toUpperCase() || 'NA';
export const isNoFlight = (f: string) => normFlight(f) === 'NA' || /^NA\b/.test(normFlight(f));

/* ---------------- time helpers ---------------- */

const DAY = 86_400_000;
export const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);

/** Move a local date + "HH:MM" by minutes; returns the new date and time. */
export function shift(date: string, time: string, minutes: number) {
  const t = Date.parse(`${date}T${time}:00Z`) + minutes * 60_000;
  const iso = new Date(t).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

/** "16:05" → "04:05 PM" (the Barnamaj clock format). */
export function ampm(time?: string) {
  if (!time || !/^\d\d:\d\d/.test(time)) return '';
  let h = Number(time.slice(0, 2));
  const p = h >= 12 ? 'PM' : 'AM';
  h %= 12; if (h === 0) h = 12;
  return `${String(h).padStart(2, '0')}:${time.slice(3, 5)} ${p}`;
}

/** Accepts "4:05 pm", "16:05", "0405", "4.05pm" → "16:05", or null. */
export function parseClock(input: string): string | null {
  const s = (input || '').trim().toLowerCase().replace(/\./g, ':');
  let m = s.match(/^(\d{1,2})(?::?(\d{2}))?\s*(a|p)\.?m?\.?$/);
  if (m) {
    let h = Number(m[1]); const min = Number(m[2] ?? 0);
    if (h < 1 || h > 12 || min > 59) return null;
    if (h === 12) h = 0;
    if (m[3] === 'p') h += 12;
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }
  m = s.match(/^(\d{1,2}):?(\d{2})$/);
  if (m) {
    const h = Number(m[1]), min = Number(m[2]);
    if (h > 23 || min > 59) return null;
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }
  return null;
}

/** Hours before the flight that a departure leaves Karbala: Baghdad 6, Najaf 4. Earlier flights keep the hours they were
 *  worked with: 7 and 5 before 28/12/2026, then 4.5 for Najaf until 30/12/2026. */
export const leadHours = (port: Port, flightDate: string) =>
  port === 'BA' ? (flightDate >= '2026-12-28' ? 6 : 7)
    : port === 'NA' ? (flightDate >= '2026-12-31' ? 4 : flightDate >= '2026-12-28' ? 4.5 : 5) : 0;

/* ---------------- routes and defaults ---------------- */

export const ROUTE: Record<string, string> = {
  'arrival:BA': 'K-BA-K', 'arrival:NA': 'K-NA-K', 'arrival:SF': 'K-SF-K', 'arrival:OT': 'K',
  'departure:BA': 'K-BA', 'departure:NA': 'K-NA', 'departure:SF': 'K-SF', 'departure:OT': 'K',
  kn: 'K-N', atrafK: 'K', atrafB: 'BAGHDAD', musayyab: 'MUSAYYAB', private: '',
};

export function defaultProgram(type: JobType, port?: Port): ProgramId {
  if (type === 'arrival' || type === 'departure') return port === 'BA' ? 'baghdadAirport' : port === 'SF' ? 'safwan' : 'najafDrop';
  if (type === 'kn') return 'najafCity';
  if (type === 'atrafK') return 'atraf';
  if (type === 'atrafB') return 'baghdadProgram';
  if (type === 'musayyab') return 'musayyab';
  return 'internal';
}

/** Only a starting point for the form: vehicles are always chosen by hand. */
export function defaultVehicle(type: JobType, pax: number): VehicleId {
  if (type === 'arrival' || type === 'departure') return airportVehicle(pax);
  if (type === 'atrafB') return 'bus';
  if (type === 'atrafK' || type === 'kn' || type === 'musayyab') return 'coaster';
  if (pax > 28) return 'bus';
  if (pax > 14) return 'coaster';
  if (pax > 6) return 'hiace';
  return 'carnival';
}

/** Nida is on by default for buses and coasters on Baghdad airport runs (as in the accounts workbook). */
export const defaultNida = (job: Pick<Job, 'port' | 'type'> | undefined, v: string) =>
  Boolean(job && (job.type === 'arrival' || job.type === 'departure') && job.port === 'BA' && isBigVehicle(v));

/* ---------------- consolidation into jobs ---------------- */

export interface Lists {
  arrival: TourRow[];
  departure: TourRow[];
  transfer: (TourRow & { from: string; to: string })[];
}

const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))];

// NKERP returns the same tours in different orders between syncs.
const byTour = (a: TourRow, b: TourRow) => a.time.localeCompare(b.time) || a.group.localeCompare(b.group)
  || a.code.localeCompare(b.code) || a.tourId - b.tourId || a.pax - b.pax;

function consolidate(kind: 'arrival' | 'departure', rows: TourRow[], times: Record<string, string>, allocs: Allocation[], today: string, selected: Record<string, SelectedFlight>): Job[] {
  const map = new Map<string, TourRow[]>();
  for (const r of rows) { // Barnamaj keeps every airport row, whatever NKERP's Transport flag says
    if (r.port === 'SF') continue;
    const base = `${kind}|${r.date}|${r.port}|${normFlight(r.flight)}`;
    // A missing flight number is not a shared flight. Retain existing booked keys.
    const k = isNoFlight(r.flight) && !times[base] && !allocs.some(a=>a.job===base)
      ? `${base}|${r.time}|${r.code}` : base;
    (map.get(k) ?? map.set(k, []).get(k)!).push(r);
  }
  const jobs: Job[] = [];
  for (const [key, tours] of map) {
    tours.sort(byTour);
    const { date, port } = tours[0];
    const flight = normFlight(tours[0].flight);
    const distinct = uniq(tours.map((t) => t.time));
    const live = selected[key], flightDate = live?.day || date;
    const typed = !live && times[key];
    const noFlight = isNoFlight(flight);
    const desk = times[key] || (distinct.length === 1 ? distinct[0] : undefined);
    const flightTime = live?.time || desk;
    const needsTime = !flightTime && !noFlight;
    const pax = tours.reduce((s, t) => s + t.pax, 0);
    const type: JobType = kind;
    const job: Job = {
      key, type, section: 'airport', date, groups: uniq(tours.map((t) => t.group)).join('/'),
      codes: uniq(tours.map((t) => t.code)).join('/'), pax, tours, route: ROUTE[`${kind}:${port}`],
      program: defaultProgram(type, port), vehicle: defaultVehicle(type, pax), port, flight,
      flightDate, flightTime: flightTime ?? (noFlight ? distinct[0] : undefined),
      nkerpTimes: distinct.length > 1 ? distinct : undefined, needsTime, timeTyped: Boolean(typed), source: 'NKERP',
    };
    if (live?.dispatched) Object.assign(job, live.dispatched);
    else if (kind === 'arrival') { job.date = flightDate; job.time = job.flightTime; }
    else {
      // Vehicles leave hours before the flight, so an early flight belongs to the evening before. While NKERP's times
      // disagree the hour stays open, and the departure waits on the first day it could still leave.
      const leaves = (job.flightTime ? [job.flightTime] : distinct).map((t) => shift(flightDate, t, -leadHours(port, date) * 60));
      const out = leaves.find((x) => x.date >= today) ?? leaves.at(-1);
      if (out) job.date = out.date;
      if (out && job.flightTime) job.time = out.time;
    }
    jobs.push(job);
  }
  return jobs;
}

function subvenue(rows: Lists['transfer']): Job[] {
  const map = new Map<string, Lists['transfer']>();
  for (const r of rows) {
    if (!r.transport || r.pax <= 0) continue;
    // only Karbala → Najaf: Najaf → Karbala is not part of this app
    if (!(/KARBALA/i.test(r.from) && /NAJAF/i.test(r.to))) continue;
    const dir = 'kn';
    const k = `${dir}|${r.date}`;
    (map.get(k) ?? map.set(k, []).get(k)!).push(r);
  }
  return [...map].map(([key, tours]) => {
    tours.sort(byTour);
    const type = key.split('|')[0] as JobType;
    const pax = tours.reduce((s, t) => s + t.pax, 0);
    const time = uniq(tours.map((t) => t.time)).sort()[0];
    return {
      key, type, section: 'subvenue', date: tours[0].date, time, groups: uniq(tours.map((t) => t.group)).join('/'),
      codes: uniq(tours.map((t) => t.code)).join('/'), pax, tours, route: ROUTE[type], program: defaultProgram(type),
      vehicle: defaultVehicle(type, pax), source: 'NKERP',
    } satisfies Job;
  });
}

function atraf(krb: Record<string, KrbDay>): Job[] {
  const out: Job[] = [];
  for (const d of Object.values(krb)) {
    for (const [type, pax, list] of [['atrafK', d.atraf, d.atrafTours], ['atrafB', d.baghdad, d.baghdadTours]] as const) {
      if (!pax && !list.length) continue;
      const tours: TourRow[] = list.map((t) => ({
        tourId: 0, code: t.code, ref: t.code, office: t.group, group: t.group, leader: t.leader, pax: t.pax,
        date: d.date, time: '', flight: '', port: 'OT', transport: true,
      }));
      out.push({
        key: `${type}|${d.date}`, type, section: 'atraf', date: d.date, groups: type === 'atrafK' ? 'KARBALA ATRAF' : 'BAGHDAD ATRAF',
        codes: uniq(tours.map((t) => t.code)).join('/'), pax, tours, route: ROUTE[type], program: defaultProgram(type),
        vehicle: defaultVehicle(type, pax), source: 'KRB - 25',
      });
    }
  }
  return out;
}

/** Jobs that exist only because the desk typed them: Musayyab and private bookings. */
function manual(allocs: Allocation[]): Job[] {
  const out = new Map<string, Job>();
  for (const a of allocs) {
    const type = a.job.split('|')[0] as JobType;
    if (type !== 'musayyab' && type !== 'private') continue;
    const j = out.get(a.job) ?? {
      key: a.job, type, section: type === 'musayyab' ? 'atraf' : 'private', date: a.date, time: a.time,
      groups: type === 'musayyab' ? 'MUSAYYAB' : (a.group || 'Private'), codes: a.tourText || '', pax: 0, tours: [],
      route: type === 'musayyab' ? ROUTE.musayyab : (a.route || ''), program: a.program, vehicle: a.vehicle, source: 'typed',
    } satisfies Job;
    j.pax += a.pax ?? 0;
    out.set(a.job, j);
  }
  return [...out.values()];
}

export function buildJobs(lists: Lists, krb: Record<string, KrbDay>, times: Record<string, string>, allocs: Allocation[], from: string, to: string, today = '',
  online: Record<string, SelectedFlight> = {}, daily: Record<string, DailyFields> = {}): Job[] {
  // Resolve every leg before computing dispatch dates, shared pickups and return trips.
  const selected = { ...online };
  const booked = new Map<string, BookedFlights>();
  for (const a of allocs) if (a.bookedFlights) {
    booked.set(a.job, a.bookedFlights);
    Object.assign(selected, a.bookedFlights);
  }
  for (const key in daily) if (daily[key].fixedFlight) delete selected[key];
  const all = [
    ...consolidate('arrival', lists.arrival, times, allocs, today, selected),
    ...consolidate('departure', lists.departure, times, allocs, today, selected),
    ...subvenue(lists.transfer),
    ...atraf(krb),
    ...manual(allocs),
  ];
  for (const j of all) if (booked.has(j.key)) j.bookedFlights = booked.get(j.key);
  const keep = all.filter((j) => j.date >= from && j.date <= to);
  return keep.sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '99').localeCompare(b.time ?? '99') || a.key.localeCompare(b.key));
}

/* ---------------- a booked line, worked out ---------------- */

export interface LineView {
  groups: string;
  codes: string;
  pax: number;
  route: string;
  time?: string;
  price: number | null;
  listed: boolean;       // the price came from Haji Ammar's list
  amount: number;
  nidaRate: number;
  nidaAmount: number;
  amirRate: number;      // مع زيارة الامير, USD per vehicle
  amirAmount: number;    // USD
}

/** Pax of these tours on a booked line: a divided tour counts only the people riding in this vehicle. */
export const carried = (a: Pick<Allocation, 'split'>, tours: TourRow[]) => tours.reduce((n, t) => n + (a.split?.[t.code] ?? t.pax), 0);

export function lineView(a: Allocation, job: Job | undefined, s: Settings): LineView {
  let groups = a.snap?.groups ?? a.group ?? '', codes = a.snap?.codes ?? a.tourText ?? '', pax = a.snap?.pax ?? 0;
  let route = a.route || a.snap?.route || '', time = a.time ?? a.snap?.time;
  if (job) {
    const picked = a.tours?.length ? job.tours.filter((t) => a.tours!.includes(t.code)) : job.tours;
    if (job.section === 'atraf' || job.type === 'private') { groups = job.type === 'private' ? (a.group || job.groups) : job.groups; codes = job.type === 'private' ? (a.tourText ?? '') : a.tours?.length ? uniq(picked.map((t) => t.code)).join('/') : ''; }
    else { groups = uniq(picked.map((t) => t.group)).join('/'); codes = uniq(picked.map((t) => t.code)).join('/'); }
    pax = a.tours?.length ? carried(a, picked) : job.pax;
    route = a.route || (job.type === 'kn' && a.program === 'najafCityReturn' && a.vehicle.startsWith('coaster') ? 'K-N-K' : job.route);
    time = a.time || job.daily?.pickup || job.time; // a vehicle's own time, else the one typed for the whole flight
  }
  if (a.pax != null) pax = a.pax;
  const listed = a.price == null ? listPrice(s.prices, a.driver, a.program, a.vehicle, a.date) : null;
  let price = a.driver === 'faiz' ? 0 : a.price ?? listed;
  let amount = (price ?? 0) * a.qty;
  if (a.returnQty && listed != null) {
    const [type,,port] = a.job.split('|');
    const roundTrip = listPrice(s.prices,a.driver,port === 'BA' ? 'baghdadReturn' : 'najafReturn',a.vehicle,a.date);
    if (roundTrip != null) {
      amount = listed * (a.qty - a.returnQty) + (type === 'departure' ? roundTrip * a.returnQty : 0);
      price = amount / a.qty; // blended unit price for a partially matched quantity
    }
  }
  const nidaRate = a.nidaRate ?? s.nida[a.vehicle] ?? 0;
  const amirRate = a.amirRate ?? s.amir?.[a.vehicle] ?? 0;
  return {
    groups, codes, pax, route, time, price, listed: listed != null, amount,
    nidaRate, nidaAmount: a.driver !== 'faiz' && a.nida ? nidaRate * a.qty : 0,
    amirRate, amirAmount: a.driver !== 'faiz' && a.amir ? amirRate * a.qty : 0,
  };
}

/** Vehicles booked against a job and how many seats they bring (to show what is still open). */
export function coverage(job: Job, allocs: Allocation[]) {
  const mine = allocs.filter((a) => a.job === job.key);
  const vehicles = mine.reduce((s, a) => s + a.qty, 0);
  return { mine, vehicles, booked: vehicles > 0 };
}
