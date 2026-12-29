import assert from 'node:assert/strict';
import { test } from 'node:test';
import { headingRows, parseKrb } from './krb.ts';

const date = '2026-12-23';
const heads = [{ row: 41, date }];
const rows = [
  ['Wednesday, December 23, 2026'],
  ['', 'Tour ID'],
  ['', '', '', '', '', '', '26/11', 'Group A', '', 5, '', '26/12', 'Group B', '', 7],
  ['', '', '', '', '', '', 'Notes', '', '', 'pending'],
];
const total = (j: unknown, o: unknown) => Object.assign(['', 'Total'], { 9: j, 14: o });
const day = (...extra: unknown[][]) => parseKrb([...rows, ...extra], 41, heads)[date];

test('KRB uses the sheet totals, including zero, and falls back only for missing totals', () => {
  const explicit = day(total(0, '1,200'));
  assert.deepEqual([explicit.atraf, explicit.baghdad], [0, 1200]);
  const partial = day(total(' ', '0'));
  assert.deepEqual([partial.atraf, partial.baghdad], [5, 0]);
  const missing = day();
  assert.deepEqual([missing.atraf, missing.baghdad], [5, 7]);
});

test('KRB keeps an older declared total even when some tour details are gone', () => {
  const grid = [['Thursday, December 17, 2026'], ...rows.slice(1), total(12, 9)];
  const past = parseKrb(grid, 1, headingRows(grid))['2026-12-17'];
  assert.deepEqual([past.atraf, past.atrafTours.map(t => t.pax)], [12, [5]]);
  assert.deepEqual([past.baghdad, past.baghdadTours.map(t => t.pax)], [9, [7]]);
});

test('KRB lists Pehli and Wadaa tours, and a bad pax there does not stop the day', () => {
  const { pehliTours, wadaTours, atraf } = day(Object.assign(['', '26/2224', 'FH America', 'Fizzah', '#REF!'], { 16: '26/2163', 17: 'Haashemi', 18: 'Taher', 19: '4' }),
    ['', '', 'LATE'], total(5, 7), ['', '26/9', 'After the total', '', 3]);
  assert.deepEqual(pehliTours, [{ code: '2224', group: 'FH America', leader: 'Fizzah', pax: 0 }]);
  assert.deepEqual(wadaTours, [{ code: '2163', group: 'Haashemi', leader: 'Taher', pax: 4 }]);
  assert.equal(atraf, 5);
});

test('KRB rejects spreadsheet errors and invalid passenger totals', () => {
  assert.throws(() => day(['', '', '', '', '', '', '26/13', 'Group C', '', '#REF!']), /J45/);
  for (const value of ['#REF!', '#N/A', '1,2', 'pending', -1, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => day(total(value, 2)), /J45/);
    assert.throws(() => day(total(2, value)), /O45/);
  }
});

test('KRB refuses stale date positions, missing blocks and duplicate dates', () => {
  const grid = [...rows, total(10, 20), ['Thursday, December 24, 2026'], total(30, 40)];
  const expected = headingRows(grid);
  assert.equal(parseKrb(grid, 1, expected)['2026-12-24'].atraf, 30);
  assert.throws(() => parseKrb([['Tuesday, December 22, 2026'], ...grid.slice(1)], 1, expected), /heading/);
  assert.throws(() => parseKrb([[], ...grid], 1, expected), /heading/);
  assert.throws(() => parseKrb(grid.slice(0, 5), 1, expected), /heading/);
  assert.throws(() => parseKrb(grid.slice(0, 6), 1, expected), /missing tour list/);
  assert.throws(() => parseKrb(grid, 1, expected.slice(0, 1)), /heading/);
  assert.throws(() => parseKrb([...rows, ...rows], 1, headingRows([...rows, ...rows])), /duplicate/);
});
