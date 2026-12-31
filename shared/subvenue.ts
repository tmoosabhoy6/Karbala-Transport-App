import { vehicle, type DriverId } from './catalog.ts';
import type { TourRow } from './types.ts';

/** Most people the desk puts in a sub-venue bus. Nobody rides over the seats, in a bus or a coaster. */
export const COASTERS = 4, BUS = 45;
export type Part = Pick<TourRow, 'code' | 'group' | 'pax'>;
export interface Load { vehicle: 'bus' | 'coaster'; faiz: boolean; tours: Part[] }
export type Ride = Load & { driver: DriverId; muraja?: boolean };
export const canMuraja = (driver: string, vehicle: string) =>
  driver === 'ammar' && (vehicle === 'coaster' || vehicle === 'coaster28');
export const sum = (parts: { pax: number }[]) => parts.reduce((n, p) => n + p.pax, 0);
const COASTER = vehicle('coaster').seats;

export const groupKey = (group: string) => group.trim().toUpperCase();
type Stop = Load['vehicle'];
const room = (stop: Stop) => stop === 'bus' ? BUS : COASTER;

/** A group can use several vehicles, but everybody must board at the same stop.
 * For each possible coaster total keep the combination needing the fewest group divisions. */
function stops(groups: Part[][], free: number, booked: Map<string, Stop>, pdfBuses?: number) {
  let choices = new Map([[0, { divisions: 0, on: new Set<Part[]>() }]]);
  const people = sum(groups.flat());
  const reserved = sum(groups.filter(g => booked.get(groupKey(g[0].group)) === 'coaster').flat());
  const limit = pdfBuses == null ? Math.max(reserved, (free + 1) * COASTER) : free * COASTER;
  for (const group of groups) {
    const pax = sum(group), fixed = booked.get(groupKey(group[0].group));
    const next = new Map<number, { divisions: number; on: Set<Part[]> }>();
    for (const [total, choice] of choices) for (const stop of ['bus', 'coaster'] as const) {
      if (fixed && fixed !== stop) continue;
      const coaster = stop === 'coaster', count = total + (coaster ? pax : 0);
      if (count > limit) continue;
      const divisions = choice.divisions + Math.ceil(pax / room(stop)) - 1;
      if (divisions >= (next.get(count)?.divisions ?? Infinity)) continue;
      next.set(count, { divisions, on: coaster ? new Set([...choice.on, group]) : choice.on });
    }
    choices = next;
  }

  return [...choices].map(([pax, { divisions, on }]) => {
    const buses = Math.ceil((people - pax) / BUS), coasters = Math.ceil(pax / COASTER);
    const hired = Math.max(0, coasters - free);
    // A bus costs about two coasters.
    const cost = pdfBuses == null ? 2 * buses + hired : Math.max(buses, pdfBuses);
    return { on, buses, coasters, cost, hires: buses + hired, divisions, pax };
  }).sort((a, b) => a.cost - b.cost || (pdfBuses != null ? b.buses - a.buses : a.hires - b.hires)
    || a.divisions - b.divisions || b.pax - a.pax)[0];
}

/** Choose whole tour IDs in the space available, splitting one only if the remaining vehicles require it. */
function take(parts: Part[], min: number, max: number): [Part[], Part[]] {
  const ways = new Map<number, Part[]>([[0, []]]);
  for (const p of parts) for (const [n, picked] of [...ways]) {
    if (n + p.pax <= max && !ways.has(n + p.pax)) ways.set(n + p.pax, [...picked, p]);
  }
  const n = Math.max(...ways.keys()), picked = ways.get(n)!;
  const rest = parts.filter(p => !picked.includes(p));
  if (n < min) {
    const extra = max - n;
    picked.push({ ...rest[0], pax: extra });
    rest[0] = { ...rest[0], pax: rest[0].pax - extra };
  }
  return [picked, rest];
}

function fill(groups: Part[][], vehicle: Stop, count: number, free: number): Load[] {
  const slots = Array.from({ length: count }, (): Part[] => []);
  const left = (slot: Part[]) => room(vehicle) - sum(slot);
  for (let parts of groups) {
    while (parts.length) {
      const pax = sum(parts);
      const byRoom = [...slots].sort((a, b) => left(b) - left(a));
      const slot = byRoom.findLast(s => left(s) >= pax);
      if (slot) {
        slot.push(...parts);
        break;
      }
      // Use the fewest vehicles that can take this group, leaving enough room for its last part.
      const [first, ...others] = byRoom;
      let min = pax;
      for (const slot of others) {
        if (min <= left(first)) break;
        min -= left(slot);
      }
      const [picked, rest] = take(parts, min, left(first));
      first.push(...picked);
      parts = rest;
    }
  }
  return slots.filter(s => s.length).sort((a, b) => sum(b) - sum(a))
    .map((tours, i) => ({ vehicle, faiz: vehicle === 'coaster' && i < free, tours }));
}

const byGroup = (tours: Part[]) => {
  const groups = new Map<string, Part[]>();
  for (const p of tours) if (p.pax > 0) groups.set(groupKey(p.group), [...groups.get(groupKey(p.group)) ?? [], p]);
  return [...groups.values()].sort((a, b) => sum(b) - sum(a));
};

/** The same "random" numbers every time, so a list always gives the same vehicles. */
const dice = (seed: number) => () => {
  seed = seed + 0x6d2b79f5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 2 ** 32;
};
/** The tightest vehicle with room for everybody, or -1. */
const tightest = (free: number[], pax: number) => free.reduce((best, n, i) => n >= pax && (best < 0 || n < free[best]) ? i : best, -1);
/** The first vehicle with room for everybody, else the one with the most room. */
const roomiest = (free: number[], pax: number) => {
  const fits = free.findIndex(n => n >= pax);
  return fits < 0 ? free.indexOf(Math.max(...free)) : fits;
};

/** Who rides in each vehicle, by the engine of the desk's Pax Grouper (pax-grouper-1.ai.studio): the same list gives the same split.
 * A group is divided only when it is bigger than a vehicle or the seats leave no other way, and its tour IDs stay whole where they can.
 * Two things the Pax Grouper does not have: vehicles of different sizes, and people in every vehicle when one more than needed is booked. */
export function pack(tours: Part[], seats: number[]): Part[][] {
  const groups = byGroup(tours), people = sum(groups.flat()), all = seats.reduce((n, s) => n + s, 0);
  const over = Math.max(0, Math.ceil((people - all) / seats.length)); // too few seats: the same extra in each vehicle
  const order = seats.map((_, i) => i).sort((a, b) => seats[b] - seats[a]);
  const limit = order.map(i => seats[i] + over), spare = all - people >= Math.min(...seats);
  /** Pax of each group in each vehicle. */
  const share = groups.map(() => limit.map(() => 0));

  // A group bigger than a vehicle fills whole ones; what is left of it rides like any other group.
  let full = 0;
  const parts: { group: number; pax: number }[] = [];
  groups.forEach((g, group) => {
    let pax = sum(g);
    for (; full < limit.length && pax >= limit[full]; full++) { share[group][full] = limit[full]; pax -= limit[full]; }
    if (pax) parts.push({ group, pax });
  });
  if (parts.length) {
    const open = limit.slice(full), random = dice(42197), pick = (n: number) => Math.floor(random() * n);
    const rate = (at: number[]) => {
      const load = open.map(() => 0);
      at.forEach((v, i) => { load[v] += parts[i].pax; });
      let excess = 0, used = 0, empty = 0;
      open.forEach((n, v) => {
        if (load[v]) used++;
        if (load[v] > n) excess += load[v] - n;
        else if (load[v] || spare) empty += (n - load[v]) ** 2;
      });
      return { cost: excess * 1e6 + (spare ? empty * 0.1 : used * 100 - empty * 0.1), excess, load };
    };
    let best: number[] = [], bestCost = Infinity;
    const keep = (at: number[], cost = rate(at).cost) => { if (cost < bestCost) { bestCost = cost; best = [...at]; } };
    const place = (size: number[]) => {
      const at: number[] = [], free = [...open];
      for (const i of parts.map((_, i) => i).sort((a, b) => size[b] - size[a])) {
        const fits = tightest(free, parts[i].pax);
        at[i] = fits < 0 ? free.indexOf(Math.max(...free)) : fits;
        free[at[i]] -= parts[i].pax;
      }
      keep(at);
    };
    place(parts.map(p => p.pax));
    for (let i = 0; i < 40; i++) place(parts.map(p => p.pax + (random() - 0.5) * 4));

    // Then move and swap groups between vehicles, taking a worse step now and then, to get out of a poor first split.
    if (parts.length > 1 && open.length > 1) {
      const at = [...best], riding: number[][] = open.map(() => []), steps = Math.min(4000, Math.max(1500, parts.length * 150));
      at.forEach((v, i) => riding[v].push(i));
      let now = rate(at);
      for (let step = 0; step < steps; step++) {
        const heat = 200 * 0.005 ** (step / steps), from = pick(open.length);
        if (!riding[from].length) continue;
        let to = pick(open.length);
        if (to === from) to = (from + 1) % open.length;
        const swap = random() >= 0.5;
        if (swap && !riding[to].length) continue;
        const i = pick(riding[from].length), a = riding[from][i];
        const k = swap ? pick(riding[to].length) : -1, b = swap ? riding[to][k] : -1;
        const more = parts[a].pax - (swap ? parts[b].pax : 0);
        if (swap && !more || !now.excess && (now.load[to] + more > open[to] || now.load[from] - more > open[from])) continue;
        at[a] = to;
        if (swap) at[b] = from;
        const next = rate(at), worse = next.cost - now.cost;
        if (worse <= 0 || worse < 500 && random() < Math.exp(-worse / heat)) {
          now = next;
          if (swap) { riding[from][i] = b; riding[to][k] = a; }
          else { riding[from][i] = riding[from].at(-1)!; riding[from].pop(); riding[to].push(a); }
          if (now.cost < bestCost - 1e-6) keep(at, now.cost);
        } else {
          at[a] = from;
          if (swap) at[b] = to;
        }
      }
    }

    // Whoever is still over the seats moves to the free ones: the smallest group that is enough, or part of it.
    const riding = open.map((_, v) => parts.filter((_, i) => best[i] === v).map(p => ({ ...p })));
    const left: typeof parts = [];
    riding.forEach((on, v) => {
      on.sort((a, b) => a.pax - b.pax);
      for (let excess = sum(on) - open[v]; excess > 0;) {
        const i = Math.max(0, on.findIndex(p => p.pax >= excess)), pax = Math.min(on[i].pax, excess);
        left.push({ ...on[i], pax });
        excess -= pax;
        if (!(on[i].pax -= pax)) on.splice(i, 1);
      }
    });
    const free = open.map((n, v) => n - sum(riding[v]));
    for (const p of left.sort((a, b) => b.pax - a.pax)) while (p.pax) {
      const v = roomiest(free, p.pax), pax = Math.min(p.pax, free[v]);
      riding[v].push({ ...p, pax });
      free[v] -= pax;
      p.pax -= pax;
    }
    riding.forEach((on, v) => on.forEach(p => { share[p.group][full + v] += p.pax; }));
  }

  const loads: Part[][] = seats.map(() => []);
  groups.forEach((g, n) => divide(g, share[n], dice(9187 + n)).forEach((on, v) => loads[order[v]].push(...on)));
  return loads.map(on => {
    const total = new Map(byGroup(on).map(g => [groupKey(g[0].group), sum(g)]));
    return on.sort((a, b) => total.get(groupKey(b.group))! - total.get(groupKey(a.group))!
      || groupKey(a.group).localeCompare(groupKey(b.group)) || b.pax - a.pax);
  });
}

/** Which tour IDs of a group ride in each of its vehicles, whole where they can. */
function divide(tours: Part[], share: number[], random: () => number): Part[][] {
  const most = Math.max(...share), whole = share.filter(Boolean).length < 2;
  const slots = share.map((_, v) => v).filter(v => share[v]).sort((a, b) => share[b] - share[a]);
  const pieces = [...tours].sort((a, b) => b.pax - a.pax).flatMap(t => {
    const cuts = whole ? 0 : Math.ceil(t.pax / most) - 1;
    return [...Array.from({ length: cuts }, () => ({ ...t, pax: most, cut: true })), { ...t, pax: t.pax - cuts * most, cut: cuts > 0 }];
  });
  let best: number[] = [], bestCost = Infinity;
  const place = (order: number[]) => {
    const at = pieces.map(() => -1), free = slots.map(v => share[v]);
    for (const i of order) if ((at[i] = tightest(free, pieces[i].pax)) >= 0) free[at[i]] -= pieces[i].pax;
    const cost = pieces.reduce((n, p, i) => at[i] < 0 ? n + 100 + p.pax + (p.cut ? 0 : 1000) : n, 0);
    if (cost < bestCost) { bestCost = cost; best = at; }
  };
  const order = pieces.map((_, i) => i);
  place([...order].sort((a, b) => pieces[b].pax - pieces[a].pax));
  place([...order].sort((a, b) => pieces[a].pax - pieces[b].pax));
  for (let n = 0; n < 40 && bestCost; n++) {
    const mixed = [...order];
    for (let i = mixed.length - 1; i > 0; i--) { const k = Math.floor(random() * (i + 1)); [mixed[i], mixed[k]] = [mixed[k], mixed[i]]; }
    place(mixed);
  }
  const rides: Part[][] = share.map(() => []), free = [...share];
  const ride = ({ cut, ...p }: typeof pieces[number], v: number, pax: number) => {
    const same = rides[v].find(t => t.code === p.code);
    if (same) same.pax += pax; else rides[v].push({ ...p, pax });
    free[v] -= pax;
  };
  pieces.forEach((p, i) => { if (best[i] >= 0) ride(p, slots[best[i]], p.pax); });
  for (const p of pieces.filter((_, i) => best[i] < 0).sort((a, b) => a.pax - b.pax)) for (let left = p.pax; left > 0;) {
    const v = slots[roomiest(slots.map(v => free[v]), left)], pax = Math.min(left, free[v]);
    ride(p, v, pax);
    left -= pax;
  }
  return rides;
}

export function planTransfer(tours: Part[], free: number, booked = new Map<string, Stop>(), pdfBuses?: number): Load[] {
  const groups = byGroup(tours);
  const { on, buses, coasters } = stops(groups, free, booked, pdfBuses);
  // The PDF is filled by the Pax Grouper, the desk's plan by whole tour IDs.
  const load = pdfBuses == null ? fill : (groups: Part[][], vehicle: Stop, count: number): Load[] => pack(groups.flat(), Array(count).fill(room(vehicle)))
    .sort((a, b) => sum(b) - sum(a)).map(tours => ({ vehicle, faiz: vehicle === 'coaster', tours }));
  return [...load([...on], 'coaster', coasters, free), ...load(groups.filter(g => !on.has(g)), 'bus', buses, 0)];
}

export function suggest(tours: Part[], free: number, booked: Map<string, Stop>): Ride[] {
  return planTransfer(tours, free, booked).map(l => ({ ...l, driver: l.faiz ? 'faiz' : 'ammar' }));
}

/** Keep the desk's vehicle choices and split counts, using only people still unbooked. */
export function refreshDraft(draft: Ride[], tours: Part[], free: number, booked: Map<string, Stop>): Ride[] {
  const left = new Map(tours.map(p => [p.code, { ...p }]));
  const stops = new Map(booked);
  let available = free;
  const plan = draft.map(ride => {
    if (ride.faiz && available) available--;
    const kept: Part[] = [];
    for (const old of ride.tours) {
      const current = left.get(old.code);
      if (!current?.pax) continue;
      const pax = Math.min(old.pax, current.pax);
      kept.push({ ...current, pax });
      current.pax -= pax;
      const group = groupKey(current.group);
      if (!stops.has(group)) stops.set(group, ride.vehicle);
    }
    return { ...ride, tours: kept };
  });
  const extra: Part[] = [];
  for (const part of left.values()) {
    if (!part.pax) continue;
    const group = groupKey(part.group);
    const fits = plan.filter(r => (!stops.has(group) || r.vehicle === stops.get(group))
      && sum(r.tours) + part.pax <= room(r.vehicle));
    const ride = fits.find(r => r.tours.some(t => t.code === part.code))
      ?? fits.find(r => r.tours.some(t => groupKey(t.group) === group)) ?? fits[0];
    if (!ride) { extra.push(part); continue; }
    stops.set(group, ride.vehicle);
    const prior = ride.tours.find(t => t.code === part.code);
    if (prior) prior.pax += part.pax;
    else ride.tours.push(part);
  }
  return extra.length ? [...plan, ...suggest(extra, available, stops)] : plan;
}

export function mixedStops(plan: { vehicle: Stop; tours: { group: string }[] }[], booked = new Map<string, Stop>()) {
  const seen = new Map(booked), mixed = new Set<string>();
  for (const ride of plan) for (const tour of ride.tours) {
    const group = groupKey(tour.group);
    if (seen.has(group) && seen.get(group) !== ride.vehicle) mixed.add(tour.group);
    seen.set(group, ride.vehicle);
  }
  return [...mixed];
}
