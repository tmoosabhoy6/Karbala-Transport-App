import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fleet, loadVehicles, OVER, paxOf, pdfName, readList, seatsOf, type Found } from './najaf.ts';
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

test('four coasters first, then full buses, then a coaster only for a remainder of 1–10', () => {
  const loads = (pax: number) => loadVehicles([group('A', pax)]).map(p => [p.label, paxOf(p)]);
  const four = Array.from({ length: 4 }, (_, i) => ['#COASTER-' + (i + 1), 21]);
  assert.deepEqual(loadVehicles([]), []);
  assert.deepEqual(loads(40), four.map(([label]) => [label, 10]));
  assert.deepEqual(loads(84), four);
  assert.deepEqual(loads(85), [...four, ['#COASTER-5', 1]]);
  assert.deepEqual(loads(94), [...four, ['#COASTER-5', 10]]);
  assert.deepEqual(loads(95), [...four, ['#BUS-1', 11]]);
  assert.deepEqual(loads(134), [...four, ['#BUS-1', 50]]);
  assert.deepEqual(loads(144), [...four, ['#BUS-1', 50], ['#COASTER-5', 10]]);
  assert.deepEqual(loads(145), [...four, ['#BUS-1', 50], ['#BUS-2', 11]]);
});

test('25/12: four coasters and one bus by default, with an editable bus count and tour IDs', () => {
  const { groups } = readList(MESSAGE, jobs, '2026-12-25');
  assert.deepEqual(loadVehicles(groups).map(paxOf), [21, 21, 21, 21, 28]);
  const pages = loadVehicles(groups, 2);
  assert.deepEqual(pages.map(p => [p.label, paxOf(p)]), [['#BUS-1', 50], ['#BUS-2', 41], ['#COASTER-1', 21]]);
  assert.deepEqual(pages[0].lines, [{ name: 'FH MUMBAI', pax: '50', codes: '2355' }]);
  assert.deepEqual(pages[2].lines[0], { name: 'FH MUMBAI', pax: '11', codes: '4616' });
});

test('manual bus counts keep the three-passenger allowance', () => {
  const loads = (g: Found, buses = 1) => loadVehicles([g], buses).map(p => [p.label, paxOf(p)]);
  assert.deepEqual(loads(group('A', 53)), [['#BUS-1', 53]]);
  assert.deepEqual(loads(group('A', 24), 0), [['#COASTER-1', 24]]);
  assert.deepEqual(loads(group('A', 55)), [['#BUS-1', 50], ['#COASTER-1', 5]]);
  assert.deepEqual(fleet(183, 2), { buses: 2, coasters: 4 }, 'the desk\'s own sheet of 23/12');
});

test('every split keeps all pax and never goes past the limit', () => {
  let seed = 5;
  const random = (n: number) => 1 + (seed = seed * 16807 % 2147483647) % n;
  for (let i = 0; i < 2000; i++) {
    const groups = Array.from({ length: random(12) }, (_, g) => group('G' + g, ...Array.from({ length: random(4) }, () => random(i % 2 ? 60 : 9))));
    const pax = groups.reduce((n, g) => n + g.pax, 0), buses = i % 3 ? undefined : random(5) - 1;
    const pages = loadVehicles(groups, buses), f = fleet(pax, buses);
    assert.equal(pages.reduce((n, p) => n + paxOf(p), 0), pax);
    if (buses === undefined) assert.equal(pages.length, f.buses + f.coasters);
    else assert.ok(pages.length <= f.buses + f.coasters);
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
