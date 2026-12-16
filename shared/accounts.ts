import { faizTotal } from './faiz.ts';
/** Accounts rows (the accounts workbook's columns) and the WhatsApp vehicle order, built from jobs and booked lines. */
import { DRIVERS, driver, vehicle } from './catalog.ts';
import { ampm, lineView } from './barnamaj.ts';
import type { AccountRow, Allocation, Job, Settings } from './types.ts';

const ORDER: Record<string, number> = { arrival: 0, departure: 1, kn: 2, atrafK: 4, atrafB: 5, musayyab: 6, private: 7 };

export const iqd = (n: number) => n.toLocaleString('en-US');

export function accountRows(allocs: Allocation[], jobs: Job[], s: Settings, from: string, to: string): AccountRow[] {
  const byKey = new Map(jobs.map((j) => [j.key, j]));
  const lines = allocs.filter((a) => a.date >= from && a.date <= to).map((a) => {
    const job = byKey.get(a.job);
    const v = lineView(a, job, s);
    return { a, job, v, type: a.job.split('|')[0] };
  });
  lines.sort((x, y) => x.a.date.localeCompare(y.a.date) || (x.v.time ?? '99').localeCompare(y.v.time ?? '99')
    || (ORDER[x.type] ?? 9) - (ORDER[y.type] ?? 9) || x.a.createdAt - y.a.createdAt);
  const rows: AccountRow[] = [];
  for (const { a, v } of lines) {
    const veh = vehicle(a.vehicle).sheet;
    if (a.driver === 'faiz') {
      const amount = faizTotal(a.faiz);
      rows.push({ id: a.id, alloc: a.id, faiz: true, nida: false, date: a.date, group: v.groups, tourIds: v.codes,
        route: v.route, vehicle: 'FAIZ · ' + (a.faiz?.car || veh), pax: v.pax || null, qty: a.qty, price: 0,
        amount, nidaText: '', voucher: a.voucher ?? '', iqd: amount, missingPrice: false });
      continue;
    }
    rows.push({
      id: a.id, alloc: a.id, nida: false, date: a.date, group: v.groups || '-', tourIds: v.codes, route: v.route, vehicle: veh,
      pax: v.pax || null, qty: a.qty, price: v.price, amount: v.amount, nidaText: '', voucher: a.voucher ?? '', iqd: v.amount,
      missingPrice: v.price == null,
    });
    if (a.nida && v.nidaAmount > 0) {
      rows.push({
        id: `${a.id}#nida`, alloc: a.id, nida: true, date: a.date, group: 'NIDA', tourIds: '-', route: '', vehicle: veh, pax: null,
        qty: a.qty, price: null, amount: 0, nidaText: `din${iqd(v.nidaAmount)}`, voucher: a.nidaVoucher ?? a.voucher ?? '',
        iqd: v.nidaAmount, missingPrice: false,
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

const W = {
  en: {
    title: 'Karbala transport', arrival: 'Arrivals', departure: 'Departures (leave Karbala)', kn: 'Karbala → Najaf',
    atrafK: 'Atraf Karbala', atrafB: 'Atraf Baghdad', musayyab: 'Musayyab', private: 'Private',
    pax: 'pax', flight: 'flight', BA: 'Baghdad airport', NA: 'Najaf airport', SF: 'Safwan', OT: '', none: 'Nothing booked for this day yet.',
  },
  ar: {
    title: 'نقل كربلاء', arrival: 'الاستلام', departure: 'المغادرة (الخروج من كربلاء)', kn: 'كربلاء ← النجف',
    atrafK: 'اطراف كربلاء', atrafB: 'برنامج بغداد', musayyab: 'أولاد مسلم', private: 'حجز خاص',
    pax: 'زائر', flight: 'الرحلة', BA: 'مطار بغداد', NA: 'مطار النجف', SF: 'سفوان', OT: '', none: 'لا يوجد حجز لهذا اليوم بعد.',
  },
} as const;

export function dayLabel(d: string, lang: Lang) {
  return new Date(d + 'T12:00:00Z').toLocaleDateString(lang === 'ar' ? 'ar-IQ-u-nu-latn' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
}

/** The order the desk sends on WhatsApp: one day, every booked line, optionally one driver only. */
export function whatsapp(date: string, jobs: Job[], allocs: Allocation[], s: Settings, lang: Lang, only?: string): string {
  const w = W[lang];
  const byKey = new Map(jobs.map((j) => [j.key, j]));
  const lines = allocs.filter((a) => a.date === date && !a.job.startsWith('faiz|') && (!only || a.driver === only));
  if (!lines.length) return w.none;
  const sections = new Map<string, string[]>();
  const sorted = lines.map((a) => ({ a, job: byKey.get(a.job), v: lineView(a, byKey.get(a.job), s) }))
    .sort((x, y) => (ORDER[x.a.job.split('|')[0]] ?? 9) - (ORDER[y.a.job.split('|')[0]] ?? 9) || (x.v.time ?? '99').localeCompare(y.v.time ?? '99'));
  for (const { a, job, v } of sorted) {
    const type = a.job.split('|')[0] as keyof typeof W.en;
    const head = w[type] ?? type;
    const veh = `${a.qty} × ${lang === 'ar' ? vehicle(a.vehicle).ar : vehicle(a.vehicle).en}`;
    const drv = only ? '' : ` — ${lang === 'ar' ? driver(a.driver).ar : driver(a.driver).en}`;
    const parts: string[] = [];
    const time = v.time ? ampm(v.time) : '';
    if (job?.section === 'airport') {
      const where = w[(job.port ?? 'OT') as 'BA'];
      const fl = job.type === 'departure' && job.flightTime ? `${job.flight} (${w.flight} ${ampm(job.flightTime)})` : job.flight;
      parts.push(`• *${time || '—'}* · ${[where, fl].filter(Boolean).join(' · ')} · ${v.pax} ${w.pax}`);
      parts.push(`  ${v.groups}${v.codes ? ` (${v.codes})` : ''}`);
    } else if (type === 'private') {
      parts.push(`• *${time || '—'}* · ${v.groups}${v.route ? ` · ${v.route}` : ''} · ${v.pax} ${w.pax}`);
    } else {
      parts.push(`• ${time ? `*${time}* · ` : ''}${v.pax} ${w.pax}${type === 'kn' ? ` · ${v.groups}` : ''}`);
    }
    parts.push(`  ${veh}${drv}${a.note ? ` · ${a.note}` : ''}`);
    (sections.get(head) ?? sections.set(head, []).get(head)!).push(parts.join('\n'));
  }
  const who = only ? ` · ${lang === 'ar' ? DRIVERS.find((d) => d.id === only)?.ar : DRIVERS.find((d) => d.id === only)?.en}` : '';
  const out = [`*${w.title} · ${dayLabel(date, lang)}*${who}`];
  for (const [head, items] of sections) out.push('', `*${head}*`, ...items);
  return out.join('\n');
}
