import { airportPlan, type Pair } from './airport.ts';
import { faizTotal } from './faiz.ts';
/** Accounts rows (the accounts workbook's columns) and the WhatsApp vehicle order, built from jobs and booked lines. */
import { DRIVERS, vehicle } from './catalog.ts';
import { lineView } from './barnamaj.ts';
import type { AccountRow, Allocation, BoardState, Job, Settings } from './types.ts';

const ORDER: Record<string, number> = { arrival: 0, departure: 1, kn: 2, atrafK: 4, atrafB: 5, musayyab: 6, private: 7 };

export const iqd = (n: number) => n.toLocaleString('en-US');

export const isBooking = (a: Allocation) => !a.job.startsWith('faiz|') && !a.job.startsWith('voucher|');

/** Keep the paper order for checking each charge against the supplier's voucher. */
export function voucheredHires(rows: AccountRow[], allocations: Allocation[], jobs: Job[]) {
  const hires = new Map(rows.filter(r => !r.nida).map(r => [r.alloc, r]));
  const programmes = new Map(jobs.filter(j => j.type === 'atrafK' || j.type === 'atrafB').map(j => [j.key, j.codes]));
  // A vehicle assigned specific tours must never inherit the entire programme.
  const whole = new Map(allocations.filter(a => !a.tours?.length).map(a =>
    [a.id, a.job.startsWith('musayyab|') ? a.tourText : programmes.get(a.job)]));
  return rows.filter(r => !r.faiz && r.voucher.trim()).map(r => {
    const hire = hires.get(r.alloc);
    if (!hire) return r;
    const tourIds = hire.tourIds || whole.get(r.alloc) || '';
    if (!r.nida) return { ...r, tourIds };
    return { ...r, tourIds, route: hire.route, group: hire.group === '-' ? r.group : r.group + ' · ' + hire.group,
      price: (r.usd ?? r.iqd) / r.qty };
  }).sort((a, b) =>
    a.date.localeCompare(b.date) || a.voucher.localeCompare(b.voucher, 'en', { numeric: true })
    || (a.voucherLine ?? Number.MAX_SAFE_INTEGER) - (b.voucherLine ?? Number.MAX_SAFE_INTEGER));
}

export function accountRows(allocs: Allocation[], jobs: Job[], s: Settings, from: string, to: string): AccountRow[] {
  const byKey = new Map(jobs.map((j) => [j.key, j]));
  const lines = allocs.filter((a) => {
    const date = a.bill?.date ?? a.date;
    return !a.accountExclusion && date >= from && date <= to;
  }).map((a) => {
    const job = byKey.get(a.job);
    const v = lineView(a, job, s);
    return { a, v, date: a.bill?.date ?? a.date, type: a.job.split('|')[0] };
  });
  lines.sort((x, y) => x.date.localeCompare(y.date) || (x.v.time ?? '99').localeCompare(y.v.time ?? '99')
    || (ORDER[x.type] ?? 9) - (ORDER[y.type] ?? 9) || x.a.createdAt - y.a.createdAt);
  const rows: AccountRow[] = [];
  for (const { a, v, date } of lines) {
    const veh = vehicle(a.vehicle).sheet;
    if (a.driver === 'faiz') {
      const amount = faizTotal(a.faiz);
      rows.push({ id: a.id, alloc: a.id, faiz: true, nida: false, date: a.date, group: v.groups, tourIds: v.codes,
        route: v.route, vehicle: 'FAIZ · ' + (a.faiz?.car || veh), pax: v.pax || null, qty: a.qty, price: 0,
        amount, nidaText: '', voucher: a.voucher ?? '', iqd: amount, missingPrice: false });
      continue;
    }
    const price = a.bill?.price ?? v.price;
    const amount = a.bill ? a.bill.price * a.qty : v.amount;
    rows.push({
      id: a.id, alloc: a.id, nida: false, date, group: a.job.startsWith('voucher|') ? 'Voucher only · ' + v.groups : v.groups || '-',
      tourIds: v.codes, route: a.bill?.route ?? v.route, vehicle: veh, voucherLine: a.bill?.line, review: a.bill?.review,
      pax: v.pax || null, qty: a.qty, price, amount, nidaText: '', voucher: a.voucher ?? '', iqd: amount,
      missingPrice: price == null,
    });
    if (a.nida && v.nidaAmount > 0 && (!a.bill || a.bill.nidaLine)) {
      rows.push({
        id: `${a.id}#nida`, alloc: a.id, nida: true, date, group: 'NIDA', tourIds: '-', route: '', vehicle: veh, pax: null,
        qty: a.qty, price: null, amount: 0, nidaText: `din${iqd(v.nidaAmount)}`, voucher: a.nidaVoucher ?? a.voucher ?? '',
        iqd: v.nidaAmount, voucherLine: a.bill?.nidaLine, missingPrice: false,
      });
    }
    if (v.amirAmount > 0 && (!a.bill || a.amirVoucher)) {
      rows.push({
        id: `${a.id}#amir`, alloc: a.id, nida: true, date, group: 'ZIYARAT AL-AMIR', tourIds: '-', route: '', vehicle: veh, pax: null,
        qty: a.qty, price: null, amount: 0, nidaText: '', voucher: a.amirVoucher ?? a.voucher ?? '', iqd: 0, usd: v.amirAmount,
        missingPrice: false,
      });
    }
  }
  return rows;
}

/** "08-Nov-26", as in the accounts workbook. */
export function sheetDate(d: string) {
  const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(d.slice(5, 7)) - 1];
  return `${d.slice(8, 10)}-${m}-${d.slice(2, 4)}`;
}

/* ---------------- WhatsApp order ---------------- */

export type Lang = 'en' | 'ar';

/** The desk's own spelling, as it types it on the order. */
export const AMIR_AR = 'مع زيارة الامير';

const W = {
  en: {
    arrival: 'Arrivals', departure: 'Departures', kn: 'Karbala → Najaf',
    atrafK: 'Atraf Karbala', atrafB: 'Atraf Baghdad', musayyab: 'Musayyab', private: 'Private',
    pickup: 'pickup from', drop: 'departure to', knRun: 'Karbala to Najaf', at: 'at', back: ', return at', overnight: 'return of the vehicle that left',
    BA: 'Baghdad airport', NA: 'Najaf airport', SF: 'Safwan', OT: '', none: 'Nothing booked for this day yet.',
    amir: 'with Ziyarat al-Amir',
  },
  ar: {
    arrival: 'الاستلام', departure: 'المغادرة', kn: 'كربلاء ← النجف',
    atrafK: 'اطراف كربلاء', atrafB: 'برنامج بغداد', musayyab: 'أولاد مسلم', private: 'حجز خاص',
    pickup: 'استلام من', drop: 'مغادرة الى', knRun: 'من كربلاء الى النجف', at: 'الساعة', back: ' ومرجع الساعة', overnight: 'مرجع السيارة المغادرة',
    BA: 'مطار بغداد', NA: 'مطار النجف', SF: 'سفوان', OT: '', none: 'لا يوجد حجز لهذا اليوم بعد.',
    amir: AMIR_AR,
  },
} as const;

/**
 * "21:05" → "9:00 ليلا". A worked-out time (a landing, hours before a flight) is rounded down to the half hour,
 * as the desk writes it for the driver; a time the desk typed itself stays as typed.
 */
export function orderTime(time: string, exact: boolean) {
  return exact ? time : time.slice(0, 3) + (time.slice(3, 5) < '30' ? '00' : '30');
}

export function orderClock(time: string, lang: Lang, typed = false) {
  const h = Number(time.slice(0, 2));
  const part = lang === 'en' ? (h < 12 ? 'AM' : 'PM') : h === 0 ? 'ليلا' : h < 12 ? 'صباحا' : h < 15 ? 'ظهرا' : h < 18 ? 'عصرا' : 'ليلا';
  return `${h % 12 || 12}:${orderTime(time, typed).slice(3, 5)} ${part}`;
}

/** Daily sheet notes use the exact paired times and quantity, even for a single vehicle. */
export function returnTag({out, back, vehicle: id, qty}: Pair) {
  const airport = out.job.port === 'BA' ? W.ar.BA : W.ar.NA;
  const dispatch = orderClock(out.time, 'ar', true).replace(':00 ', ' ');
  const landing = orderClock(back.time, 'ar', true);
  // The same flight lands at the same time every night, so name the date.
  const nextDay = out.job.date === back.job.date ? '' : ` من اليوم التالي ${back.job.date.slice(8)}/${back.job.date.slice(5,7)}`;
  return `${qty} ${vehicle(id).ar} مغادرة ${airport} الساعة ${dispatch} ومرجع الساعة ${landing}${nextDay}`;
}

/** What a driver holding an older copy of the order does not know: the lines added since, and the lines no longer on it. */
export function orderChanges(sent: string, now: string) {
  const lines = (text: string) => text.split(/\n+/).map(l => l.trim()).filter(l => l && !l.startsWith('*'));
  const was = lines(sent), added: string[] = [];
  for (const line of lines(now)) {
    const i = was.indexOf(line);
    if (i < 0) added.push(line); else was.splice(i, 1);
  }
  return { added, removed: was };
}

/**
 * The order the desk sends on WhatsApp: one day, every booked line, optionally one driver only. One line per
 * booking, as the desk writes it by hand: vehicle, what it does, where, and when. No flights, pax or group names.
 * Laid out as the order sent for 19/12/2026 (pinned in the tests): a blank line between every vehicle, and the
 * supplier's name only when the day's order covers more than one supplier. Taxis and Tucsons go in a message of
 * their own (`light`), and are never on the main one. A return is written once, on its departure: on 28/12/2026 it was
 * also listed under the arrivals, and the supplier sent a second driver for it.
 */
export function whatsapp(date: string, jobs: Job[], allocs: Allocation[], s: Settings, lang: Lang, only?: string, light = false): string {
  const w = W[lang];
  const byKey = new Map(jobs.map((j) => [j.key, j]));
  const view = (a: Allocation) => {
    const job = byKey.get(a.job), [type, , port] = a.job.split('|'), time = lineView(a, job, s).time;
    return { a, type, port, time, typed: Boolean(job?.daily?.pickup || a.time) };
  };
  const hired = allocs.filter(isBooking);
  const booked = hired.filter((a) => a.date === date && (!only || a.driver === only));
  const lines = booked.filter((a) => ['taxi', 'tucson'].includes(a.vehicle) === light).map(view)
    .sort((x, y) => (ORDER[x.type] ?? 9) - (ORDER[y.type] ?? 9) || (x.time ?? '99').localeCompare(y.time ?? '99'));
  if (!lines.length) return w.none;
  const several = new Set(booked.map((a) => a.driver)).size > 1;
  const {pairs} = airportPlan(jobs,hired,false);
  const name = (id: string, list: { id: string; en: string; ar: string }[]) => list.find((x) => x.id === id)?.[lang] ?? id;
  const dayMonth = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  const amir = (a: Allocation) => a.amir && a.driver !== 'faiz' && !/زيارة ال[اأ]مير/.test(a.note ?? '') && w.amir; // once, also when it was typed as the note
  const sections = new Map<string, string[]>();
  for (const l of lines) {
    const { a, type, port } = l;
    const collects = pairs.filter(p => p.back.booking?.id === a.id);
    const send = a.qty - collects.filter(p => p.out.booking!.date === date).reduce((n, p) => n + p.qty, 0);
    if (!send) continue;
    const head = w[type as 'arrival'] ?? type;
    const returns = pairs.filter(p => p.out.booking?.id === a.id);
    // Rounding dispatch down could add almost half an hour to a five-hour airport wait.
    const clock = l.time ? ` ${w.at} ${orderClock(l.time, lang, l.typed || returns.length > 0)}` : '';
    const where = w[port as 'BA'] ?? '';
    let text = `${send > 1 ? `${send} ` : ''}${lang === 'ar' ? vehicle(a.vehicle).ar : vehicle(a.vehicle).en} `;
    if (type === 'arrival') {
      text += `${where ? `${w.pickup} ${where}` : head}${clock}`;
      // Its departure is on the day before's order, so without this the line reads as another hire.
      for (const { out, qty } of collects.filter(p => p.out.booking!.date !== date))
        text += ` · ${w.overnight} ${dayMonth(out.booking!.date)} ${w.at} ${orderClock(out.time, lang, true)}${qty === send ? '' : ` (${qty}/${send})`}`;
    } else if (type === 'departure') {
      text += `${where ? `${w.drop} ${where}` : head}${clock}`;
      for (const pair of returns) {
        const back = view(pair.back.booking!);
        const next = back.a.date === date ? '' : ' ' + dayMonth(back.a.date);
        // on the same day the arrival has no line of its own to say these on
        const more = [pair.qty !== a.qty && `${pair.qty}/${a.qty}`, ...next ? [] : [amir(back.a), back.a.note]].filter(Boolean).join(' · ');
        text += `${w.back} ${orderClock(back.time!, lang, back.typed)}${next}${more && ` (${more})`}`;
      }
    } else if (type === 'kn') text += `${w.knRun}${clock}`;
    else if (type === 'private') { const v = lineView(a, byKey.get(a.job), s); text += `${[v.groups, v.route].filter(Boolean).join(' · ') || head}${clock}`; }
    else text += `${head}${clock}`;
    if (amir(a)) text += ` · ${w.amir}`;
    if (a.note) text += ` · ${a.note}`;
    if (!only && several) text += ` — ${name(a.driver, DRIVERS)}`;
    (sections.get(head) ?? sections.set(head, []).get(head)!).push(text);
  }
  const day = `${dayMonth(date)}/${date.slice(0, 4)}`;
  return [...sections].flatMap(([head, items]) => [`*${head}*    ${day}`, ...items]).join('\n\n');
}

/** The messages of one day's order: the main one, and the taxis and Tucsons when there are any. `to` is the driver part of the saved key. */
export function orderMessages(b: BoardState, date: string, lang: Lang, only = '') {
  const both = [false, true].map((light) => {
    const to = only + (light ? '|light' : ''), key = `${date}|${lang}|${to}`;
    return { to, light, generated: whatsapp(date, b.jobs, b.allocations, b.settings, lang, only, light), edit: b.orders?.[key], last: b.sent?.[key] };
  });
  // one that was edited or sent stays in view after its last vehicle goes, so the driver can still be told
  const shown = both.filter((m) => m.generated !== W[lang].none || m.edit || m.last);
  return shown.length ? shown : both.slice(0, 1);
}

/** Where an edited or sent message is kept: "date|lang|driver", with "|light" after it for the taxis and Tucsons. Null when it is not a valid order. */
export function orderKey(o: { date?: unknown; lang?: unknown; only?: unknown }) {
  const only = typeof o.only === 'string' ? o.only : '', driver = only.replace(/\|light$/, '');
  const ok = /^\d{4}-\d\d-\d\d$/.test(String(o.date)) && ['en', 'ar'].includes(String(o.lang)) && (!driver || DRIVERS.some((d) => d.id === driver));
  return ok ? `${o.date}|${o.lang}|${only}` : null;
}
