import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildJobs, type Lists } from '../shared/barnamaj.ts';
import { dailyJobs } from '../shared/daily.ts';
import { rowsFromList } from './nkerp.ts';
import { readList, reconcile, type ListCache } from './transport.ts';

const date = '2026-12-23', next = '2026-12-24';
const raw = { TourId: 1, TourReferenceNo: 'TEST/1', OfficeName: 'Example', NoOfPax: 4, Transport: true,
  SubVenue: 'KARBALA', ArrivalPort: 'Baghdad Airport', ArrivalTimeWithTimeZone: date + 'T01:00', FlightCode: 'XY 1' };

function plan(lists: Lists) {
  const cache: Record<string, ListCache> = {};
  for (const day of [date, next]) for (const list of ['arrival', 'departure', 'transfer'] as const) {
    cache[day + '/' + list] = { at: 1, rows: { [list]: lists[list].filter(r => r.date === day) } };
  }
  const jobs = dailyJobs(buildJobs(lists, {}, {}, [], date, next), {});
  return { cache, jobs };
}

test('all NKERP arrivals count, including external Safwan groups, without adding bookings', () => {
  const arrival = rowsFromList('arrival', date, [1, 65, 1, 6, 2].map((NoOfPax, i) => ({
    ...raw, TourId: i + 1, TourReferenceNo: 'TEST/' + (i + 1), NoOfPax, Transport: i !== 0,
    FlightCode: i === 0 ? 'XY 1' : 'XY 2', ArrivalPort: i < 3 ? 'Baghdad Airport' : 'Saffan',
  }))).arrival!;
  const { cache, jobs } = plan({ arrival, departure: [], transfer: [] });
  const total = reconcile([date], cache, jobs)[date].arrival!;
  assert.deepEqual([total.pax, total.dispatch, total.safwan], [75, 67, 8]);
  assert.deepEqual(jobs.map(j => j.pax), [1, 66]);
  assert.throws(() => reconcile([date], cache, jobs.slice(1)), /Missing/);
  assert.throws(() => reconcile([date], cache, [...jobs, jobs[0]]), /Repeated/);
  assert.throws(() => reconcile([date], cache, [{ ...jobs[0], pax: 99 }]), /mismatch/);
  assert.equal(reconcile([next], cache, jobs)[next].arrival?.pax, 0);
  assert.equal(reconcile([next], {}, [])[next].arrival, undefined);
});

test('trace overnight dispatches per tour, Safwan departures and both transfer directions', () => {
  const [r] = rowsFromList('arrival', date, [raw]).arrival!;
  const { cache, jobs } = plan({ arrival: [], departure: [
    { ...r, time: '23:50' }, { ...r, date: next, time: '00:05', flight: 'XY 2', pax: 2 },
    { ...r, port: 'SF', pax: 3 },
  ], transfer: [
    { ...r, from: 'KARBALA', to: 'NAJAF' },
    { ...r, from: 'NAJAF', to: 'KARBALA', pax: 10 },
    { ...r, from: 'KARBALA', to: 'NAJAF', transport: false, pax: 8 },
  ] });
  assert.equal(jobs.find(j => j.type === 'departure')?.tours.length, 2);
  const totals = reconcile([date, next], cache, jobs);
  assert.deepEqual(totals[date].departure, { pax: 7, dispatch: 6, safwan: 3, dispatchedEarlier: 0, laterFlights: 2 });
  assert.deepEqual(totals[next].departure, { pax: 2, dispatch: 0, safwan: 0, dispatchedEarlier: 2, laterFlights: 0 });
  assert.deepEqual(totals[date].transfer, { pax: 22, dispatch: 4, inbound: 10, noTransport: 8 });
});

test('next-day flights with disagreeing times count on the evening they leave, once', () => {
  const [r] = rowsFromList('arrival', date, [raw]).arrival!;
  const flight = { ...r, date: next, flight: 'MS 628' };
  const { cache, jobs } = plan({ arrival: [], transfer: [], departure: [
    { ...r, time: '16:55', pax: 5 }, { ...flight, time: '04:20', pax: 30 }, { ...flight, time: '04:55', pax: 9 },
  ] });
  assert.deepEqual(jobs.map(j => [j.date, j.flightDate, j.pax, j.needsTime]), [[date, date, 5, false], [date, next, 39, true]]);
  const totals = reconcile([date, next], cache, jobs);
  assert.deepEqual(totals[date].departure, { pax: 5, dispatch: 44, safwan: 0, dispatchedEarlier: 0, laterFlights: 39 });
  assert.deepEqual(totals[next].departure, { pax: 39, dispatch: 0, safwan: 0, dispatchedEarlier: 39, laterFlights: 0 });
});

test('confirm a drop, retain the prior list on disagreement and accept a confirmed cancellation', async () => {
  const old = await readList({ list: async () => [raw] }, 'arrival', date);
  for (const first of [[], [{ ...raw, NoOfPax: 1 }]]) {
    let calls = 0;
    await assert.rejects(readList({ list: async () => ++calls === 1 ? first : [raw] }, 'arrival', date, old), /Inconsistent/);
    assert.equal(old.rows.arrival![0].pax, 4);
  }
  const empty = await readList({ list: async () => [] }, 'arrival', date, old);
  assert.deepEqual(empty.rows.arrival, []);
});
