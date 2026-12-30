import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildJobs } from './barnamaj.ts';
import { dailyJobs } from './daily.ts';
import { tourProgram, ziyarats, type FoundTour } from './program.ts';
import type { Allocation, KrbDay } from './types.ts';

const row = (type: FoundTour['type'], date: string, time: string, flight = 'NA', extra: Partial<FoundTour> = {}): FoundTour =>
  ({ type, date, time, flight, port: 'OT', code: '3879', ref: '', tourId: 1, office: 'Hakimi', group: 'Hakimi', leader: 'Adnan', pax: 20, transport: true, ...extra });
const list = [{ code: '3879', group: 'Hakimi', leader: 'Adnan', pax: 20 }, { code: '4000', group: 'Almas', leader: '', pax: 5 }];
const day = (date: string, d: Partial<KrbDay>): KrbDay => ({ date, atraf: 0, baghdad: 0, atrafTours: [], baghdadTours: [], ...d });
const krb = {
  '2026-12-30': day('2026-12-30', { wadaTours: list, atraf: 25, atrafTours: list }),
  '2026-12-28': day('2026-12-28', { pehliTours: list }),
  '2026-12-29': day('2026-12-29', { baghdad: 5, baghdadTours: [list[1]] }),
};
const rows = [
  row('departure', '2026-12-31', '02:00', 'QR 439', { port: 'BA' }),
  row('transfer', '2026-12-28', '11:00', 'NA', { from: 'NAJAF' }),
];
const jobs = dailyJobs(buildJobs({ arrival: [], departure: [rows[0], row('departure', '2026-12-31', '02:00', 'QR 439', { port: 'BA', code: '4000' })], transfer: [] },
  krb, {}, [], '2026-12-27', '2027-01-01'), {});
const line = (job: string, tours?: string[]) => ({ id: job + tours, job, tours }) as Allocation;

test('a tour program lists every step of that tour alone, in order', () => {
  const steps = tourProgram('3879', rows, ziyarats(krb, ['3879']), { jobs, allocations: [], times: {} });
  assert.deepEqual(steps.map(s => [s.date.slice(8), s.type]), [['28', 'nk'], ['28', 'pehli'], ['30', 'atrafK'], ['30', 'wada'], ['31', 'departure']]);
  assert.deepEqual(steps.at(-1)!.leaves, { date: '2026-12-30', time: '20:00' });
  assert.deepEqual(steps.map(s => s.job?.type), [undefined, undefined, 'atrafK', undefined, 'departure']);
  assert.deepEqual(tourProgram('9999', rows, ziyarats(krb, ['9999']), { jobs, allocations: [], times: {} }), []);
});

test('a tour program shows the typed flight time and only the vehicles that carry the tour', () => {
  const key = jobs.find(j => j.type === 'departure')!.key;
  const allocations = [line(key, ['4000']), line(key, ['3879']), line(key), line('atrafK|2026-12-30')];
  const last = tourProgram('3879', rows, [], { jobs, allocations, times: { [key]: '03:15' } }).at(-1)!;
  assert.equal(last.time, '03:15');
  assert.deepEqual(last.lines, [allocations[1], allocations[2]]);
});

test('the tour keeps the selected time after its live report leaves the checking window',()=>{
  const departure = jobs.find(j=>j.type==='departure')!;
  const confirmed = {...departure,flightTime:'03:20',time:'21:20'};
  const last = tourProgram('3879',rows,[],{jobs:[confirmed],allocations:[],times:{}}).at(-1)!;
  assert.equal(last.time,'03:20');
  assert.equal(last.leaves?.time,'21:20');
});

test('a grounded Iraqi Airways arrival is not shown as coming, and a days-old cache without Pehli still answers', () => {
  const ia = row('arrival', '2026-12-28', '09:00', 'IA 416', { port: 'NA' });
  assert.equal(tourProgram('3879', [ia], [], { jobs: [], allocations: [], times: {} })[0].cancelled, true);
  assert.deepEqual(ziyarats({ d: day('2026-12-20', { atrafTours: list }) }, ['3879']).map(z => z.type), ['atrafK']);
});
