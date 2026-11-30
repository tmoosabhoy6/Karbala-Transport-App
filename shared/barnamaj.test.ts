import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountRows, whatsapp } from './accounts.ts';
import { ampm, buildJobs, DEFAULT_SETTINGS, groupName, lineView, parseClock, shift } from './barnamaj.ts';
import type { Allocation, TourRow } from './types.ts';

test('group names follow the Barnamaj rules', () => {
  assert.equal(groupName('Faiz E Husaini UAE Travels LLC'), 'FH UAE');
  assert.equal(groupName('Faize Husaini Trust Tanzania'), 'FH TANZANIA');
  assert.equal(groupName('Fayz E Husayni Trust Mumbai'), 'FH MUMBAI');
  assert.equal(groupName('Fayz e Husayni International Trust UK'), 'FH UK');
  assert.equal(groupName('Al Husain Tours And Travels'), 'Al Husain');
  assert.equal(groupName('SHAHI INTERNATIONAL TOURS AND  TRAVELS'), 'Shahi');
  assert.equal(groupName('Maimoon Tour And Travels'), 'Maimoon');
});

test('clocks', () => {
  assert.equal(ampm('16:05'), '04:05 PM');
  assert.equal(ampm('00:30'), '12:30 AM');
  assert.equal(parseClock('4:05 pm'), '16:05');
  assert.equal(parseClock('12:10am'), '00:10');
  assert.equal(parseClock('0725'), '07:25');
  assert.equal(parseClock('25:00'), null);
  assert.deepEqual(shift('2026-12-01', '02:55', -7 * 60), { date: '2026-11-30', time: '19:55' });
});

const row = (p: Partial<TourRow>): TourRow => ({
  tourId: 1, code: '1', ref: '', office: '', group: 'FH MUMBAI', leader: '', pax: 1, date: '2026-12-01', time: '04:20',
  flight: 'MS 628', port: 'BA', transport: true, ...p,
});

test('flights consolidate; departures leave 7h (Baghdad) / 5h (Najaf) before, on the day they leave', () => {
  const jobs = buildJobs({
    arrival: [
      row({ code: '3894', group: 'Pearl', pax: 4, flight: 'IA 442', port: 'NA', time: '07:00' }),
      row({ code: '3835', group: 'Shahi', pax: 2, flight: 'IA 442', port: 'NA', time: '17:55' }),
    ],
    departure: [
      row({ code: '3329', pax: 48 }), row({ code: '2414', group: 'FH TANZANIA', pax: 3 }), row({ code: '3586', group: 'Shahi', pax: 17 }),
      row({ code: '3567', group: 'Shahi', pax: 26, flight: 'IA 441', port: 'NA', time: '07:00' }),
    ],
    transfer: [
      { ...row({ code: '2217', pax: 50, time: '08:00', flight: '' }), from: 'KARBALA', to: 'NAJAF' },
      { ...row({ code: '4105', pax: 4, time: '08:00', flight: '', transport: false }), from: 'KARBALA', to: 'NAJAF' },
      { ...row({ code: '2937', pax: 10, time: '11:00', flight: '' }), from: 'NAJAF', to: 'KARBALA' },
    ],
  }, { '2026-12-01': { date: '2026-12-01', atraf: 265, baghdad: 0, atrafTours: [], baghdadTours: [] } }, {}, [], '2026-11-30', '2026-12-02');

  const ms = jobs.find((j) => j.flight === 'MS 628')!;
  assert.equal(ms.date, '2026-11-30');
  assert.equal(ms.time, '21:20');
  assert.equal(ms.pax, 68);
  assert.equal(ms.groups, 'FH MUMBAI/FH TANZANIA/Shahi');
  assert.equal(ms.codes, '3329/2414/3586');
  assert.equal(ms.route, 'K-BA');

  const ia441 = jobs.find((j) => j.flight === 'IA 441')!;
  assert.equal(ia441.date, '2026-12-01');
  assert.equal(ia441.time, '02:00');

  const ia442 = jobs.find((j) => j.flight === 'IA 442')!;
  assert.equal(ia442.needsTime, true);
  assert.deepEqual(ia442.nkerpTimes, ['07:00', '17:55']);

  const kn = jobs.find((j) => j.type === 'kn')!;
  assert.equal(kn.pax, 50, 'Transport = No is left out of sub-venue pax');
  assert.equal(jobs.some((j) => j.type === ('nk' as string)), false, 'Najaf → Karbala is not part of this app');
  assert.equal(jobs.find((j) => j.type === 'atrafK')!.pax, 265);
  assert.equal(jobs.some((j) => j.type === 'atrafB'), false);

  const resolved = buildJobs({ arrival: [row({ code: '3894', flight: 'IA 442', port: 'NA', time: '07:00' }), row({ code: '3835', flight: 'IA 442', port: 'NA', time: '17:55' })], departure: [], transfer: [] },
    {}, { [ia442.key]: '06:25' }, [], '2026-11-30', '2026-12-02');
  assert.equal(resolved[0].time, '06:25');
  assert.equal(resolved[0].needsTime, false);
});

test('lines price from Haji Ammar, add nida rows, and build the order', () => {
  const jobs = buildJobs({ arrival: [], departure: [row({ code: '3329', pax: 48 })], transfer: [] }, {}, {}, [], '2026-11-30', '2026-12-01');
  const a: Allocation = { id: 'L1', job: jobs[0].key, date: jobs[0].date, vehicle: 'bus', qty: 2, driver: 'ammar', program: 'baghdadAirport',
    price: null, nida: true, createdAt: 1, updatedAt: 1, voucher: '1008' };
  const v = lineView(a, jobs[0], DEFAULT_SETTINGS);
  assert.equal(v.price, 280_000);
  assert.equal(v.amount, 560_000);
  assert.equal(v.nidaAmount, 400_000);
  const rows = accountRows([a], jobs, DEFAULT_SETTINGS, '2026-11-30', '2026-11-30');
  assert.equal(rows.length, 2);
  assert.equal(rows[1].group, 'NIDA');
  assert.equal(rows[1].nidaText, 'din400,000');
  assert.equal(rows[1].iqd, 400_000);
  const other = { ...a, id: 'L2', driver: 'safa' as const };
  assert.equal(lineView(other, jobs[0], DEFAULT_SETTINGS).price, null, 'other drivers are priced by hand');
  const msg = whatsapp('2026-11-30', jobs, [a], DEFAULT_SETTINGS, 'en');
  assert.match(msg, /09:20 PM/);
  assert.match(msg, /2 × Bus — Haji Ammar/);
});
