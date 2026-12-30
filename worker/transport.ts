import type { Lists } from '../shared/barnamaj.ts';
import { dispatchPax, grounded } from '../shared/daily.ts';
import type { DeskFlight, Job, MoveType, NkerpDay, TourRow, TourSplit } from '../shared/types.ts';
import { LIST_NAMES, NkerpError, rowsFromList, type ListName, type Nkerp } from './nkerp.ts';

export interface ListCache { rows: Partial<Lists>; at: number; error?: string }
const pax = (rows: { pax: number }[]) => rows.reduce((sum, row) => sum + row.pax, 0);

export async function readList(client: Pick<Nkerp, 'list'>, list: ListName, date: string, previous?: ListCache): Promise<ListCache> {
  const read = async () => rowsFromList(list, date, await client.list(list, date));
  const rows = await read();
  const old = previous?.rows[list] ?? [], current = rows[list]!;
  // Empty days and cancellations are real. Confirm a drop before replacing a good list.
  if (current.length < old.length || pax(current) < pax(old)) {
    const signature = (entries: TourRow[]) => entries.map(r => JSON.stringify(r)).sort().join('\n');
    if (signature(current) !== signature((await read())[list]!)) {
      throw new NkerpError(`Inconsistent ${list} reads for ${date}`);
    }
  }
  return { rows, at: Date.now() };
}

/**
 * Put tours on the flights they really take. A move applies only while NKERP still holds the exact row it replaced,
 * and an added tour only until NKERP has it, so a correction made in NKERP takes over without counting anyone twice.
 * Moves run in order: a later one can start from where an earlier one put the tour. A sub-venue run moved to another day needs vehicles there.
 */
export function splitTours(lists: Record<string, ListCache>, splits: TourSplit[]) {
  const out = { ...lists };
  for (const { code, type = 'departure', was, group = '', legs } of splits) {
    const rows = (date: string) => out[`${date}/${type}`]?.rows[type];
    const set = (date: string, next: TourRow[]) => { out[`${date}/${type}`] = { ...out[`${date}/${type}`], rows: { [type]: next } }; };
    const row = was ? rows(was.date)?.find(r => r.code === code && r.flight === was.flight && r.pax === was.pax && outbound(r))
      : inNkerp(lists, type, code) ? undefined
      : { tourId: 0, code, ref: code, office: group, group, leader: '', transport: true, ...(type === 'transfer' && { from: 'KARBALA', to: 'NAJAF' }) };
    if (!row || (was && pax(legs) !== was.pax) || legs.some(l => !rows(l.date))) continue;
    if (was) set(was.date, rows(was.date)!.filter(r => r !== row));
    for (const leg of legs) set(leg.date, [...rows(leg.date)!, { ...row, ...leg, transport: row.transport || leg.date !== was?.date, moved: was }]);
  }
  return out;
}

/** The transfer list also holds the way back from Najaf, which is not part of this app. */
const outbound = (r: TourRow) => !('from' in r) || r.from === 'KARBALA';

const inNkerp = (lists: Record<string, ListCache>, type: MoveType, code: string) =>
  Object.values(lists).flatMap((l): TourRow[] => l.rows[type] ?? []).find(r => r.code === code && outbound(r));

const squash = (flight: string) => flight.replace(/\s/g, '');
const sameMove = (a: TourSplit, b: Pick<TourSplit, 'code' | 'type' | 'was'>) => a.code === b.code
  && (a.type ?? 'departure') === (b.type ?? 'departure')
  && a.was?.date === b.was?.date && a.was?.flight === b.was?.flight && a.was?.pax === b.was?.pax;

/** Take one move back: the tour returns to the flight it was on before. */
export const undoMove = (splits: TourSplit[], move: Pick<TourSplit, 'code' | 'type' | 'was'>) => splits.filter(s => !sameMove(s, move));

/** The desk's moves with one more flight: each tour comes off the flight it was on, or is added when NKERP does not have it. */
export function addFlight(lists: Record<string, ListCache>, splits: TourSplit[], { type, date, time, port, tours, ...f }: DeskFlight): TourSplit[] {
  const there = splitTours(lists, splits)[`${date}/${type}`]?.rows[type];
  if (!there) throw new Error(`${date} is outside the days on the board`);
  // Written the way the tours already on it have it, so they stay one flight.
  const flight = there.find(r => r.port === port && squash(r.flight) === squash(f.flight))?.flight ?? f.flight.replace(/^([A-Z0-9]{2})(?=\d)/, '$1 ');
  for (const { code, pax: n, was, group } of tours) {
    const move: TourSplit = { code, type, was: null, group, legs: [{ date, time, flight, pax: n, port }] };
    if (was) {
      const row = splitTours(lists, splits)[`${was.date}/${type}`]?.rows[type]?.find(r => r.code === code && r.flight === was.flight && r.pax === was.pax && outbound(r));
      if (!row || n > row.pax) throw new Error(`Tour ${code} changed. Look it up again.`);
      if (row.date === date && row.flight === flight && row.port === port) throw new Error(`Tour ${code} is already on ${type === 'transfer' ? date : flight}`);
      move.was = { date: row.date, flight: row.flight, pax: row.pax };
      if (n < row.pax) move.legs.push({ date: row.date, time: row.time, flight: row.flight, pax: row.pax - n, port: row.port });
    } else {
      const row = inNkerp(lists, type, code);
      if (row) throw new Error(`Tour ${code} is in NKERP on ${row.flight} ${row.date}. Look it up again.`);
    }
    splits = [...undoMove(splits, move), move];
  }
  return splits;
}

/** What NKERP changed on these days since the last read, for the desk's activity list: new, gone, more or fewer pax, another time. */
export function listChanges(before: Record<string, ListCache>, after: Record<string, ListCache>, days: string[]) {
  const out: string[] = [];
  for (const date of days) for (const list of ['arrival', 'departure'] as const) {
    const key = `${date}/${list}`, was = before[key]?.rows[list], now = after[key]?.rows[list];
    if (!was || !now) continue; // a first read is not a change
    const left = [...was];
    const name = (r: TourRow) => `${r.code} ${r.group} (${list} ${r.flight} ${date.slice(8)}/${date.slice(5, 7)}`;
    for (const r of now) {
      if (grounded({ ...r, type: list })) continue;
      const i = left.findIndex(o => o.code === r.code && o.flight === r.flight);
      const [o] = i < 0 ? [] : left.splice(i, 1);
      if (!o) out.push(`New in NKERP: ${name(r)}, ${r.pax} pax)`);
      else if (o.pax !== r.pax || o.time !== r.time) out.push(`Changed in NKERP: ${name(r)})${o.pax === r.pax ? '' : ` ${o.pax} → ${r.pax} pax`}${o.time === r.time ? '' : ` ${o.time} → ${r.time}`}`);
    }
    for (const o of left) if (!grounded({ ...o, type: list })) out.push(`Gone from NKERP: ${name(o)}, ${o.pax} pax)`);
  }
  return out;
}

/** Compare each original row with its dispatch, including departures that leave a day early. */
export function reconcile(days: string[], lists: Record<string, ListCache>, jobs: Job[]) {
  const totals: Record<string, NkerpDay> = {};
  const assigned = new Map<TourRow, Job>();
  for (const job of jobs) {
    if (job.source !== 'NKERP') continue;
    if (pax(job.tours) !== job.pax) throw new NkerpError(`Passenger mismatch on ${job.date} ${job.type}`);
    for (const row of job.tours) {
      if (assigned.has(row)) throw new NkerpError(`Repeated ${job.type} on ${row.date}`);
      assigned.set(row, job);
    }
  }
  for (const date of days) {
    const day: NkerpDay = totals[date] = {};
    for (const list of LIST_NAMES) {
      const rows = lists[`${date}/${list}`]?.rows[list];
      if (!rows) continue; // No successful read yet. Never report a missing list as zero.
      const type = list === 'transfer' ? 'kn' : list;
      const today = jobs.filter(j => j.date === date && j.type === type);
      const dispatch = dispatchPax(today);
      let safwan = 0, inbound = 0, inboundTransport = 0, noTransport = 0, dispatchedEarlier = 0, dispatchedLater = 0, cancelled = 0;
      for (const row of rows) {
        const job = assigned.get(row);
        if ('from' in row && row.from.toUpperCase() === 'NAJAF') {
          inbound += row.pax;
          if (row.transport) inboundTransport += row.pax;
        }
        else if (list === 'transfer' && !row.transport) noTransport += row.pax;
        else if (row.port === 'SF') safwan += row.pax;
        else {
          const shifted = job?.flightDate === job?.date && job?.key.split('|')[1] === date && list !== 'transfer';
          if (job?.type !== type || (job.date !== date && !shifted && !(list === 'departure' && job.date < date))) {
            throw new NkerpError(`Missing or misplaced ${list} on ${date}`);
          }
          if (job.cancelled) cancelled += row.pax;
          else if (job.date < date) dispatchedEarlier += row.pax;
          else if (job.date > date) dispatchedLater += row.pax;
          continue;
        }
        if (job) throw new NkerpError(`Unexpected dispatch for ${date} ${list}`);
      }
      const active = today.filter(j => !j.cancelled).flatMap(j => j.tours);
      const laterFlights = pax(active.filter(r => r.date > date)), earlierFlights = pax(active.filter(r => r.date < date));
      const total = pax(rows);
      if (total - safwan - inbound - noTransport - dispatchedEarlier - dispatchedLater - cancelled + laterFlights + earlierFlights !== dispatch) {
        throw new NkerpError(`Dispatch mismatch for ${date} ${list}`);
      }
      day[list] = list === 'transfer' ? { pax: total, dispatch, inbound, inboundTransport, noTransport }
        : { pax: total, dispatch, safwan, dispatchedEarlier, laterFlights, cancelled,
          ...dispatchedLater && { dispatchedLater }, ...earlierFlights && { earlierFlights } };
    }
  }
  return totals;
}
