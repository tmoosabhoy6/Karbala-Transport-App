import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildJobs, type Lists } from '../shared/barnamaj.ts';
import { dailyJobs, grounded } from '../shared/daily.ts';
import type { Allocation } from '../shared/types.ts';
import { rowsFromList } from './nkerp.ts';
import { readList, reconcile, splitTours, type ListCache } from './transport.ts';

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
    { ...r, from: 'NAJAF', to: 'KARBALA', transport: false, pax: 5 },
    { ...r, from: 'KARBALA', to: 'NAJAF', transport: false, pax: 8 },
  ] });
  assert.equal(jobs.find(j => j.type === 'departure')?.tours.length, 2);
  const totals = reconcile([date, next], cache, jobs);
  assert.deepEqual(totals[date].departure, { pax: 7, dispatch: 6, safwan: 3, dispatchedEarlier: 0, laterFlights: 2, cancelled: 0 });
  assert.deepEqual(totals[next].departure, { pax: 2, dispatch: 0, safwan: 0, dispatchedEarlier: 2, laterFlights: 0, cancelled: 0 });
  assert.deepEqual(totals[date].transfer, { pax: 27, dispatch: 4, inbound: 15, inboundTransport: 10, noTransport: 8 });
});

test('next-day flights with disagreeing times count on the evening they leave, once', () => {
  const [r] = rowsFromList('arrival', date, [raw]).arrival!;
  const flight = { ...r, date: next, flight: 'MS 628' };
  const { cache, jobs } = plan({ arrival: [], transfer: [], departure: [
    { ...r, time: '16:55', pax: 5 }, { ...flight, time: '04:20', pax: 30 }, { ...flight, time: '04:55', pax: 9 },
  ] });
  assert.deepEqual(jobs.map(j => [j.date, j.flightDate, j.pax, j.needsTime]), [[date, date, 5, false], [date, next, 39, true]]);
  const totals = reconcile([date, next], cache, jobs);
  assert.deepEqual(totals[date].departure, { pax: 5, dispatch: 44, safwan: 0, dispatchedEarlier: 0, laterFlights: 39, cancelled: 0 });
  assert.deepEqual(totals[next].departure, { pax: 39, dispatch: 0, safwan: 0, dispatchedEarlier: 39, laterFlights: 0, cancelled: 0 });
  const off = dailyJobs(jobs.map(j => ({ ...j })), { [jobs[1].key]: { cancelled: true } });
  assert.deepEqual(reconcile([date, next], cache, off)[date].departure, { pax: 5, dispatch: 5, safwan: 0, dispatchedEarlier: 0, laterFlights: 0, cancelled: 0 });
  assert.deepEqual(reconcile([date, next], cache, off)[next].departure, { pax: 39, dispatch: 0, safwan: 0, dispatchedEarlier: 0, laterFlights: 0, cancelled: 39 });
});

test('Iraqi Airways arrivals into Najaf need nothing from 25/12/2026, and one with vehicles stays in sight', () => {
  const [r] = rowsFromList('arrival', date, [raw]).arrival!;
  const day = '2026-12-26', ia = { ...r, date: day, port: 'NA' as const, flight: 'IA 442' };
  const arrival = [ia, { ...ia, flight: 'IA442', pax: 2 }, { ...ia, date: '2026-12-24' }, { ...ia, port: 'BA' as const }, { ...ia, flight: 'G9 371' }];
  const departure = [{ ...ia, time: '21:30', flight: 'IA 441' }];
  const all = buildJobs({ arrival, departure, transfer: [] }, {}, {}, [], '2026-12-24', day);
  const jobs = dailyJobs(all, {});
  assert.deepEqual(jobs.filter(j => j.cancelled).map(j => j.key), [`arrival|${day}|NA|IA 442`, `arrival|${day}|NA|IA442`]);
  const cache = { [day + '/arrival']: { at: 1, rows: { arrival: arrival.filter(x => x.date === day) } } };
  assert.deepEqual(reconcile([day], cache, jobs)[day].arrival, { pax: 14, dispatch: 8, safwan: 0, dispatchedEarlier: 0, laterFlights: 0, cancelled: 6 });
  const booked = dailyJobs(all, {}, [{ job: `arrival|${day}|NA|IA 442` } as Allocation]);
  assert.deepEqual(booked.filter(j => grounded(j) && !j.cancelled).map(j => j.flight), ['IA 442']);
});

test('a split tour leaves on each of its flights until NKERP changes the row', () => {
  const [r] = rowsFromList('arrival', date, [raw]).arrival!;
  const row = { ...r, code: '9', port: 'NA' as const, flight: 'IA 441', time: '21:30', pax: 14 };
  const { cache } = plan({ arrival: [], transfer: [], departure: [row, { ...r, code: '8', time: '16:00', pax: 3 }] });
  const leg = { time: '11:05', flight: 'G9 369', port: 'BA' as const };
  const split = { code: '9', was: { date, flight: 'IA 441', pax: 14 }, legs: [{ ...leg, date, pax: 5 }, { ...leg, date: next, pax: 9 }] };
  const lists = splitTours(cache, [split]);
  const rows = [date, next].flatMap(d => lists[d + '/departure'].rows.departure!);
  const jobs = buildJobs({ arrival: [], transfer: [], departure: rows }, {}, {}, [], date, next);
  assert.deepEqual(jobs.map(j => [j.key, j.time, j.pax, j.codes]), [
    [`departure|${date}|BA|G9 369`, '04:05', 5, '9'], [`departure|${date}|BA|XY 1`, '09:00', 3, '8'],
    [`departure|${next}|BA|G9 369`, '04:05', 9, '9']]);
  assert.deepEqual([date, next].map(d => reconcile([date, next], lists, jobs)[d].departure!.dispatch), [8, 9]);
  assert.equal(cache[date + '/departure'].rows.departure!.length, 2);
  for (const was of [{ ...split.was, pax: 13 }, { ...split.was, flight: 'IA 1' }]) assert.deepEqual(splitTours(cache, [{ ...split, was }]), cache);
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
