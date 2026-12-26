import assert from 'node:assert/strict';
import test from 'node:test';
import { listChanges } from '../worker/transport.ts';
import { orderChanges } from './accounts.ts';
import { airportPlan, airportRun } from './airport.ts';
import { byTime } from './daily.ts';
import { findJobs } from './search.ts';
import type { Allocation, Job, TourRow } from './types.ts';

const tour = (code: string, pax: number, extra: Partial<TourRow> = {}): TourRow => ({
  tourId: 1, code, ref: code, office: 'Hakimi Tours', group: 'Hakimi', leader: 'Taher b Ukani', pax,
  date: '2026-12-24', time: '06:10', flight: 'TK 803', port: 'BA', transport: true, ...extra });
const job = (type: 'arrival' | 'departure', date: string, time: string, extra: Partial<Job> = {}): Job => ({
  key: `${type}|${date}|BA|TK 803`, type, section: 'airport', date, time, groups: 'Hakimi', codes: '4200', pax: 5, tours: [tour('4200', 5)],
  route: 'K-BA', program: 'baghdadAirport', vehicle: 'staria', port: 'BA', flight: 'TK 803', ...extra });

test('a pickup typed after midnight leaves the next morning, for pairing, order and the run', () => {
  const out = job('departure', '2026-12-24', '23:10', { key: 'departure|2026-12-25|BA|TK 803', flightTime: '06:10', daily: { pickup: '00:00' } });
  const early = job('departure', '2026-12-24', '05:00', { key: 'departure|2026-12-24|BA|G9 1' });
  const back = job('arrival', '2026-12-25', '03:20', { key: 'arrival|2026-12-25|BA|MS 627' });
  assert.deepEqual([out, early].sort(byTime), [early, out]);
  const line = (id: string, j: Job) => ({ id, job: j.key, date: j.date, vehicle: 'staria', qty: 1, driver: 'ammar' }) as Allocation;
  assert.equal(airportPlan([out, back], [line('a', out), line('b', back)], false).pairs[0]?.wait, 50); // 00:00 + 2.5 h, landing 03:20
  assert.deepEqual([airportRun(out)!.drive, airportRun(out)!.spare], [150, 220]);
  assert.equal(airportRun({ ...out, needsTime: true }), undefined);
  assert.equal(airportRun(back)!.spare, undefined);
});

test('an order sent before a change names only what the driver does not know', () => {
  const sent = '*Arrivals*    26/12/2026\n\nBus at 3:00 AM\n\nBus at 3:00 AM\n\nTaxi at 9:00 PM';
  assert.deepEqual(orderChanges(sent, sent), { added: [], removed: [] });
  assert.deepEqual(orderChanges(sent, '*Arrivals*    26/12/2026\n\nBus at 3:00 AM\n\nCarnival at 9:00 PM'),
    { added: ['Carnival at 9:00 PM'], removed: ['Bus at 3:00 AM', 'Taxi at 9:00 PM'] });
});

test('NKERP changes are named once, never on a first read or for grounded flights', () => {
  const lists = (...rows: TourRow[]) => ({ '2026-12-24/departure': { rows: { departure: rows }, at: 1 } });
  const days = ['2026-12-24'], a = tour('4200', 5), b = tour('2767', 17);
  assert.deepEqual(listChanges({}, lists(a), days), []);
  assert.deepEqual(listChanges(lists(a, b), lists(a, b), days), []);
  assert.deepEqual(listChanges(lists(a, b), lists({ ...a, pax: 9, time: '07:00' }, tour('1', 2)), days), [
    'Changed in NKERP: 4200 Hakimi (departure TK 803 24/12) 5 → 9 pax 06:10 → 07:00',
    'New in NKERP: 1 Hakimi (departure TK 803 24/12, 2 pax)', 'Gone from NKERP: 2767 Hakimi (departure TK 803 24/12, 17 pax)']);
  const ia = tour('9', 3, { flight: 'IA 401', port: 'NA', date: '2026-12-26' }), key = '2026-12-26/arrival';
  assert.deepEqual(listChanges({ [key]: { rows: { arrival: [] }, at: 1 } }, { [key]: { rows: { arrival: [ia] }, at: 2 } }, ['2026-12-26']), []);
});

test('search finds a tour, flight, leader or day, coming days first', () => {
  const old = job('departure', '2026-12-20', '10:00'), next = job('departure', '2026-12-28', '10:00'), soon = job('arrival', '2026-12-26', '10:00');
  const all = [old, next, soon], find = (q: string) => findJobs(all, q, '2026-12-26');
  assert.deepEqual(find('tk803'), [soon, next, old]);
  assert.deepEqual(find('4200 28/12'), [next]);
  assert.deepEqual(find('ukani hakimi').length, 3);
  assert.deepEqual([find(' '), find('4201')], [[], []]);
});
