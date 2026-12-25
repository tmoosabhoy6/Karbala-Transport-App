import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildJobs, DEFAULT_SETTINGS } from './barnamaj.ts';
import { departureCards } from './departures.ts';
import { followUp } from './followup.ts';
import type { Allocation, TourRow } from './types.ts';

const day = '2026-12-25';
const row = (code: string, group: string, pax: number, flight: string, port: 'BA' | 'NA', time: string, date = day): TourRow =>
  ({ tourId: 1, code, ref: '', office: '', group, leader: '', pax, date, time, flight, port, transport: true });
const jobs = buildJobs({
  arrival: [row('1', 'Pearl', 4, 'IA 442', 'NA', '07:00')],
  departure: [
    row('4070', 'Zavvare', 4, 'FZ 222 MOR', 'NA', '10:10'), row('4382', 'Havra', 2, 'FZ 222 MOR', 'NA', '10:10'),
    row('3810', 'Maimoon', 14, 'IA 409', 'BA', '22:40'), row('4135', 'Maimoon', 4, 'IA 409', 'BA', '22:40'),
    row('3892', 'Oxford', 14, 'IA 441', 'NA', '21:30'),
    row('2677', 'Havra', 2, 'TK 803', 'BA', '06:10', '2026-12-26'),
  ],
  transfer: [{ ...row('9', 'Shahi', 9, '', 'NA', '08:00'), from: 'KARBALA', to: 'NAJAF' }],
}, {}, {}, [], day, day);
const key = (flight: string) => jobs.find(j => j.flight === flight)!.key;
const book = (id: string, job: string, vehicle: Allocation['vehicle'], more: Partial<Allocation> = {}): Allocation => ({ id, job, date: day, vehicle, qty: 1,
  driver: 'ammar', program: 'baghdadAirport', price: null, nida: false, createdAt: 1, updatedAt: 1, ...more });
jobs.find(j => j.flight === 'TK 803')!.daily = { pickup: '00:00', location: 'Al Emarah Hotel' };
const lines = [
  book('a', key('TK 803'), 'tucson'), book('b', key('IA 409'), 'bus'), book('c', key('IA 409'), 'staria', { qty: 2 }),
  book('d', key('FZ 222 MOR'), 'carnival', { tours: ['4070'] }), book('e', key('IA 442'), 'carnival'),
  book('f', jobs.find(j => j.type === 'kn')!.key, 'coaster'), book('g', 'private|x', 'taxi'), book('h', 'faiz|x', 'taxi'),
];

test('the image has booked departures only, in the order they leave, at the times on the order', () => {
  const { cards, left } = departureCards(day, jobs, lines, DEFAULT_SETTINGS, '2026-12-24');
  assert.deepEqual(cards.map(({ key: _, ...c }) => c), [
    { flight: 'FZ 222', port: 'NA', location: 'Faiz', vehicle: 'CARNIVAL', time: '5:10 AM', flies: '10:10 AM', fliesOn: '', groups: [['ZAVVARE', 4]] }, // exact: it returns with IA 442
    { flight: 'IA 409', port: 'BA', location: 'Al Emarah Hotel', vehicle: 'BUS + 2 × STARIA', time: '3:30 PM', flies: '10:40 PM', fliesOn: '', groups: [['MAIMOON', 18]] },
    { flight: 'TK 803', port: 'BA', location: 'Al Emarah Hotel', vehicle: 'TUCSON', time: '12:00 AM (26/12)', flies: '6:10 AM', fliesOn: 'SAT 26/12', groups: [['HAVRA', 2]] },
  ]);
  assert.deepEqual(left.map(l => [l.flight, l.groups]), [['FZ 222', [['HAVRA', 2]]], ['IA 441', [['OXFORD', 14]]]]);
});

test('buses board at the hotel unless the desk picks Faiz', () => {
  const picked = jobs.map(j => j.flight === 'IA 409' ? { ...j, daily: { location: 'Faiz' } } : j);
  const { cards } = departureCards(day, picked, lines, DEFAULT_SETTINGS, day);
  assert.equal(cards.find(c => c.flight === 'IA 409')!.location, 'Faiz');
});

test('TONIGHT is written only on the day itself, for the evening', () => {
  const { cards } = departureCards(day, jobs, lines, DEFAULT_SETTINGS, day);
  assert.deepEqual(cards.map(c => c.time), ['5:10 AM', '3:30 PM', '12:00 AM TONIGHT']);
});

test('follow-up uses the order clock, including paired dispatch and midnight pickups, in Iraq time', () => {
  const now = Date.parse(day + 'T02:10:59Z'); // 05:10 in Karbala
  const board = { jobs, allocations: lines, now };
  const { rows, next } = followUp(board, day);
  assert.deepEqual(rows.map(r => [r.job.flight, r.time]), [
    ['FZ 222 MOR', '05:10'], ['IA 442', '07:00'], ['IA 409', '15:30'], ['IA 441', '16:30'], ['TK 803', '00:00'],
  ]);
  assert.equal(next, rows[0]);
  assert.equal(followUp({ ...board, now: now + 1000 }, day).next?.job.flight, 'IA 442');
  assert.equal(rows[2].lines.length, 2);
  assert.equal(rows[3].lines.length, 0);
  assert.equal(rows[4].at, '2026-12-26T00:00');
  assert.equal(followUp(board, '2026-12-26').rows.length, 0);
});

test('follow-up skips checked and untimed trips, with completion tied to the dispatch day', () => {
  const now = Date.parse(day + 'T00:00Z');
  const board = { jobs: jobs.map(j => ({ ...j, daily: { completedOn: day } })), allocations: lines, now };
  assert.equal(followUp(board, day).next, undefined);
  const job = { ...board.jobs[0], daily: { completedOn: '2026-12-24' } };
  assert.equal(followUp({ ...board, jobs: [job] }, day).next?.job.key, job.key);
  const untimed = followUp({ ...board, jobs: [{ ...job, time: undefined }] }, day);
  assert.equal(untimed.rows[0].done, false);
  assert.equal(untimed.next, undefined);
});

test('flights that travel together keep their own times, and a time that is not settled is left out', () => {
  const at = (change: object) => {
    const list = jobs.map(j => j.flight === 'IA 409' ? { ...j, ...change } : j);
    const c = departureCards(day, list, lines, DEFAULT_SETTINGS, day).cards.find(x => x.key.startsWith(key('IA 409')))!;
    return [c.flies, c.fliesOn];
  };
  const joined = (d: string) => ({ flight: 'IA 409/VF 132', daily: { joined: [`departure|${d}|BA|VF 132`] } });
  assert.deepEqual(at({ ...joined(day), flightTimes: ['22:40', '22:55'] }), ['10:40 / 10:55 PM', '']);
  assert.deepEqual(at({ ...joined('2026-12-26'), flightTimes: ['23:50', '00:10'] }), ['11:50 PM / 12:10 AM SAT 26/12', '']);
  assert.deepEqual(at({ needsTime: true, flightTime: undefined }), ['', '']);
});
