import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookedPages, COASTERS, isCoaster, loadVehicles, paxOf, pdfName, readList, seatsOf, type Found } from './najaf.ts';
import { pdfOf } from './pdf.ts';
import type { Allocation, Job } from './types.ts';

const MESSAGE = `*نزول نجف ٢٥/١٢*
=============
٢•*زيارةمومباي*: ٦١ نفر 
فيض - امارة
……………………………
٣•*فرنسا* : ١٨ نفر
فيض - قصر
……………………………
٤•*كينيا* : ١١ نفر
فيض
……………………………
٥•*كويت* : ٧ نفر 
برج القسيم
……………………………
٦•*الماس* : ٧ نفر
فيض ٢٠٢
……………………………
٧•*امريكا* : ٣ نفر
فيض ٢١٣
……………………………
٨•*بريطانيا* : ٣ نفر
فيض ١١٣
……………………………
٩•*شاهي*: ٢ نفر
برج النجم
……………………………
*اليوم ليلاً تحميل الجنط بالكنتر ساعه ٩:٠٠ 🕘*`;
const job = (date: string, tours: [string, number, string][]) => ({ key: `kn|${date}`, type: 'kn', date,
  tours: tours.map(([group, pax, code]) => ({ group, pax, code })) }) as unknown as Job;
const jobs = [job('2026-12-24', [['Vana', 38, '1976']]), job('2026-12-25', [
  ['FH UAE', 1, '4226'], ['FH KENYA', 11, '2401'], ['FH MUMBAI', 50, '2355'], ['FH AMERICA', 3, '3156'], ['FH FRANCE', 18, '4231'],
  ['FH KUWAIT', 2, '4128'], ['Shahi', 2, '4471'], ['Almas', 7, '4312'], ['FH KUWAIT', 5, '4650'], ['FH MUMBAI', 11, '4616'], ['FH UK', 3, '3787'],
])];
const group = (name: string, ...pax: number[]): Found => ({ name, group: name, pax: pax.reduce((a, b) => a + b), nkerp: pax.reduce((a, b) => a + b),
  tours: pax.map((n, i) => ({ code: name + i, pax: n })) });

test('the message gives its groups, matched to the tour IDs of its own day', () => {
  const r = readList(MESSAGE, jobs, '2026-12-24');
  assert.equal(r.day, '2026-12-25');
  assert.equal(r.pax, 112);
  assert.deepEqual(r.groups.map(g => [g.group, g.pax, g.nkerp, g.tours.map(t => t.code).join('/')]), [
    ['FH MUMBAI', 61, 61, '2355/4616'], ['FH FRANCE', 18, 18, '4231'], ['FH KENYA', 11, 11, '2401'], ['FH KUWAIT', 7, 7, '4128/4650'],
    ['ALMAS', 7, 7, '4312'], ['FH AMERICA', 3, 3, '3156'], ['FH UK', 3, 3, '3787'], ['SHAHI', 2, 2, '4471']]);
  assert.deepEqual(r.missing.map(m => [m.group, m.pax]), [['FH UAE', 1]]);
});

test('other ways of writing a line, and a name that has to be picked', () => {
  const read = (text: string, picks = {}) => readList(text, jobs, '2026-12-25', picks).groups.map(g => [g.group ?? g.name, g.pax]);
  assert.deepEqual(read('1- الإمارات ٤ نفر\n10. Kuwait: 5\n11) كويت - 2 نفر\nفيض 202\nساعه ٩:٠٠'), [['FH UAE', 4], ['FH KUWAIT', 7]]);
  assert.deepEqual(read('زيارة الشهداء: ٤١ نفر\nقافلة ٥٣: ٦ نفر'), [['ZIYARAT', 41], ['قافلة 53', 6]]);
  assert.deepEqual(read('مجهول: ٦ نفر', { 'مجهول': 'SHAHI' }), [['SHAHI', 6]]);
  assert.equal(readList('نزول نجف ٢/١', [], '2026-12-31').day, '2027-01-02');
});

const sheet = (groups: Found[], buses?: number) => loadVehicles(groups, buses).map(p => `${p.label} ${p.lines.map(l => `${l.name} ${l.pax}`).join(', ')}`);

test('the PDF keeps the whole group at one stop and preserves tour IDs and drivers', () => {
  const pages = loadVehicles(readList(MESSAGE, jobs, '2026-12-25').groups);
  assert.equal(pages.filter(p => !isCoaster(p)).length, 1);
  assert.deepEqual(pages.map(p => p.driver), ['', 'فراس', 'ابراهيم', 'عباس', 'وسام']);
  const mumbai = pages.filter(isCoaster).flatMap(p => p.lines.filter(l => l.name === 'FH MUMBAI'));
  assert.equal(mumbai.reduce((n, l) => n + Number(l.pax), 0), 61);
  assert.deepEqual(new Set(mumbai.flatMap(l => l.codes.split('/'))), new Set(['2355', '4616']));
  assert.equal(pages.flatMap(p => p.lines).filter(l => l.name === 'FH FRANCE').length, 1);
});

test('extra buses and the four-coaster limit respect the two stops', () => {
  assert.deepEqual(sheet([group('A', 26)]), ['#COASTER-1 A 21', '#COASTER-2 A 5']);
  assert.deepEqual(sheet([group('A', 21)]), ['#COASTER-1 A 21']);
  assert.deepEqual(sheet([group('A', 84)]).length, 4);
  assert.deepEqual(sheet([group('A', 85)]), ['#BUS-1 A 45', '#BUS-2 A 40']);
  const groups = [group('VANA', 54), group('CHAIRMAN', 8), group('UAE', 40), group('ZIYARAT', 41), group('EZZI', 20), group('ALMAS', 12),
    group('KUWAIT', 4), group('KERAI', 4)];
  assert.equal(loadVehicles(groups).filter(p => !isCoaster(p)).length, 3);
  assert.equal(loadVehicles(groups, 4).filter(p => !isCoaster(p)).length, 4);
  assert.ok(sheet(groups).join().includes('ZIYARAT SHOHADA'));
  assert.ok(sheet(groups).join().includes('EZZI TOURS'));
});

test('every split keeps all pax and never goes past the limit', () => {
  let seed = 5;
  const random = (n: number) => 1 + (seed = seed * 16807 % 2147483647) % n;
  for (let i = 0; i < 2000; i++) {
    const groups = Array.from({ length: random(12) }, (_, g) => group('G' + g, ...Array.from({ length: random(4) }, () => random(i % 2 ? 60 : 9))));
    const pax = groups.reduce((n, g) => n + g.pax, 0), buses = i % 3 ? undefined : random(5) - 1;
    const pages = loadVehicles(groups, buses);
    assert.equal(pages.reduce((n, p) => n + paxOf(p), 0), pax);
    assert.ok(pages.filter(isCoaster).length <= COASTERS);
    for (const g of groups) {
      const rides = pages.filter(p => p.lines.some(l => l.name === g.name));
      assert.equal(new Set(rides.map(isCoaster)).size, 1);
    }
    assert.ok(pages.every(p => paxOf(p) <= seatsOf(p.label) && p.lines.every(l => Number(l.pax) > 0)));
  }
});

test('the PDF of the bookings has a page per booked vehicle and leaves out people not booked', () => {
  const day = job('2026-12-28', [['Shahi', 50, '1'], ['Shahi', 30, '2'], ['Ezzi', 9, '3'], ['Kerai', 4, '4']]);
  const line = (vehicle: string, driver: string, tours: string[], more = {}) => ({ job: day.key, vehicle, driver, tours, qty: 1, ...more }) as Allocation;
  const show = (lines: Allocation[]) => bookedPages(day, lines).map(p => `${p.label} ${p.lines.map(l => `${l.name} ${l.pax} (${l.codes})`).join(', ')} ${p.driver}`.trim());
  assert.deepEqual(show([line('coaster', 'ammar', ['2'], { split: { 2: 18 } }), line('coaster', 'faiz', ['2', '3'], { split: { 2: 12 } }), line('bus', 'ammar', ['1']),
    { ...line('bus', 'ammar', ['4']), job: 'kn|2026-12-29' }]),
  ['#BUS-1 SHAHI 50 (1)', '#COASTER-1 SHAHI 12 (2), EZZI TOURS 9 (3) فراس', '#COASTER-2 SHAHI 18 (2)']);
  assert.deepEqual(show([line('hiace', 'faiz', ['3'], { faiz: { driver: 'رائد' } })]), ['#HIACE-1 EZZI TOURS 9 (3) رائد']);
  assert.deepEqual(show([line('bus', 'ammar', ['1', '2'], { qty: 2 })]), ['#BUS-1 SHAHI 50 (1)', '#BUS-2 SHAHI 30 (2)']);
  assert.deepEqual(show([line('coaster', 'ammar', ['3', '4']), line('bus', 'ammar', [], { qty: 2 })]),
    ['#BUS-1 SHAHI 50 (1)', '#BUS-2 SHAHI 30 (2)', '#COASTER-1 EZZI TOURS 9 (3), KERAI 4 (4)']);
  assert.deepEqual(show([line('taxi', 'ammar', [])]), ['#TAXI-1 SHAHI 80 (1/2), EZZI TOURS 9 (3), KERAI 4 (4)']);
  assert.deepEqual(['#HIACE-1', '#COASTER 28-1', '#COASTER-1', 'باص', '#7'].map(seatsOf), [14, 28, 21, 45, 21]);
});

test('booked coasters without tour IDs are filled as the Pax Grouper does, every group together', () => {
  // 1/1/2027, booked as 3 Faiz and 2 hired coasters. Mumbai has 22 people for 21 seats, so one of them rides elsewhere.
  const day = job('2027-01-01', [['Babji', 2, '4389'], ['Babji', 5, '4390'], ['Burhani', 4, '2406'], ['FH KUWAIT', 9, '4362'], ['FH KUWAIT', 3, '4827'],
    ['FH KUWAIT', 3, '4871'], ['FH MUMBAI', 11, '3765'], ['FH MUMBAI', 3, '4689'], ['FH MUMBAI', 4, '4765'], ['FH MUMBAI', 4, '4769'], ['Golden', 8, '4456'],
    ['Hakimi', 6, '4211'], ['Hakimi', 8, '4530'], ['Hakimi', 2, '4767'], ['Huseni', 3, '4441'], ['Najmi', 7, '3859'], ['Qafla-e-hussaini53', 2, '4224'],
    ['Qafla-e-hussaini53', 4, '4225'], ['Saif', 2, '4795'], ['Sns', 4, '3548'], ['Zavvare', 4, '4188']]);
  const line = (vehicle: string, qty: number) => ({ job: day.key, vehicle, driver: 'faiz', tours: [], qty }) as unknown as Allocation;
  const show = (...lines: Allocation[]) => bookedPages(day, lines).map(p => p.lines.map(l => `${l.name} ${l.pax}`).join(', '));
  assert.deepEqual(show(line('coaster', 2), line('coaster', 3)), ['FH MUMBAI 21', 'HAKIMI 16, BURHANI 4, FH MUMBAI 1', 'FH KUWAIT 15, QAFLA-E-HUSSAINI53 6',
    'GOLDEN 8, BABJI 7, SNS 4, SAIF 2', 'NAJMI 7, ZAVVARE 4, HUSENI 3']);
  assert.ok(show(line('coaster', 3), line('bus', 1)).some(p => p.includes('FH MUMBAI 22')), 'the bus takes the group that no coaster can');
  assert.ok(show(line('coaster', 7)).every(Boolean), 'no booked vehicle is left empty when there is one more than needed');
});

test('the PDF points at each of its objects', () => {
  assert.equal(pdfName('2026-12-23'), 'SUBVENUE_NAJAF_2026_DEC023.pdf');
  const jpeg = new Uint8Array([255, 216, 200, 255, 217]);
  const pdf = Buffer.from(pdfOf([{ jpeg, w: 2, h: 1 }, { jpeg, w: 2, h: 1 }])).toString('latin1');
  const offsets = [...pdf.matchAll(/^(\d{10}) 00000 n $/gm)].map(m => Number(m[1]));
  assert.equal(offsets.length, 8);
  offsets.forEach((o, i) => assert.ok(pdf.startsWith(`${i + 1} 0 obj`, o)));
  assert.ok(pdf.startsWith('xref', Number(pdf.match(/startxref\n(\d+)/)![1])));
});
