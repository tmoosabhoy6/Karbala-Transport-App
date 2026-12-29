/**
 * The "نزول نجف" WhatsApp list → buses and coasters for the KARBALA TO NAJAF sheet (from the Pax Grouper).
 * Only the groups and their pax are read; hotels and rooms are ignored.
 */
import { carried } from './barnamaj.ts';
import { vehicle, VEHICLES } from './catalog.ts';
import { openTours, seats } from './daily.ts';
import type { Allocation, Job } from './types.ts';
import { BUS, COASTERS, planTransfer, sum, type Part } from './subvenue.ts';
export { COASTERS } from './subvenue.ts';

/** Arabic spellings the desk may write for each Barnamaj group name. A name missing here is picked by hand once. */
const ARABIC: Record<string, string> = {
  'FH MUMBAI': 'مومباي مومبي ممباي بومباي بمبي', 'FH FRANCE': 'فرنسا', 'FH KENYA': 'كينيا', 'FH KUWAIT': 'كويت',
  'FH AMERICA': 'امريكا اميركا', 'FH UK': 'بريطانيا لندن انكلترا انجلترا', 'FH UAE': 'امارات دبي',
  'FH KARACHI': 'كراتشي كراجي كراشي', 'FH TANZANIA': 'تنزانيا', SHAHI: 'شاهي', ALMAS: 'الماس', 'AL ANWAR': 'انوار',
  'AL BURHAN': 'برهان', 'AL HASHEMI': 'هاشمي', 'AL HUSAIN': 'حسين', BABJI: 'بابجي', BRIGHTSTAR: 'برايتستار', BURHANI: 'برهاني',
  CHAIRMAN: 'جيرمان تشيرمان شيرمان', EZZI: 'عزي', FATEMI: 'فاطمي', GOLDEN: 'كولدن جولدن غولدن', HAKIMI: 'حكيمي', HATIMI: 'حاتمي',
  HAVRA: 'حوراء', HUSENI: 'حسيني', KERAI: 'كيراي كراي كيرائي', KUN: 'كن كون', MAIMOON: 'ميمون', MOHAMMEDI: 'محمدي',
  MUFADDAL: 'مفضل', NAJMI: 'نجمي', NOORI: 'نوري', OFFICE: 'اوفيس مكتب', OXFORD: 'اوكسفورد اكسفورد', PEARL: 'بيرل',
  PIONEER: 'بايونير', 'QAFLA-E-HUSSAINI53': 'قافلةحسيني قافلةحسينية', 'QAFLA-E-ZAINAB': 'قافلةزينب', QUTUB: 'قطب', RAINBOW: 'رينبو',
  RAJ: 'راج', SAIF: 'سيف', SAIFEE: 'سيفي سيفيبرهاني', UNIQUE: 'يونيك', VANA: 'فانا وانا', ZAVVARE: 'زوار زواري', ZIYARAT: 'شهداء',
};
const SHEET_NAME: Record<string, string> = { ZIYARAT: 'ZIYARAT SHOHADA', EZZI: 'EZZI TOURS' }; // as printed on the desk's sheet

/** One spelling for أ/ا, ة/ه, ى/ي, Persian letters, marks, spaces and the article. */
export const plain = (s: string) => s.normalize('NFD').toUpperCase().replace(/[^\p{L}\p{N}]|[ءـ]/gu, '')
  .replace(/ة/g, 'ه').replace(/[ىی]/g, 'ي').replace(/[کگ]/g, 'ك').replace(/چ/g, 'ج')
  .replace(/^(زياره|زيارات|زيارت|فيضحسيني)(?=.)/, '').replace(/^ال(?=..)/, '');
const KNOWN = new Map(Object.entries(ARABIC).flatMap(([group, names]) => [group, ...names.split(' ')].map(n => [plain(n), group] as const)));

export interface Found { name: string; group?: string; pax: number; nkerp: number; tours: { code: string; pax: number }[] }

/** The groups of the message, each with the tours NKERP has for it on the day the message is for. */
export function readList(text: string, jobs: Job[], date: string, picks: Record<string, string> = {}) {
  let day = date;
  const rows: { name: string; pax: number }[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) & 15)).replace(/[*_\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();
    const m = line.match(/^(.*?[^\d\s:].*?)[\s:-]*?(\d+)\s*(?:نفر|شخص|اشخاص|أشخاص|pax\b)/i) ?? line.match(/^(.*[^\d\s])\s*:\s*(\d+)$/);
    const name = m?.[1].replace(/^\d+\s*[^\p{L}\p{N}\s]+\s*/u, '').replace(/[\s:-]+$/, '');
    if (name && Number(m![2])) rows.push({ name, pax: Number(m![2]) });
    else if (!rows.length) {
      const d = line.match(/(?<!\d)(\d{1,2})\s*[/.-]\s*(\d{1,2})(?!\d)/);
      if (d) {
        // the year is not written: take the one nearest the open day
        const md = `-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}`, year = Number(date.slice(0, 4));
        const away = (x: string) => Math.abs(Date.parse(x) - Date.parse(date));
        day = [year, year - 1, year + 1].map(y => y + md).filter(x => !Number.isNaN(Date.parse(x))).sort((a, b) => away(a) - away(b))[0] ?? day;
      }
    }
  }
  const job = jobs.find(j => j.type === 'kn' && j.date === day);
  const listed = new Map<string, Found['tours']>();
  for (const t of job?.tours ?? []) {
    const g = t.group.toUpperCase();
    listed.set(g, [...listed.get(g) ?? [], { code: t.code, pax: t.pax }]);
  }
  const names = new Map([...listed.keys()].flatMap(g => [[plain(g), g], [plain(g.replace(/^FH /, '')), g]] as [string, string][]));
  const found = new Map<string, Found>();
  for (const { name, pax } of rows) {
    const p = plain(name), group = picks[p] ?? names.get(p) ?? KNOWN.get(p);
    const tours = listed.get(group ?? '') ?? [];
    const f = found.get(group ?? p) ?? { name, group, pax: 0, nkerp: tours.reduce((n, t) => n + t.pax, 0), tours };
    f.pax += pax;
    found.set(group ?? p, f);
  }
  const groups = [...found.values()];
  const missing = [...listed].filter(([g]) => !found.has(g)).map(([group, tours]) => ({ group, tours, pax: tours.reduce((n, t) => n + t.pax, 0) }));
  return { day, listed: Boolean(job), groups, missing, pax: groups.reduce((n, g) => n + g.pax, 0) };
}

export interface Line { name: string; pax: string; codes: string }
export interface Page { title: string; lines: Line[]; label: string; driver: string }

export const isCoaster = (p: Page) => /COASTER|كوستر/i.test(p.label);
export const isBus = (p: Page) => /BUS|باص/i.test(p.label);
export const seatsOf = (label: string) => {
  const v = VEHICLES.find(v => label.replace('باص', 'BUS').toUpperCase().includes(v.sheet)) ?? vehicle('coaster');
  return v.id === 'bus' ? BUS : v.seats;
};
export const paxOf = (p: Page) => p.lines.reduce((n, l) => n + (Number(l.pax) || 0), 0);

/** The coasters' usual drivers, in the order on the desk's sheet. */
export const DRIVERS = ['فراس', 'ابراهيم', 'عباس', 'وسام'];

/** Use the same boarding stops as the desk planner, with no hired coasters for the PDF. */
export function loadVehicles(groups: Found[], buses = 0, drivers = DRIVERS): Page[] {
  const tours = groups.flatMap(g => {
    const group = g.group ? SHEET_NAME[g.group] ?? g.group : g.name;
    const parts = g.pax === g.nkerp && g.tours.length ? g.tours : [{ code: g.tours.map(t => t.code).join('/'), pax: g.pax }];
    return parts.map(p => ({ ...p, group }));
  });
  const loads = planTransfer(tours, COASTERS, undefined, buses);
  const count = { bus: 0, coaster: 0 };
  return loads.sort((a, b) => a.vehicle.localeCompare(b.vehicle)).map(load => {
    const n = count[load.vehicle]++;
    return page(load.tours, load.vehicle, n + 1, load.vehicle === 'bus' ? '' : drivers[n]);
  });
}

function page(tours: Part[], id: string, number: number, driver = ''): Page {
  const lines = new Map<string, Line>();
  for (const { group, pax, code } of tours) {
    const line = lines.get(group) ?? { name: group, pax: '0', codes: '' };
    line.pax = String(Number(line.pax) + pax);
    line.codes = [...new Set([...line.codes.split('/'), code])].filter(Boolean).join('/');
    lines.set(group, line);
  }
  return { title: 'KARBALA TO NAJAF', lines: [...lines.values()], label: `#${vehicle(id).sheet}-${number}`, driver };
}

/** One page per vehicle booked for the day, with the tours booked on it. Only Faiz coasters have a usual driver. */
export function bookedPages(job: Job, allocations: Allocation[], drivers = DRIVERS): Page[] {
  const mine = allocations.filter(a => a.job === job.key)
    .sort((a, b) => a.vehicle.localeCompare(b.vehicle) || Number(b.driver === 'faiz') - Number(a.driver === 'faiz'));
  const cars = mine.flatMap(a => Array.from({ length: a.qty }, () => ({ a, tours: [] as Part[] })));
  /** A line of several vehicles, or without tour IDs, does not say who rides where: fill the emptiest vehicle first. */
  const seat = (parts: Part[], into: typeof cars) => {
    const room = (c: typeof cars[number]) => seats(job, c.a.vehicle) - sum(c.tours);
    for (const p of parts) for (let left = p.pax; left > 0;) {
      const car = into.reduce((best, c) => room(c) > room(best) ? c : best);
      const pax = room(car) > 0 ? Math.min(left, room(car)) : left;
      car.tours.push({ code: p.code, group: SHEET_NAME[p.group.toUpperCase()] ?? p.group.toUpperCase(), pax });
      left -= pax;
    }
  };
  const named = mine.filter(a => a.tours?.length);
  for (const a of named) seat(job.tours.filter(t => a.tours!.includes(t.code)).map(t => ({ ...t, pax: carried(a, [t]) })), cars.filter(c => c.a === a));
  const unnamed = cars.filter(c => !c.a.tours?.length);
  if (unnamed.length) seat(openTours(job, named)!, unnamed);
  const count: Record<string, number> = {};
  return cars.map(({ a, tours }) => {
    const n = count[a.vehicle] = (count[a.vehicle] ?? 0) + 1;
    return page(tours, a.vehicle, n, a.driver === 'faiz' ? a.faiz?.driver || (a.vehicle === 'coaster' ? drivers[n - 1] : '') : '');
  });
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
/** "SUBVENUE_NAJAF_2026_DEC023.pdf", the desk's own file name. */
export const pdfName = (day: string) => `SUBVENUE_NAJAF_${day.slice(0, 4)}_${MONTHS[Number(day.slice(5, 7)) - 1]}0${day.slice(8)}.pdf`;
