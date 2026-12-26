import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COASTERS, OVER } from './najaf.ts';
import { mixedStops, planTransfer, refreshDraft, sum, type Ride, type Part } from './subvenue.ts';

const list = (...tours: [group: string, ...pax: number[]][]): Part[] => tours.flatMap(([group, ...pax]) => pax.map((n, i) => ({ code: group + i, group, pax: n })));
const loads = (tours: Part[], coasters = COASTERS) => planTransfer(tours, coasters).map(l => `${l.faiz ? 'faiz' : l.vehicle} ${sum(l.tours)}`);

test('25/12: all 61 Mumbai passengers board at one stop, France rides together', () => {
  const day = list(['MUMBAI', 50, 11], ['AMERICA', 3], ['FRANCE', 7, 2, 3, 1, 2, 3], ['KENYA', 11], ['UAE', 1], ['SHAHI', 2], ['ALMAS', 7], ['KUWAIT', 2, 5], ['UK', 3]);
  const plan = planTransfer(day, 4);
  assert.deepEqual(mixedStops(plan, new Map()), []);
  assert.equal(plan.filter(l => !l.faiz).length, 1);
  assert.equal(plan.filter(l => l.tours.some(t => t.group === 'MUMBAI')).length, 3);
  assert.ok(plan.some(l => l.tours.filter(t => t.group === 'FRANCE').length === 6), 'a group rides together when it can');
});

test('coasters first, then only what is needed', () => {
  assert.deepEqual(loads(list(['A', 10, 11, 3])), ['faiz 24'], 'a small day uses few coasters');
  assert.deepEqual(loads(list(['A', 20, 20, 20, 20], ['B', 2, 2, 2, 2])), ['faiz 24', 'faiz 24', 'faiz 20', 'faiz 20'], 'up to 3 over before hiring');
  assert.deepEqual(loads(list(['A', 21, 21, 21, 21], ['B', 15])), ['faiz 21', 'faiz 21', 'faiz 21', 'faiz 21', 'coaster 15'], 'sometimes one coaster is enough');
  assert.deepEqual(loads(list(['A', 38], ['B', 14, 13, 12], ['C', 14])), ['faiz 23', 'faiz 23', 'faiz 23', 'faiz 22'], 'a tour is divided when that saves a hire');
  assert.deepEqual(loads(list(['A', 48], ['B', 28], ['C', 14, 6], ['D', 5])), ['faiz 24', 'faiz 24', 'faiz 24', 'faiz 20', 'coaster 9'], 'nobody is split off to fill one seat');
  assert.deepEqual(loads(list(['A', 30, 30]), 0), ['bus 30', 'bus 30']);
  assert.deepEqual([24, 25, 53, 54, 77, 78, 106].map(n => planTransfer(list(['A', n]), 0).map(l => l.vehicle).join('+')),
    ['coaster', 'bus', 'bus', 'bus+bus', 'bus+bus', 'bus+bus', 'bus+bus']);
  assert.deepEqual(planTransfer([], 4), []);
});

test('every plan carries everyone, inside the limits, with the coasters as full as can be', () => {
  let seed = 7;
  const random = (n: number) => 1 + (seed = seed * 16807 % 2147483647) % n;
  for (let i = 0; i < 1500; i++) {
    const day = list(...Array.from({ length: random(9) }, (_, g) => ['G' + g, ...Array.from({ length: random(3) }, () => random(i % 2 ? 60 : 12))] as [string, ...number[]]));
    const coasters = random(5) - 1, plan = planTransfer(day, coasters), people = sum(day);
    assert.deepEqual(mixedStops(plan, new Map()), []);
    const carried = new Map<string, number>();
    for (const l of plan) {
      assert.ok(l.tours.length && l.tours.every(t => t.pax > 0) && new Set(l.tours.map(t => t.code)).size === l.tours.length);
      assert.ok(sum(l.tours) <= (l.vehicle === 'bus' ? 50 : 21) + OVER);
      for (const t of l.tours) carried.set(t.code, (carried.get(t.code) ?? 0) + t.pax);
    }
    assert.deepEqual(day.map(t => carried.get(t.code)), day.map(t => t.pax));
    assert.ok(plan.filter(l => l.faiz).length <= coasters);
    if (people <= coasters * (21 + OVER)) assert.ok(plan.every(l => l.faiz), 'nothing is hired while Faiz can carry everyone');
  }
});

test('FH Karachi stays with already booked passengers even across multiple coasters', () => {
  const day = list(['FH KARACHI', 10, 2, 11, 5, 10], ['FH KUWAIT', 63], ['OTHER', 30]);
  for (const stop of ['bus', 'coaster'] as const) {
    const booked = new Map([['FH KARACHI', stop]]);
    const plan = planTransfer(day, 3, booked);
    const rides = plan.filter(l => l.tours.some(t => t.group === 'FH KARACHI'));
    assert.equal(rides.length, stop === 'bus' ? 1 : 2);
    assert.equal(rides.flatMap(l => l.tours).filter(t => t.group === 'FH KARACHI').length, 5);
    assert.deepEqual(mixedStops(plan, booked), []);
  }
});

test('refresh keeps manual vehicles, split counts, empty slots and driver through changes', () => {
  const [a, b, c] = list(['A', 30], ['B', 10], ['C', 5]);
  const draft: Ride[] = [
    { vehicle: 'coaster', driver: 'faiz', faiz: true, tours: [{ ...a, pax: 20 }] },
    { vehicle: 'coaster', driver: 'ayad', faiz: false, tours: [b, { ...a, pax: 10 }] },
    { vehicle: 'bus', driver: 'safa', faiz: false, tours: [] },
  ];
  assert.deepEqual(refreshDraft(draft, [b, a], 1, new Map()), draft);
  assert.deepEqual(refreshDraft(draft, [b, a], 0, new Map()), draft, 'a new booking cannot turn Faiz into a paid hire');
  const next = refreshDraft(draft, [c, { ...a, pax: 31 }], 1, new Map());
  assert.deepEqual(next.map(l => [l.driver, sum(l.tours)]), [['faiz', 21], ['ayad', 15], ['safa', 0]]);
  assert.deepEqual(mixedStops(next, new Map([['A', 'bus']])), ['A']);
  assert.equal(sum(refreshDraft(draft, [{ ...a, pax: 12 }], 1, new Map()).flatMap(l => l.tours)), 12);
});
