/**
 * Which tour rides in which vehicle, Karbala → Najaf. The four Faiz coasters are filled first, as near 21 as whole
 * tours allow, and buses or a coaster are hired only for the people left over. A tour is divided only when that hires less.
 */
import { vehicle } from './catalog.ts';
import { OVER, take } from './najaf.ts';
import type { TourRow } from './types.ts';

export type Part = Pick<TourRow, 'code' | 'group' | 'pax'>;
export interface Load { vehicle: 'bus' | 'coaster'; faiz: boolean; tours: Part[] }

const BUS = vehicle('bus').seats, COASTER = vehicle('coaster').seats;
export const sum = (parts: { pax: number }[]) => parts.reduce((n, p) => n + p.pax, 0);

interface Item { pax: number; tours: Part[] }
interface Packed { total: number; slots: Item[] } // fullest vehicle first

/** Every total that whole items can reach in these vehicles, one way for each. Exact, since the seats are few. */
function pack(items: Item[], vehicles: number, cap: number): Packed[] {
  const empty = Array.from({ length: vehicles }, () => ({ pax: 0, tours: [] as Part[] }));
  const seen = new Map<number, Packed>([[0, { total: 0, slots: empty }]]);
  for (const item of [...items].sort((a, b) => b.pax - a.pax)) {
    for (const s of [...seen.values()]) for (let i = 0; i < vehicles; i++) {
      const load = s.slots[i].pax + item.pax;
      if (load > cap || (i && s.slots[i - 1].pax === s.slots[i].pax)) continue;
      const slots = [...s.slots];
      let at = i;
      for (; at && slots[at - 1].pax < load; at--) slots[at] = slots[at - 1];
      slots[at] = { pax: load, tours: [] };
      const key = slots.reduce((k, x) => k * (cap + 1) + x.pax, 0);
      if (seen.has(key)) continue;
      slots[at].tours = [...s.slots[i].tours, ...item.tours];
      seen.set(key, { total: s.total + item.pax, slots });
      if (s.total + item.pax === vehicles * cap) return [...seen.values()];
    }
  }
  return [...seen.values()];
}

const best = (all: Packed[], better: (a: Packed, b: Packed) => boolean) => all.reduce((a, b) => better(b, a) ? b : a);
/** More people first, then the fullest vehicles, so a small day uses as few coasters as it can. */
const fuller = (a: Packed, b: Packed) => {
  if (a.total !== b.total) return a.total > b.total;
  const i = a.slots.findIndex((s, n) => s.pax !== b.slots[n].pax);
  return i >= 0 && a.slots[i].pax > b.slots[i].pax;
};

const alone = (parts: Part[]): Item[] => parts.map(p => ({ pax: p.pax, tours: [p] }));
/** The tours of one group as a single item, when one coaster holds them all. */
function together(parts: Part[]): Item[] {
  const groups = new Map<string, Part[]>();
  for (const p of parts) groups.set(p.group, [...groups.get(p.group) ?? [], p]);
  return [...groups.values()].flatMap(g => sum(g) <= COASTER ? [{ pax: sum(g), tours: g }] : alone(g));
}

/** The vehicles to hire for this many people: buses, and one coaster when it is enough for the last of them. */
export function hire(pax: number): Load['vehicle'][] {
  const buses = Math.floor(pax / (BUS + OVER)), rest = pax % (BUS + OVER);
  return [...Array<'bus'>(buses).fill('bus'), ...rest ? [rest <= COASTER + OVER ? 'coaster' as const : 'bus' as const] : []];
}
const cost = (pax: number) => hire(pax).reduce((n, v) => n + (v === 'bus' ? 2 : 1), 0); // a bus costs about two coasters

export function planTransfer(tours: Part[], coasters: number): Load[] {
  const parts = tours.filter(p => p.pax > 0), people = sum(parts);
  const kept = best(pack(together(parts), coasters, COASTER), fuller), any = best(pack(alone(parts), coasters, COASTER), fuller);
  let slots = (kept.total === any.total ? kept : any).slots;
  if (any.total < people && people <= coasters * (COASTER + OVER)) {
    // up to 3 over the seats is allowed before anything is hired
    for (const items of [alone(parts), together(parts)]) {
      const all = pack(items, coasters, COASTER + OVER).filter(p => p.total === people);
      if (all.length) slots = best(all, (a, b) => a.slots[0].pax < b.slots[0].pax).slots;
    }
  }
  const on = new Set(slots.flatMap(s => s.tours));
  let left = parts.filter(p => !on.has(p));
  const room = (cap: number) => slots.reduce((n, s) => n + Math.max(0, cap - s.pax), 0);
  const after = (cap: number) => cost(Math.max(0, sum(left) - room(cap)));
  const cap = sum(left) <= room(COASTER + OVER) && after(COASTER) > 0 ? COASTER + OVER : COASTER;
  // a gap of 3 seats or fewer is not worth dividing a tour for, unless filling it saves a hire
  const wide = slots.reduce((n, s) => n + (cap - s.pax > OVER ? cap - s.pax : 0), 0);
  const gap = cost(Math.max(0, sum(left) - wide)) === after(cap) ? OVER : 0;
  if (after(cap) < cost(sum(left))) for (const s of [...slots].reverse()) { // the emptiest first, to divide less
    const free = Math.min(cap - s.pax, sum(left));
    if (free <= 0 || cap - s.pax <= gap) continue;
    const [more, rest] = take(left, free);
    left = rest;
    slots = slots.map(x => x === s ? { pax: s.pax + free, tours: [...s.tours, ...more] } : x);
  }
  slots = [...slots].sort((x, y) => y.pax - x.pax);

  const loads: Load[] = slots.filter(s => s.pax).map(s => ({ vehicle: 'coaster', faiz: true, tours: s.tours }));
  const hired = hire(sum(left));
  const most = (v: Load['vehicle']) => vehicle(v).seats + OVER;
  for (const [i, v] of hired.entries()) {
    const must = sum(left) - hired.slice(i + 1).reduce((n, x) => n + most(x), 0); // more than the later vehicles can carry
    let mine = left;
    if (sum(left) > most(v)) {
      const seats = vehicle(v).seats, full = best(pack(alone(left), 1, seats), fuller);
      const over = pack(alone(left), 1, most(v)).filter(p => p.total >= must).sort((a, b) => a.total - b.total)[0];
      const whole = full.total >= must ? full : over;
      mine = whole ? whole.slots[0].tours : take(left, Math.max(must, seats))[0];
      left = whole ? left.filter(p => !mine.includes(p)) : take(left, Math.max(must, seats))[1];
    }
    loads.push({ vehicle: v, faiz: false, tours: mine });
  }
  return loads;
}
