import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, buildJobs, DEFAULT_SETTINGS, type Lists } from '../shared/barnamaj.ts';
import { whatsapp } from '../shared/accounts.ts';
import { dailyJobs, followDeparture, grounded } from '../shared/daily.ts';
import type { Allocation } from '../shared/types.ts';
import { rowsFromList } from './nkerp.ts';
import { addFlight, readList, reconcile, splitTours, undoMove, type ListCache } from './transport.ts';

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

test('an arrival estimated across midnight moves its vehicle and reconciles both dates',()=>{
  const arrival = rowsFromList('arrival',date,[raw]).arrival!;
  const lists = { arrival, departure:[], transfer:[] };
  const {cache,jobs:[j]} = plan(lists);
  const jobs = buildJobs(lists,{},{},[],date,next,date,{[j.key]:{time:'00:18',day:next}});
  const line = {job:j.key,date} as Allocation;
  assert.equal(followDeparture(jobs[0],[line],date),true);
  assert.deepEqual([jobs[0].date,jobs[0].time,line.date],[next,'00:18',next]);
  const totals = reconcile([date,next],cache,jobs);
  assert.equal(totals[date].arrival?.dispatchedLater,4);
  assert.equal(totals[next].arrival?.earlierFlights,4);
  assert.equal(totals[next].arrival?.dispatch,4);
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

test('a flight added by the desk moves tours, whole or in part, adds missing ones, and gives way to NKERP', () => {
  const [r] = rowsFromList('arrival', date, [raw]).arrival!;
  const row = { ...r, code: '9', port: 'NA' as const, flight: 'QR 460', time: '21:05', pax: 4 };
  const { cache } = plan({ arrival: [row, { ...r, code: '8', date: next, flight: 'QR 444', time: '10:15' }], transfer: [], departure: [{ ...r, code: '7', pax: 7 }] });
  const was = { date, flight: 'QR 460', pax: 4 };
  const to = { type: 'arrival' as const, date: next, flight: 'QR444', time: '10:15', port: 'BA' as const };
  const on = (splits: Parameters<typeof splitTours>[1], day: string, type: 'arrival' | 'departure' = 'arrival', lists = cache) =>
    splitTours(lists, splits)[`${day}/${type}`].rows[type]!.map(x => `${x.code} ${x.flight} ${x.pax}`);
  const moved = addFlight(cache, [], { ...to, tours: [{ code: '9', pax: 4, was }, { code: '5', pax: 2, was: null, group: 'New' }] });
  assert.deepEqual([on(moved, date), on(moved, next)], [[], ['8 QR 444 4', '9 QR 444 4', '5 QR 444 2']]);
  const lists = splitTours(cache, moved);
  const jobs = buildJobs({ arrival: [date, next].flatMap(d => lists[d + '/arrival'].rows.arrival!), departure: [], transfer: [] }, {}, {}, [], date, next);
  assert.deepEqual(jobs.map(j => [j.key, j.pax, j.time]), [[`arrival|${next}|BA|QR 444`, 10, '10:15']]);
  assert.equal(reconcile([next], lists, jobs)[next].arrival!.dispatch, 10);
  // part of a tour, then the rest, then both back one at a time
  const part = addFlight(cache, [], { ...to, tours: [{ code: '9', pax: 1, was }] });
  assert.deepEqual([on(part, date), on(part, next)], [['9 QR 460 3'], ['8 QR 444 4', '9 QR 444 1']]);
  const rest = { ...was, pax: 3 };
  const all = addFlight(cache, part, { ...to, flight: 'G9 368', tours: [{ code: '9', pax: 3, was: rest }] });
  assert.deepEqual([on(all, date), on(all, next)], [[], ['8 QR 444 4', '9 QR 444 1', '9 G9 368 3']]);
  assert.deepEqual(undoMove(all, { code: '9', type: 'arrival', was: rest }), part);
  assert.deepEqual(undoMove(part, { code: '9', type: 'arrival', was }), []);
  // a leg of an older record, saved without a type, moves again
  const leg = { time: '11:05', port: 'BA' as const, flight: 'G9 369' };
  const old = { code: '7', was: { date, flight: 'XY 1', pax: 7 }, legs: [{ ...leg, date, pax: 5 }, { ...leg, date, flight: 'OV336', pax: 2 }] };
  const again = addFlight(cache, [old], { ...leg, type: 'departure', date: next, tours: [{ code: '7', pax: 5, was: { date, flight: 'G9 369', pax: 5 } }] });
  assert.deepEqual([on(again, date, 'departure'), on(again, next, 'departure')], [['7 OV336 2'], ['7 G9 369 5']]);
  // NKERP caught up: nobody is counted twice
  const fixed = { ...cache, [date + '/arrival']: { at: 2, rows: { arrival: [] } },
    [next + '/arrival']: { at: 2, rows: { arrival: [{ ...row, ...to, flight: 'QR 444' }, { ...r, code: '5', date: next, pax: 3 }] } } };
  assert.deepEqual(on(moved, next, 'arrival', fixed), ['9 QR 444 4', '5 XY 1 3']);
  assert.throws(() => addFlight(cache, [], { ...to, tours: [{ code: '9', pax: 5, was }] }), /changed/);
  assert.throws(() => addFlight(cache, [], { ...to, tours: [{ code: '9', pax: 4, was: null, group: 'x' }] }), /in NKERP/);
  assert.throws(() => addFlight(cache, moved, { ...to, tours: [{ code: '9', pax: 4, was: { ...was, date: next, flight: 'QR 444' } }] }), /already/);
  assert.throws(() => addFlight(cache, [], { ...to, date: '2027-03-01', tours: [{ code: '9', pax: 4, was }] }), /outside/);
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

test('a departure added without a flight number travels alone and orders its Tahoe', () => {
  const { cache } = plan({ arrival: [], transfer: [], departure: [{ ...rowsFromList('arrival', date, [raw]).arrival![0], port: 'BA', flight: 'FZ 212', time: '13:55' }] });
  const added = addFlight(cache, [], { type: 'departure', date, time: '14:00', port: 'BA', flight: 'NA', tours: [{ code: '4501', pax: 4, was: null, group: 'Bahadur' }] });
  const jobs = buildJobs({ arrival: [], departure: splitTours(cache, added)[date + '/departure'].rows.departure!, transfer: [] }, {}, {}, [], addDays(date, -1), date);
  const job = jobs.find(j => j.codes === '4501')!;
  assert.deepEqual([job.type, job.pax, jobs.length], ['departure', 4, 2]);
  const line = { id: 'a', job: job.key, date: job.date, vehicle: 'tahoe', qty: 1, driver: 'ammar', program: job.program, price: null, nida: false, createdAt: 1, updatedAt: 1 } as const;
  assert.match(whatsapp(job.date, jobs, [line], DEFAULT_SETTINGS, 'ar'), /\n\nتاهو مغادرة الى مطار بغداد الساعة 7:00 صباحا$/);
});

test('sub-venue tours move to another day, need vehicles there, and the way back from Najaf stays put', () => {
  const r = { ...rowsFromList('arrival', date, [raw]).arrival![0], flight: 'NA', port: 'OT' as const, time: '08:00', from: 'KARBALA', to: 'NAJAF' };
  const { cache } = plan({ arrival: [], departure: [], transfer: [
    { ...r, code: '1' }, { ...r, code: '9', date: next, from: 'NAJAF', to: 'KARBALA' }, { ...r, code: '9', date: next },
    { ...r, code: '8', date: next, pax: 3, transport: false }, { ...r, code: '5', date: next, from: 'NAJAF', to: 'KARBALA' },
  ] });
  const to = { type: 'transfer' as const, date, time: '08:00', flight: 'NA', port: 'OT' as const };
  const moved = addFlight(cache, [], { ...to, tours: [{ code: '9', pax: 4, was: { date: next, flight: 'NA', pax: 4 } },
    { code: '8', pax: 3, was: { date: next, flight: 'NA', pax: 3 } }, { code: '5', pax: 2, was: null, group: 'New' }] });
  const lists = splitTours(cache, moved);
  const jobs = buildJobs({ arrival: [], departure: [], transfer: [date, next].flatMap(d => lists[d + '/transfer'].rows.transfer!) }, {}, {}, [], date, next);
  assert.deepEqual(jobs.map(j => [j.key, j.pax, j.tours.map(t => t.code).sort()]), [[`kn|${date}`, 13, ['1', '5', '8', '9']]]);
  const totals = reconcile([date, next], lists, jobs);
  assert.deepEqual([totals[date].transfer!.dispatch, totals[next].transfer], [13, { pax: 8, dispatch: 0, inbound: 8, inboundTransport: 8, noTransport: 0 }]);
  assert.throws(() => addFlight(cache, [], { ...to, tours: [{ code: '1', pax: 4, was: { date, flight: 'NA', pax: 4 } }] }), /already on 2026-12-23/);
  assert.throws(() => addFlight(cache, [], { ...to, tours: [{ code: '8', pax: 3, was: null, group: 'x' }] }), /in NKERP/);
});
