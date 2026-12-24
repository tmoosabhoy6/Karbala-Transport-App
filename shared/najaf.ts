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
const FIRST_COASTERS = 4;
export const isCoaster = (p: Page) => /COASTER|كوستر/i.test(p.label);
export const seatsOf = (label: string) => /BUS|باص/i.test(label) ? SEATS.BUS : SEATS.COASTER;
export const paxOf = (p: Page) => p.lines.reduce((n, l) => n + (Number(l.pax) || 0), 0);

/** Reserve four coasters first. After full buses, a final 1–10 pax ride in one more coaster. */
export function fleet(pax: number, buses?: number) {
  if (buses !== undefined) {
    // A manual bus count keeps the desk's existing three-passenger allowance.
    return { buses, coasters: Math.max(0, Math.ceil((pax - buses * (SEATS.BUS + OVER)) / (SEATS.COASTER + OVER))) };
  }
  const first = Math.min(FIRST_COASTERS, pax);
  const rest = Math.max(0, pax - first * SEATS.COASTER);
  const tail = rest % SEATS.BUS;
  return { buses: Math.floor(rest / SEATS.BUS) + Number(tail > 10), coasters: first + Number(tail > 0 && tail <= 10) };
}

/**
 * Largest groups first, each kept whole in the tightest vehicle it fits, else divided by tour ID, else by pax.
 * Automatic loads follow the planned counts. Manual splits can use the extra seats.
 * Each group also gets a turn at going first, and the split that divides the fewest groups is used.
 */
export function loadVehicles(groups: Found[], buses?: number): Page[] {
  const sorted = [...groups].sort((a, b) => b.pax - a.pax), pieces = (pages: Page[]) => pages.reduce((n, p) => n + p.lines.length, 0);
  return [sorted, ...sorted.map(g => [g, ...sorted.filter(x => x !== g)])].map(order => fill(order, buses))
    .reduce((best, next) => pieces(next) < pieces(best) ? next : best);
}

function fill(groups: Found[], buses?: number): Page[] {
  type Part = { code: string; pax: number };
  type Load = { type: 'BUS' | 'COASTER'; free: number; lines: Map<string, { pax: number; codes: Set<string> }> };
  const paxTotal = groups.reduce((n, g) => n + g.pax, 0);
  const f = fleet(paxTotal, buses);
  const make = (n: number, type: Load['type']) => Array.from({ length: n }, (): Load => ({ type, free: SEATS[type], lines: new Map() }));
  const coasters = make(f.coasters, 'COASTER');
  const busLoads = make(f.buses, 'BUS');
  const all = buses === undefined ? [...coasters.slice(0, FIRST_COASTERS), ...busLoads, ...coasters.slice(FIRST_COASTERS)] : [...busLoads, ...coasters];
  const extra = buses === undefined ? 0 : OVER;
  if (buses === undefined) {
    // Give each page a target so a large group cannot take a bus and leave the first coasters empty.
    let left = paxTotal;
    for (const [i, v] of all.entries()) {
      v.free = Math.min(v.free, Math.ceil(left / Math.max(1, FIRST_COASTERS - i)));
      left -= v.free;
    }
  }
  const put = (v: Load, name: string, parts: Part[]) => {
    const l = v.lines.get(name) ?? { pax: 0, codes: new Set<string>() };
    for (const p of parts) { l.pax += p.pax; v.free -= p.pax; if (p.code) l.codes.add(p.code); }
    v.lines.set(name, l);
  };
  const place = (name: string, parts: Part[]): void => {
    const pax = parts.reduce((n, p) => n + p.pax, 0);
    const rank = (v: Load) => (v.free < pax ? 1e6 : 0) + (v.lines.has(name) ? 0 : 1e3) + v.free;
    const fit = all.filter(v => v.free + extra >= pax).sort((a, b) => rank(a) - rank(b))[0];
    if (fit) return put(fit, name, parts);
    if (parts.length > 1) return [...parts].sort((a, b) => b.pax - a.pax).forEach(p => place(name, [p]));
    const roomy = all.reduce((a, b) => b.free > a.free ? b : a), take = roomy.free > 0 ? roomy.free : roomy.free + extra;
    put(roomy, name, [{ ...parts[0], pax: take }]);
    place(name, [{ ...parts[0], pax: pax - take }]);
  };
  for (const g of groups) {
    const name = g.group ? SHEET_NAME[g.group] ?? g.group : g.name;
    // tour IDs can guide the split only when NKERP and the message agree on the pax
    place(name, g.pax === g.nkerp ? g.tours : [{ code: g.tours.map(t => t.code).join('/'), pax: g.pax }]);
  }
  const count = { BUS: 0, COASTER: 0 };
  return all.filter(v => v.lines.size).map(v => ({ title: 'KARBALA TO NAJAF', driver: '', label: `#${v.type}-${++count[v.type]}`,
    lines: [...v.lines].map(([name, l]) => ({ name, pax: String(l.pax), codes: [...l.codes].join('/') })) }));
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
/** "SUBVENUE_NAJAF_2026_DEC023.pdf", the desk's own file name. */
export const pdfName = (day: string) => `SUBVENUE_NAJAF_${day.slice(0, 4)}_${MONTHS[Number(day.slice(5, 7)) - 1]}0${day.slice(8)}.pdf`;
