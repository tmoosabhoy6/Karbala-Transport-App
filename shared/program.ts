import { addDays, normFlight } from './barnamaj.ts';
import { grounded, jobTime, overnight } from './daily.ts';
import type { Allocation, BoardState, Job, KrbDay, MoveType, Port, TourRow } from './types.ts';

/** The steps of a tour's stay, in the order they happen when two fall on one day. */
const ORDER = ['arrival', 'nk', 'pehli', 'atrafK', 'atrafB', 'wada', 'kn', 'departure'] as const;
export type StepType = typeof ORDER[number];

/** A tour on a flight or a sub-venue run, as /api/tours answers. Transfers say where they start. */
export type FoundTour = TourRow & { type: MoveType; from?: string };
/** A tour under one day's Pehli, Atraf, Baghdad or Wadaa on KRB - 25. */
export interface ZiyaratRow { type: StepType; date: string; code: string; group: string; leader: string; pax: number }

export interface Step {
  type: StepType;
  date: string;   // the flight's own day for arrivals and departures
  time: string;   // '' when the source has none
  flight?: string;
  port?: Port;
  pax: number;
  group: string;
  leader: string;
  transport: boolean;
  cancelled: boolean;
  job?: Job;      // when the step is on the board
  lines: Allocation[]; // the vehicles this tour rides in
  leaves?: { date: string; time: string }; // departures: when the vehicles leave Karbala
}

export const ziyarats = (krb: Record<string, KrbDay>, codes: string[]): ZiyaratRow[] => Object.values(krb).flatMap(d =>
  ([['pehli', d.pehliTours], ['atrafK', d.atrafTours], ['atrafB', d.baghdadTours], ['wada', d.wadaTours]] as const)
    .flatMap(([type, tours]) => (tours ?? []).filter(t => codes.includes(t.code)).map(t => ({ ...t, type, date: d.date }))));

/** Everything one tour does in Karbala, in date order, with the vehicles booked for it. */
export function tourProgram(code: string, tours: FoundTour[], ziyarat: ZiyaratRow[], b: Pick<BoardState, 'jobs' | 'allocations' | 'times'>): Step[] {
  const rows = [
    ...tours.map(r => ({ ...r, type: r.type !== 'transfer' ? r.type : r.from === 'NAJAF' ? 'nk' as const : 'kn' as const })),
    ...ziyarat.map(r => ({ ...r, time: '', flight: '', port: undefined, transport: true })),
  ].filter(r => r.code === code);
  return rows.map((r): Step => {
    const { type, date, port, pax, group, leader, transport } = r;
    const job = b.jobs.find(j => j.type === type && j.tours.some(x => x.code === code && x.date === date && x.flight === r.flight && x.time === r.time));
    const air = type === 'arrival' || type === 'departure';
    const key = `${type}|${date}|${port}|${normFlight(r.flight)}`;
    const index = job && [job.key, ...job.daily?.joined ?? []].indexOf(key);
    const live = job && index != null && index >= 0 && job.checks?.[key];
    const lines = job ? b.allocations.filter(a => a.job === job.key && (!a.tours?.length || a.tours.includes(code))) : [];
    const out = type === 'departure' && job && (lines.find(a => a.time)?.time || jobTime(job));
    return {
      type, date: live ? job.flightDays?.[index] ?? job.flightDate ?? date : date, pax, group, leader, transport, job,
      ...(air && { flight: r.flight, port }),
      time: (live ? job.flightTimes?.[index] ?? job.flightTime : air ? b.times[key] : job?.daily?.pickup) || r.time,
      cancelled: job ? Boolean(job.cancelled) : type === 'arrival' && grounded({ type, date, port, flight: r.flight }),
      lines,
      ...(out && { leaves: { date: overnight(job, out) ? addDays(job.date, 1) : job.date, time: out } }),
    };
  }).sort((x, y) => x.date.localeCompare(y.date) || ORDER.indexOf(x.type) - ORDER.indexOf(y.type) || x.time.localeCompare(y.time));
}
