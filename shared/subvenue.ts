import { vehicle, type DriverId } from './catalog.ts';
import type { TourRow } from './types.ts';

export const COASTERS = 4, OVER = 3;
export type Part = Pick<TourRow, 'code' | 'group' | 'pax'>;
export interface Load { vehicle: 'bus' | 'coaster'; faiz: boolean; tours: Part[] }
export type Ride = Load & { driver: DriverId };
export const sum = (parts: { pax: number }[]) => parts.reduce((n, p) => n + p.pax, 0);
const BUS = vehicle('bus').seats, COASTER = vehicle('coaster').seats;
const busMax = BUS + OVER, coasterMax = COASTER + OVER;

export const groupKey = (group: string) => group.trim().toUpperCase();
type Stop = Load['vehicle'];

/** A group can use several vehicles, but everybody must board at the same stop.
 * For each possible coaster total keep the combination needing the fewest group divisions. */
function stops(groups: Part[][], free: number, booked: Map<string, Stop>, pdfBuses?: number) {
  let choices = new Map([[0, { divisions: 0, on: new Set<Part[]>() }]]);
  const people = sum(groups.flat());
  const reserved = sum(groups.filter(g => booked.get(groupKey(g[0].group)) === 'coaster').flat());
  const limit = pdfBuses == null ? Math.max(reserved, (free + 1) * coasterMax) : free * coasterMax;
  for (const group of groups) {
    const pax = sum(group), fixed = booked.get(groupKey(group[0].group));
    const next = new Map<number, { divisions: number; on: Set<Part[]> }>();
    for (const [total, choice] of choices) for (const stop of ['bus', 'coaster'] as const) {
      if (fixed && fixed !== stop) continue;
      const coaster = stop === 'coaster', count = total + (coaster ? pax : 0);
      if (count > limit) continue;
      const divisions = choice.divisions + Math.ceil(pax / (coaster ? coasterMax : busMax)) - 1;
      if (divisions >= (next.get(count)?.divisions ?? Infinity)) continue;
      next.set(count, { divisions, on: coaster ? new Set([...choice.on, group]) : choice.on });
    }
    choices = next;
  }

  return [...choices].map(([pax, { divisions, on }]) => {
    const buses = Math.ceil((people - pax) / busMax), coasters = Math.ceil(pax / coasterMax);
    const hired = Math.max(0, coasters - free);
    const over = Math.max(0, people - pax - buses * BUS) + Math.max(0, pax - Math.max(free, coasters) * COASTER);
    // A bus costs about two coasters. Prefer it to overfilling several coasters for a smaller hire.
    const cost = pdfBuses == null ? 2 * buses + hired + Number(hired > 0 && over > OVER) : Math.max(buses, pdfBuses);
    return { on, buses, coasters, cost, hires: buses + hired, divisions, over, pax };
  }).sort((a, b) => a.cost - b.cost || (pdfBuses != null ? b.buses - a.buses : a.hires - b.hires)
    || a.divisions - b.divisions || a.over - b.over || b.pax - a.pax)[0];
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
  const seats = vehicle === 'bus' ? BUS : COASTER;
  if (!count) return [];
  const pack = (cap: number) => {
    const slots = Array.from({ length: count }, (): Part[] => []);
    const room = (slot: Part[]) => cap - sum(slot);
    for (let parts of groups) {
      while (parts.length) {
        const pax = sum(parts);
        const byRoom = [...slots].sort((a, b) => room(b) - room(a));
        const fits = byRoom.filter(s => room(s) >= pax);
        if (fits.length) {
          const slot = fits.filter(s => sum(s) + pax <= seats).at(-1) ?? fits.at(-1)!;
          slot.push(...parts);
          break;
        }
        // Use the fewest vehicles that can take this group, leaving enough room for its last part.
        const [first, ...others] = byRoom;
        let min = pax;
        for (const slot of others) {
          if (min <= room(first)) break;
          min -= room(slot);
        }
        const [picked, rest] = take(parts, min, room(first));
        first.push(...picked);
        parts = rest;
      }
    }
    return slots.filter(s => s.length);
  };
  const min = Math.max(seats, Math.ceil(sum(groups.flat()) / count));
  const options = Array.from({ length: seats + OVER - min + 1 }, (_, i) => pack(min + i));
  const divisions = (slots: Part[][]) => slots.reduce((n, slot) => n + new Set(slot.map(p => groupKey(p.group))).size, 0);
  const [slots] = options.sort((a, b) => divisions(a) - divisions(b) || a.flat().length - b.flat().length);
  return slots.sort((a, b) => sum(b) - sum(a))
    .map((tours, i) => ({ vehicle, faiz: vehicle === 'coaster' && i < free, tours }));
}

export function planTransfer(tours: Part[], free: number, booked = new Map<string, Stop>(), pdfBuses?: number): Load[] {
  const grouped = new Map<string, Part[]>();
  for (const p of tours) if (p.pax > 0) {
    const key = groupKey(p.group);
    grouped.set(key, [...grouped.get(key) ?? [], p]);
  }
  const groups = [...grouped.values()].sort((a, b) => sum(b) - sum(a));
  const { on, buses, coasters, pax } = stops(groups, free, booked, pdfBuses);
  const usual = Math.min(free, Math.ceil(pax / COASTER));
  const small = fill([...on], 'coaster', Math.max(coasters, usual), free);
  return [...small, ...fill(groups.filter(g => !on.has(g)), 'bus', buses, 0)];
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
      && sum(r.tours) + part.pax <= vehicle(r.vehicle).seats + OVER);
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
