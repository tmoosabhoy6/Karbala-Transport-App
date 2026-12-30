import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountRows, orderKey, orderMessages, voucheredHires, whatsapp } from './accounts.ts';
import { ampm, buildJobs, DEFAULT_SETTINGS, groupName, lineView, parseClock, shift } from './barnamaj.ts';
import { listPrice } from './catalog.ts';
import type { Allocation, BoardState, TourRow } from './types.ts';

test('group names follow the Barnamaj rules', () => {
  assert.equal(groupName('Faiz-e-Husaini Karachi'), 'FH KARACHI');
  assert.equal(groupName('FH Karachi'), 'FH KARACHI');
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

test('departures leave 6h (Baghdad) / 4h (Najaf) before, and earlier flights keep the hours they were worked with', () => {
  const leaves = (date: string, port: 'BA' | 'NA', time: string) => {
    const [j] = buildJobs({ arrival: [], transfer: [], departure: [row({ date, port, time })] }, {}, {}, [], '2026-12-26', '2027-01-02');
    return [j.date, j.time];
  };
  assert.deepEqual(leaves('2026-12-28', 'BA', '16:40'), ['2026-12-28', '10:40']);
  assert.deepEqual(leaves('2026-12-28', 'NA', '10:10'), ['2026-12-28', '05:40']);
  assert.deepEqual(leaves('2026-12-28', 'BA', '04:20'), ['2026-12-27', '22:20']);
  assert.deepEqual(leaves('2026-12-28', 'NA', '03:30'), ['2026-12-27', '23:00']);
  assert.deepEqual(leaves('2026-12-30', 'NA', '14:45'), ['2026-12-30', '10:15']);
  assert.deepEqual(leaves('2026-12-31', 'NA', '14:45'), ['2026-12-31', '10:45']);
  assert.deepEqual(leaves('2027-01-01', 'NA', '03:25'), ['2026-12-31', '23:25']);
  assert.deepEqual(leaves('2026-12-31', 'BA', '04:20'), ['2026-12-30', '22:20']);
  assert.deepEqual(leaves('2026-12-27', 'BA', '16:30'), ['2026-12-27', '09:30']);
  assert.deepEqual(leaves('2026-12-27', 'NA', '14:45'), ['2026-12-27', '09:45']);
});

test('a departure still waiting for its flight time is on the day it would leave, not the day of the flight', () => {
  const day = '2026-12-25', next = '2026-12-26';
  const rows = (flight: string, port: 'BA' | 'NA', ...times: string[]) =>
    times.map((time, i) => row({ date: next, flight, port, time, code: `${flight}-${i}`, pax: 10 }));
  const lists = {
    arrival: rows('MS 627', 'BA', '00:45', '03:20'), transfer: [],
    departure: [...rows('MS 628', 'BA', '04:20', '04:55'), ...rows('G9 372', 'NA', '03:25', '03:30'),
      ...rows('G9 367', 'BA', '16:40', '16:55'), ...rows('RJ 819', 'BA', '06:20', '11:05')],
  };
  const at = (flight: string, times: Record<string, string> = {}, today = '2026-12-22') => {
    const j = buildJobs(lists, {}, times, [], day, next, today).find((x) => x.flight === flight)!;
    return [j.date, j.time, j.flightDate, j.needsTime];
  };
  assert.deepEqual(at('MS 628'), [day, undefined, next, true], 'both times leave for Baghdad the evening before');
  assert.deepEqual(at('G9 372'), [day, undefined, next, true], 'both times leave for Najaf the evening before');
  assert.deepEqual(at('G9 367'), [next, undefined, next, true], 'an afternoon flight stays on its own day');
  assert.deepEqual(at('RJ 819'), [day, undefined, next, true], 'times that leave on different days: the first of them');
  // on the flight's own day a wrong early time must not push a departure that is still to come into yesterday
  assert.deepEqual(at('RJ 819', {}, next), [next, undefined, next, true]);
  assert.deepEqual(at('MS 628', {}, next), [day, undefined, next, true], 'one that can only have left yesterday stays there');
  assert.deepEqual(at('MS 627'), [next, undefined, next, true], 'arrivals stay on the day they land');
  // the time typed by the desk then settles both the day and the hour
  assert.deepEqual(at('MS 628', { [`departure|${next}|BA|MS 628`]: '04:55' }), [day, '21:55', next, false]);
  assert.deepEqual(at('RJ 819', { [`departure|${next}|BA|RJ 819`]: '11:05' }), [next, '04:05', next, false]);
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
  assert.equal(msg, '*Departures*    30/11/2026\n\n2 Bus departure to Baghdad airport at 9:00 PM');
  // suppliers are named only when the message covers more than one of them
  assert.equal(whatsapp('2026-11-30', jobs, [a, { ...other, qty: 1 }], DEFAULT_SETTINGS, 'en'),
    '*Departures*    30/11/2026\n\n2 Bus departure to Baghdad airport at 9:00 PM — Haji Ammar\n\nBus departure to Baghdad airport at 9:00 PM — Safa');
});

test('the voucher printout follows paper lines and does not turn a fee into a trip', () => {
  const date = '2026-11-30';
  const hire: Allocation = { id: 'A', job: 'private|A', date, vehicle: 'bus', qty: 1, driver: 'ammar', program: 'internal',
    price: 85000, nida: true, amir: true, createdAt: 1, updatedAt: 1, voucher: '102', bill: { line: 2, price: 100000 } };
  const fee: Allocation = { ...hire, id: 'B', job: 'voucher|B', group: 'Cancellation', price: 15000, nida: false, amir: false, bill: { line: 1, price: 15000 } };
  const other = { ...hire, id: 'C', voucher: ' ', bill: undefined };
  const rows = accountRows([hire, fee, other, { ...other, id: 'D', driver: 'faiz', voucher: '105' }], [], DEFAULT_SETTINGS, date, date);
  const print = voucheredHires(rows, [hire, fee, other], []);
  assert.deepEqual(print.map(r => [r.id, r.iqd]), [['B', 15000], ['A', 100000]]);
  assert.equal(print[0].group, 'Voucher only · Cancellation');
  assert.equal(print[0].tourIds, '');
  assert.equal(print[0].pax, null);
  assert.equal(lineView(hire, undefined, DEFAULT_SETTINGS).amount, 85000);
  assert.equal(accountRows([{ ...other, accountExclusion: 'No matching bill' }], [], DEFAULT_SETTINGS, date, date).length, 0);
  const next = '2026-12-01';
  const overnight = [{ ...hire, bill: { line: 3, price: 400000, date: next, nidaLine: 4 } }];
  assert.equal(accountRows(overnight, [], DEFAULT_SETTINGS, date, date).length, 0);
  assert.deepEqual(accountRows(overnight, [], DEFAULT_SETTINGS, next, next).map(r => [r.voucher, r.voucherLine, r.iqd]),
    [['102', 3, 400000], ['102', 4, 200000]]);
  assert.equal(whatsapp(date, [], [hire, fee], DEFAULT_SETTINGS, 'en'), whatsapp(date, [], [hire], DEFAULT_SETTINGS, 'en'));
});

test('voucher details retain assigned tours, programme IDs and separate add-on prices without changing the workbook', () => {
  const date = '2026-12-01';
  const bus: Allocation = { id: 'A', job: 'atrafB|' + date, date, vehicle: 'bus', qty: 2, driver: 'ammar', program: 'baghdadProgram',
    price: null, nida: true, createdAt: 1, updatedAt: 1, voucher: '104', bill: { line: 1, price: 300000, route: 'K-B-K', nidaLine: 2 } };
  const lines = [bus, { ...bus, id: 'B', tours: ['11'], nida: false, bill: { line: 3, price: 300000 } },
    { ...bus, id: 'C', job: 'musayyab|' + date, tourText: '21/22', nida: false, bill: { line: 4, price: 150000 } }];
  const jobs = buildJobs({ arrival: [], departure: [], transfer: [] }, {
    [date]: { date, atraf: 0, atrafTours: [], baghdad: 14, baghdadTours: [row({code: '10', pax: 6}), row({code: '11', pax: 8})] },
  }, {}, lines, date, date);
  const rows = accountRows(lines, jobs, DEFAULT_SETTINGS, date, date);
  const print = voucheredHires(rows, lines, jobs);
  assert.deepEqual(print.map(r => r.tourIds), ['10/11', '10/11', '11', '21/22']);
  assert.equal(print[1].group, 'NIDA · BAGHDAD ATRAF');
  assert.equal(print[1].route, 'K-B-K');
  assert.deepEqual([print[1].price, print[1].iqd, print[1].amount, print[1].pax], [200000, 400000, 0, null]);
  assert.equal(rows.find(r => r.nida)?.price, null);
  assert.equal(rows.find(r => r.id === 'A')?.tourIds, '');
  const addOn = { ...bus, voucher: '', bill: undefined, nida: false, amir: true, amirVoucher: '105', amirRate: 15 };
  const [usd] = voucheredHires(accountRows([addOn], jobs, DEFAULT_SETTINGS, date, date), [addOn], jobs);
  assert.deepEqual([usd.tourIds, usd.price, usd.usd, usd.iqd], ['10/11', 15, 30, 0]);
});

test('the order is written as the desk writes it by hand', () => {
  const day = '2026-12-18';
  const arr = (flight: string, time: string, port: 'BA' | 'NA') => row({ date: day, flight, time, port });
  const jobs = buildJobs({
    arrival: [arr('FZ 221', '09:10', 'NA'), arr('G9 368', '11:15', 'BA'), arr('QR 460', '21:05', 'NA')],
    departure: [row({ date: day, flight: 'TK 843', time: '10:25' }), row({ date: day, flight: 'OV 336', time: '12:25' })],
    transfer: [],
  }, {}, {}, [], day, day);
  const job = (flight: string) => jobs.find((j) => j.flight === flight)!;
  const book = (flight: string, vehicle: Allocation['vehicle']): Allocation => ({ id: flight, job: job(flight).key, date: day, vehicle, qty: 1,
    driver: 'ammar', program: 'baghdadAirport', price: null, nida: false, createdAt: 1, updatedAt: 1 });
  job('TK 843').daily = { pickup: '05:00' }; // typed by the desk: used as typed
  const lines = [book('FZ 221', 'coaster'), book('G9 368', 'coaster'), book('QR 460', 'hiace'), book('TK 843', 'coaster'), book('OV 336', 'staria')];
  assert.equal(whatsapp(day, jobs, lines, DEFAULT_SETTINGS, 'ar', 'ammar'), [
    '*الاستلام*    18/12/2026',
    'كوستر استلام من مطار النجف الساعة 9:00 صباحا',
    'هايس استلام من مطار النجف الساعة 9:00 ليلا',
    '*المغادرة*    18/12/2026',
    'كوستر مغادرة الى مطار بغداد الساعة 5:00 صباحا ومرجع الساعة 11:00 صباحا',
    'استاركس مغادرة الى مطار بغداد الساعة 5:00 صباحا',
  ].join('\n\n'));
  // no return when the arrival is another driver's, or lands long after the vehicle left
  const other = lines.map((l) => (l.id === 'G9 368' ? { ...l, driver: 'safa' as const } : l));
  assert.doesNotMatch(whatsapp(day, jobs, other, DEFAULT_SETTINGS, 'ar', 'ammar'), /مرجع/);
  job('G9 368').time = '18:00';
  assert.doesNotMatch(whatsapp(day, jobs, lines, DEFAULT_SETTINGS, 'ar', 'ammar'), /مرجع/);
});

test('a return is on the order once, with its departure, and never again under the arrivals', () => {
  // 28/12/2026: a bus and a HiAce were written on both, and four drivers were sent for the two of them
  const day = '2026-12-28';
  const at = (flight: string, time: string) => row({ date: day, flight, time });
  const jobs = buildJobs({ arrival: [at('IA 432', '07:00'), at('G9 368', '10:15'), at('QR 444', '10:15')],
    departure: [at('G9 369', '11:05'), at('RJ 813', '13:25')], transfer: [] }, {}, {}, [], day, day);
  const book = (flight: string, vehicle: Allocation['vehicle'], more: Partial<Allocation> = {}): Allocation => ({ id: flight, job: jobs.find((j) => j.flight === flight)!.key,
    date: day, vehicle, qty: 1, driver: 'ammar', program: 'baghdadAirport', price: null, nida: false, createdAt: 1, updatedAt: 1, ...more });
  const order = (bus: Partial<Allocation> = {}, out: Partial<Allocation> = {}) => whatsapp(day, jobs, [book('IA 432', 'hiace'), book('QR 444', 'hiace'),
    book('G9 368', 'bus', bus), book('G9 369', 'hiace'), book('RJ 813', 'bus', out)], DEFAULT_SETTINGS, 'ar', 'ammar').split('\n\n');
  const hiaces = ['هايس استلام من مطار بغداد الساعة 7:00 صباحا'], head = ['*الاستلام*    28/12/2026', ...hiaces];
  const left = ['*المغادرة*    28/12/2026', 'هايس مغادرة الى مطار بغداد الساعة 5:05 صباحا ومرجع الساعة 10:00 صباحا'];
  const bus = 'باص مغادرة الى مطار بغداد الساعة 7:25 صباحا ومرجع الساعة 10:00 صباحا';
  assert.deepEqual(order(), [...head, ...left, bus]);
  assert.deepEqual(order({ qty: 3 }), [...head, '2 باص استلام من مطار بغداد الساعة 10:00 صباحا', ...left, bus], 'only the vehicles still to send');
  assert.deepEqual(order({ amir: true, note: 'VIP' }), [...head, ...left, bus + ' (مع زيارة الامير · VIP)'], 'what the arrival line would have said');
  assert.deepEqual(order({}, { noReturn: true }), [...head, 'باص استلام من مطار بغداد الساعة 10:00 صباحا', ...left,
    'باص مغادرة الى مطار بغداد الساعة 7:00 صباحا'], 'a one-way departure leaves the arrival its own line');
});

test('the order for 19/12/2026 comes out exactly as the desk sent it', () => {
  const day = '2026-12-19', next = '2026-12-20';
  // flight, time, airport, vehicles, typed pickup, note: that day's bookings, all with Haji Ammar
  const arrivals: [string, string, 'BA' | 'NA', Allocation['vehicle']][] = [
    ['QR 458', '03:20', 'BA', 'coaster'], ['IA 432', '07:00', 'BA', 'carnival'], ['G9 368', '11:15', 'BA', 'bus'],
    ['FZ 221 EVE', '15:05', 'NA', 'coaster'], ['RJ 812', '15:45', 'BA', 'bus'], ['FZ 211', '17:50', 'BA', 'hiace'],
    ['RJ 814', '20:00', 'BA', 'coaster28'], ['IA 442', '20:00', 'NA', 'bus'], ['QR 442', '20:45', 'BA', 'carnival'],
  ];
  const departures: [string, string, string, 'BA' | 'NA', [Allocation['vehicle'], number][], string?, string?][] = [
    ['G9 369', day, '11:55', 'BA', [['taxi', 1]]], ['FZ 202', day, '13:55', 'BA', [['bus', 1]]],
    ['FZ 222 EVE', day, '16:10', 'NA', [['bus', 2]], '08:30', 'مع زيارة الامير'], ['G9 367', day, '16:55', 'BA', [['tucson', 1]]],
    ['IA 449', day, '21:00', 'NA', [['bus', 2]], '13:30', 'مع زيارة الامير'], ['PC 657', next, '03:55', 'BA', [['bus', 1], ['staria', 1]]],
  ];
  const jobs = buildJobs({
    arrival: arrivals.map(([flight, time, port]) => row({ date: day, flight, time, port })),
    departure: departures.map(([flight, date, time, port]) => row({ date, flight, time, port })),
    transfer: [],
  }, {}, {}, [], day, next);
  const job = (flight: string) => jobs.find((j) => j.flight === flight)!;
  const book = (flight: string, vehicle: Allocation['vehicle'], qty = 1, note = ''): Allocation => ({ id: flight + vehicle, job: job(flight).key,
    date: job(flight).date, vehicle, qty, driver: 'ammar', program: job(flight).program, price: null, nida: false, noReturn: true, note, createdAt: 1, updatedAt: 1 });
  const lines = [...arrivals.map(([flight, , , vehicle]) => book(flight, vehicle)),
    ...departures.flatMap(([flight, , , , vehicles, , note]) => vehicles.map(([v, qty]) => book(flight, v, qty, note)))];
  for (const [flight, , , , , pickup] of departures) if (pickup) job(flight).daily = { pickup };
  const sent = `*الاستلام*    19/12/2026

كوستر استلام من مطار بغداد الساعة 3:00 صباحا

كرنفال استلام من مطار بغداد الساعة 7:00 صباحا

باص استلام من مطار بغداد الساعة 11:00 صباحا

كوستر استلام من مطار النجف الساعة 3:00 عصرا

باص استلام من مطار بغداد الساعة 3:30 عصرا

هايس استلام من مطار بغداد الساعة 5:30 عصرا

كوستر ٢٨ استلام من مطار بغداد الساعة 8:00 ليلا

باص استلام من مطار النجف الساعة 8:00 ليلا

كرنفال استلام من مطار بغداد الساعة 8:30 ليلا

*المغادرة*    19/12/2026

باص مغادرة الى مطار بغداد الساعة 6:30 صباحا

2 باص مغادرة الى مطار النجف الساعة 8:30 صباحا · مع زيارة الامير

2 باص مغادرة الى مطار النجف الساعة 1:30 ظهرا · مع زيارة الامير

باص مغادرة الى مطار بغداد الساعة 8:30 ليلا

استاركس مغادرة الى مطار بغداد الساعة 8:30 ليلا`;
  assert.equal(whatsapp(day, jobs, lines, DEFAULT_SETTINGS, 'ar'), sent);
  assert.equal(whatsapp(day, jobs, lines, DEFAULT_SETTINGS, 'ar', 'ammar'), sent);
  // since 27/12/2026 taxis and Tucsons are a message of their own
  const light = '*المغادرة*    19/12/2026\n\nتاكسي مغادرة الى مطار بغداد الساعة 4:30 صباحا\n\nتوكسن مغادرة الى مطار بغداد الساعة 9:30 صباحا';
  assert.equal(whatsapp(day, jobs, lines, DEFAULT_SETTINGS, 'ar', 'ammar', true), light);
  const board = { jobs, allocations: lines, settings: DEFAULT_SETTINGS, orders: {}, sent: {} } as unknown as BoardState;
  assert.deepEqual(orderMessages(board, day, 'ar', 'ammar').map((m) => [m.to, m.generated]), [['ammar', sent], ['ammar|light', light]]);
  const buses = lines.filter((l) => !['taxi', 'tucson'].includes(l.vehicle));
  assert.equal(orderMessages({ ...board, allocations: buses }, day, 'ar').length, 1, 'no second message without them');
  assert.equal(orderMessages({ ...board, allocations: buses, sent: { [`${day}|ar||light`]: { text: light, at: 1 } } }, day, 'ar').length, 2, 'one already sent stays in view');
  assert.deepEqual(orderMessages({ ...board, allocations: [] }, day, 'ar').map((m) => m.to), ['']);
  assert.equal(orderKey({ date: day, lang: 'ar', only: 'ammar|light' }), `${day}|ar|ammar|light`);
  assert.equal(orderKey({ date: day, lang: 'ar' }), `${day}|ar|`);
  assert.equal(orderKey({ date: day, lang: 'ar', only: 'nobody|light' }), null);
  // the same wording when the switch is used instead of a typed note
  const switched = lines.map((l) => (l.note ? { ...l, note: '', amir: true } : l));
  assert.equal(whatsapp(day, jobs, switched, DEFAULT_SETTINGS, 'ar'), sent);
});

test('the taxi list applies from 24/12/2026 and earlier trips keep their fares', () => {
  const p = DEFAULT_SETTINGS.prices;
  assert.equal(listPrice(p, 'ammar', 'baghdadAirport', 'carnival', '2026-12-23'), 110_000);
  assert.equal(listPrice(p, 'ammar', 'baghdadAirport', 'taxi', '2026-12-23'), null);
  assert.equal(listPrice(p, 'ammar', 'baghdadAirport', 'carnival', '2026-12-24'), 70_000);
  assert.equal(listPrice(p, 'ammar', 'baghdadAirport', 'taxi', '2026-12-24'), 65_000);
  assert.equal(listPrice(p, 'ammar', 'baghdadAirport', 'bus', '2026-12-23'), 280_000);
});

test('NKERP row order cannot reshuffle flights or sub-venue tours on refresh', () => {
  const jobs = (tours: TourRow[]) => buildJobs({ arrival: tours, departure: tours,
    transfer: tours.map(t => ({ ...t, from: 'KARBALA', to: 'NAJAF' })) }, {}, {}, [], '2026-11-30', '2026-12-02');
  const tours = [row({ code: '20' }), row({ code: '10' }), row({ code: '15', group: 'Shahi' })];
  assert.deepEqual(jobs(tours), jobs([...tours].reverse()));
});
