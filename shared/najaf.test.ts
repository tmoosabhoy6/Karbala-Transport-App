import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COASTERS, fewestBuses, fleet, loadVehicles, OVER, paxOf, pdfName, readList, seatsOf, type Found } from './najaf.ts';
import { pdfOf } from './pdf.ts';
import type { Job } from './types.ts';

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

test('25/12 as the desk made it: one bus and the four Faiz coasters', () => {
  // the desk's own numbers: Mumbai 60 and UK 4 where the message had 61 and 3
  const list = [group('MUMBAI', 50, 10), group('FRANCE', 2, 3, 7, 1, 3, 2), group('KENYA', 11), group('KUWAIT', 2, 5), group('ALMAS', 7),
    group('AMERICA', 3), group('SHAHI', 2), group('UK', 4)];
  assert.deepEqual(sheet(list), ['#BUS-1 MUMBAI 50', '#COASTER-1 MUMBAI 10, FRANCE 11', '#COASTER-2 FRANCE 7, KENYA 11', '#COASTER-3 KUWAIT 7, ALMAS 7',
    '#COASTER-4 AMERICA 3, SHAHI 2, UK 4']);
  assert.deepEqual(loadVehicles(list).map(p => p.driver), ['', 'فراس', 'ابراهيم', 'عباس', 'وسام']);
  assert.equal(loadVehicles(list)[2].lines[0].codes, 'FRANCE4/FRANCE0/FRANCE5', 'the other 7 are whole tours');
  const pages = loadVehicles(readList(MESSAGE, jobs, '2026-12-25').groups);
  assert.deepEqual(pages.map(p => [p.label, paxOf(p)]), [['#BUS-1', 50], ['#COASTER-1', 21], ['#COASTER-2', 19], ['#COASTER-3', 14], ['#COASTER-4', 8]]);
  assert.equal(pages[0].lines[0].codes, '2355');
});

test('23/12 as the desk made it: two buses and the four coasters', () => {
  assert.deepEqual(sheet([group('VANA', 54), group('CHAIRMAN', 8), group('UAE', 40), group('ZIYARAT', 41), group('EZZI', 20), group('ALMAS', 12),
    group('KUWAIT', 4), group('KERAI', 4)]), ['#BUS-1 VANA 50', '#BUS-2 VANA 4, CHAIRMAN 8, UAE 40', '#COASTER-1 ZIYARAT SHOHADA 21', '#COASTER-2 ZIYARAT SHOHADA 20',
    '#COASTER-3 EZZI TOURS 20', '#COASTER-4 ALMAS 12, KUWAIT 4, KERAI 4']);
});

test('a bus is hired only when four coasters, 3 over each, are not enough', () => {
  assert.deepEqual(fleet(24), { buses: 0, coasters: 1 });
  assert.deepEqual(fleet(96), { buses: 0, coasters: 4 });
  assert.deepEqual(fleet(97), { buses: 1, coasters: 4 });
  assert.deepEqual(fleet(112, 0), { buses: 1, coasters: 4 }, 'never a fifth coaster');
  assert.deepEqual(fleet(112, 2), { buses: 2, coasters: 1 });
  assert.deepEqual(sheet([group('A', 26)]), ['#COASTER-1 A 21', '#COASTER-2 A 5']);
});

test('every split keeps all pax and never goes past the limit', () => {
  let seed = 5;
  const random = (n: number) => 1 + (seed = seed * 16807 % 2147483647) % n;
  for (let i = 0; i < 2000; i++) {
    const groups = Array.from({ length: random(12) }, (_, g) => group('G' + g, ...Array.from({ length: random(4) }, () => random(i % 2 ? 60 : 9))));
    const pax = groups.reduce((n, g) => n + g.pax, 0), buses = i % 3 ? undefined : random(5) - 1;
    const pages = loadVehicles(groups, buses), f = fleet(pax, buses);
    assert.equal(pages.reduce((n, p) => n + paxOf(p), 0), pax);
    assert.ok(pages.length <= f.buses + f.coasters && f.coasters <= COASTERS && f.buses >= fewestBuses(pax));
    assert.ok(pages.every(p => paxOf(p) <= seatsOf(p.label) + OVER && p.lines.every(l => Number(l.pax) > 0)));
  }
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
