/**
 * The "نزول نجف" WhatsApp list → buses and coasters for the KARBALA TO NAJAF sheet (from the Pax Grouper).
 * Only the groups and their pax are read; hotels and rooms are ignored.
 */
import { vehicle } from './catalog.ts';
import type { Job } from './types.ts';

export const OVER = 3; // pax a full vehicle may still take; from the fourth they go to another one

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

const SEATS = { BUS: vehicle('bus').seats, COASTER: vehicle('coaster').seats };
export const isCoaster = (p: Page) => /COASTER|كوستر/i.test(p.label);
export const seatsOf = (label: string) => /BUS|باص/i.test(label) ? SEATS.BUS : SEATS.COASTER;
export const paxOf = (p: Page) => p.lines.reduce((n, l) => n + (Number(l.pax) || 0), 0);

/** Faiz has four coasters of its own: they go first, and hired buses take only the people they cannot. */
export const COASTERS = 4;
/** The coasters' usual drivers, in the order on the desk's sheet. */
export const DRIVERS = ['فراس', 'ابراهيم', 'عباس', 'وسام'];
const BUS = SEATS.BUS + OVER, COASTER = SEATS.COASTER + OVER;

export const fewestBuses = (pax: number) => Math.max(0, Math.ceil((pax - COASTERS * COASTER) / BUS));
/** The buses needed, or more when the desk asks. A day that needs a bus uses all four coasters. */
export function fleet(pax: number, wanted?: number) {
  const least = fewestBuses(pax), buses = Math.max(least, wanted ?? 0);
  if (!buses) return { buses, coasters: Math.ceil(pax / COASTER) };
  return { buses, coasters: buses === least ? COASTERS : Math.min(COASTERS, Math.max(0, Math.ceil((pax - buses * SEATS.BUS) / SEATS.COASTER))) };
}

type Part = { code: string; pax: number };
const sum = (parts: Part[]) => parts.reduce((n, p) => n + p.pax, 0);

/** Takes this many pax out of a group: whole tours first, and one tour divided only for what is still short. */
export function take<T extends Part>(parts: T[], pax: number): [T[], T[]] {
  const out: T[] = [], rest: T[] = [];
  let short = pax;
  for (const p of [...parts].sort((a, b) => b.pax - a.pax)) {
    if (p.pax <= short) { out.push(p); short -= p.pax; } else rest.push(p);
  }
  if (short) { out.push({ ...rest[0], pax: short }); rest[0] = { ...rest[0], pax: rest[0].pax - short }; }
  return [out, rest];
}

/**
 * Loads the groups in the order of the list. A bus is filled to its seats; the coasters share the rest evenly, so each
 * one closes once it has its share. A group is divided to fill a vehicle, but not for a gap of 3 seats or fewer.
 */
export function loadVehicles(groups: Found[], buses?: number, drivers = DRIVERS): Page[] {
  const queue = groups.map(g => ({ name: g.group ? SHEET_NAME[g.group] ?? g.group : g.name,
    // tour IDs can guide the split only when NKERP and the message agree on the pax
    parts: g.pax === g.nkerp ? g.tours : [{ code: g.tours.map(t => t.code).join('/'), pax: g.pax }] }));
  let left = groups.reduce((n, g) => n + g.pax, 0);
  const f = fleet(left, buses), pages: Page[] = [];
  for (let i = 0; i < f.buses + f.coasters && queue.length; i++) {
    const bus = i < f.buses, seats = bus ? SEATS.BUS : SEATS.COASTER, n = bus ? i : i - f.buses;
    const later = (bus ? (f.buses - n - 1) * BUS + f.coasters * COASTER : (f.coasters - n - 1) * COASTER);
    const share = bus ? seats : left / (f.coasters - n);
    const lines: Line[] = [];
    let load = 0;
    while (queue.length) {
      const g = queue[0], pax = sum(g.parts), free = seats - load, must = left - later; // must: more than the later vehicles can carry
      if (load >= share && must <= 0) break;
      let on = g.parts;
      if (load + pax <= seats + OVER) queue.shift();
      else if (free <= OVER && must <= 0) break;
      else [on, g.parts] = take(g.parts, Math.max(free, must));
      load += sum(on); left -= sum(on);
      lines.push({ name: g.name, pax: String(sum(on)), codes: [...new Set(on.map(p => p.code))].filter(Boolean).join('/') });
    }
    pages.push({ title: 'KARBALA TO NAJAF', lines, label: `#${bus ? 'BUS' : 'COASTER'}-${n + 1}`, driver: bus ? '' : drivers[n] ?? '' });
  }
  return pages;
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
/** "SUBVENUE_NAJAF_2026_DEC023.pdf", the desk's own file name. */
export const pdfName = (day: string) => `SUBVENUE_NAJAF_${day.slice(0, 4)}_${MONTHS[Number(day.slice(5, 7)) - 1]}0${day.slice(8)}.pdf`;
