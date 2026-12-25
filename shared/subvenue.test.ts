import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COASTERS, OVER } from './najaf.ts';
import { hire, planTransfer, sum, type Part } from './subvenue.ts';

const list = (...tours: [group: string, ...pax: number[]][]): Part[] => tours.flatMap(([group, ...pax]) => pax.map((n, i) => ({ code: group + i, group, pax: n })));
const loads = (tours: Part[], coasters = COASTERS) => planTransfer(tours, coasters).map(l => `${l.faiz ? 'faiz' : l.vehicle} ${sum(l.tours)}`);

test('25/12: whole tours fill three Faiz coasters and one bus takes the 50', () => {
  const day = list(['MUMBAI', 50, 11], ['AMERICA', 3], ['FRANCE', 7, 2, 3, 1, 2, 3], ['KENYA', 11], ['UAE', 1], ['SHAHI', 2], ['ALMAS', 7], ['KUWAIT', 2, 5], ['UK', 3]);
  const plan = planTransfer(day, 4);
  assert.deepEqual(loads(day), ['faiz 21', 'faiz 21', 'faiz 21', 'bus 50']);
  assert.ok(plan.some(l => l.tours.filter(t => t.group === 'FRANCE').length === 6), 'a group rides together when it can');
});

test('coasters first, then only what is needed', () => {
  assert.deepEqual(loads(list(['A', 10, 11, 3])), ['faiz 21', 'faiz 3'], 'a small day uses few coasters');
  assert.deepEqual(loads(list(['A', 20, 20, 20, 20], ['B', 2, 2, 2, 2])), ['faiz 22', 'faiz 22', 'faiz 22', 'faiz 22'], 'up to 3 over before hiring');
  assert.deepEqual(loads(list(['A', 21, 21, 21, 21], ['B', 15])), ['faiz 21', 'faiz 21', 'faiz 21', 'faiz 21', 'coaster 15'], 'sometimes one coaster is enough');
  assert.deepEqual(loads(list(['A', 38], ['B', 14, 13, 12], ['C', 14])), ['faiz 24', 'faiz 24', 'faiz 24', 'faiz 19'], 'a tour is divided when that saves a hire');
  assert.deepEqual(loads(list(['A', 48], ['B', 28], ['C', 14, 6], ['D', 5])), ['faiz 21', 'faiz 21', 'faiz 21', 'faiz 20', 'coaster 18'], 'nobody is split off to fill one seat');
  assert.deepEqual(loads(list(['A', 30, 30]), 0), ['bus 50', 'coaster 10']);
  assert.deepEqual([24, 25, 53, 54, 77, 78, 106].map(n => hire(n).join('+')), ['coaster', 'bus', 'bus', 'bus+coaster', 'bus+coaster', 'bus+bus', 'bus+bus']);
  assert.deepEqual(planTransfer([], 4), []);
});

test('every plan carries everyone, inside the limits, with the coasters as full as can be', () => {
  let seed = 7;
  const random = (n: number) => 1 + (seed = seed * 16807 % 2147483647) % n;
  for (let i = 0; i < 1500; i++) {
    const day = list(...Array.from({ length: random(9) }, (_, g) => ['G' + g, ...Array.from({ length: random(3) }, () => random(i % 2 ? 60 : 12))] as [string, ...number[]]));
    const coasters = random(5) - 1, plan = planTransfer(day, coasters), people = sum(day);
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
