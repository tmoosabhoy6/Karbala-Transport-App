import type { Lists } from '../shared/barnamaj.ts';
import { dispatchPax, grounded } from '../shared/daily.ts';
import type { Job, NkerpDay, TourRow, TourSplit } from '../shared/types.ts';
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
 * Put a split tour's passengers on the flights they really take. A split applies only while NKERP still
 * holds the exact row it replaced, so a correction made in NKERP takes over without counting anyone twice.
 */
export function splitTours(lists: Record<string, ListCache>, splits: TourSplit[]) {
  const out = { ...lists };
  const departures = (date: string) => out[`${date}/departure`]?.rows.departure;
  const set = (date: string, departure: TourRow[]) => {
    out[`${date}/departure`] = { ...out[`${date}/departure`], rows: { departure } };
  };
  for (const { code, was, legs } of splits) {
    const row = departures(was.date)?.find(r => r.code === code && r.flight === was.flight && r.pax === was.pax);
    if (!row || pax(legs) !== row.pax || legs.some(l => !departures(l.date))) continue;
    set(was.date, departures(was.date)!.filter(r => r !== row));
    for (const leg of legs) set(leg.date, [...departures(leg.date)!, { ...row, ...leg }]);
  }
  return out;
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
      let safwan = 0, inbound = 0, inboundTransport = 0, noTransport = 0, dispatchedEarlier = 0, cancelled = 0;
      for (const row of rows) {
        const job = assigned.get(row);
        if ('from' in row && row.from.toUpperCase() === 'NAJAF') {
          inbound += row.pax;
          if (row.transport) inboundTransport += row.pax;
        }
        else if (list === 'transfer' && !row.transport) noTransport += row.pax;
        else if (row.port === 'SF') safwan += row.pax;
        else {
          if (job?.type !== type || (job.date !== date && !(list === 'departure' && job.date < date))) {
            throw new NkerpError(`Missing or misplaced ${list} on ${date}`);
          }
          if (job.cancelled) cancelled += row.pax;
          else if (job.date < date) dispatchedEarlier += row.pax;
          continue;
        }
        if (job) throw new NkerpError(`Unexpected dispatch for ${date} ${list}`);
      }
      const laterFlights = list === 'departure' ? pax(today.filter(j => !j.cancelled).flatMap(j => j.tours).filter(r => r.date > date)) : 0;
      const total = pax(rows);
      if (total - safwan - inbound - noTransport - dispatchedEarlier - cancelled + laterFlights !== dispatch) {
        throw new NkerpError(`Dispatch mismatch for ${date} ${list}`);
      }
      day[list] = list === 'transfer' ? { pax: total, dispatch, inbound, inboundTransport, noTransport }
        : { pax: total, dispatch, safwan, dispatchedEarlier, laterFlights, cancelled };
    }
  }
  return totals;
}
