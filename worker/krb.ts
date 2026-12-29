/**
 * NEW Karbala Ziyarat Sheet, tab "KRB - 25" (read only). Each day is a block: the date heading in column A,
 * the program rows, a "Tour ID" header, the entries, then a row with "Total" in B and the SUMs in E, J, O, T.
 * Atraf is G:J (total in J), Baghdad is L:O (total in O). Pehli (B:E) and Wadaa (Q:T) need no vehicles.
 */
import type { KrbDay } from '../shared/types.ts';

export const KRB_TAB = 'KRB - 25';
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** "Tuesday, December 1, 2026" → "2026-12-01". */
export function headingDate(v: unknown): string | null {
  const m = String(v ?? '').trim().match(/^[A-Za-z]+day,\s+([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})$/);
  if (!m) return null;
  const mo = MONTHS.indexOf(m[1].toLowerCase());
  if (mo < 0) return null;
  return `${m[3]}-${String(mo + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
}

/** Row numbers (1-based) of every date heading in column A. */
export function headingRows(colA: unknown[][]): { row: number; date: string }[] {
  const out: { row: number; date: string }[] = [];
  colA.forEach((r, i) => { const d = headingDate(r?.[0]); if (d) out.push({ row: i + 1, date: d }); });
  return out;
}

const cell = (r: unknown[] | undefined, i: number) => String(r?.[i] ?? '').trim();

function total(text: string, address: string) {
  if (!text) return undefined;
  const value = Number(text.replace(/,/g, ''));
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(text) || !Number.isSafeInteger(value)) {
    throw new Error(`invalid passenger total at ${address}`);
  }
  return value;
}

/** Parse the grid read from A{first}:T{last}; `first` is the sheet row of grid[0]. */
export function parseKrb(grid: unknown[][], first: number, heads: { row: number; date: string }[]): Record<string, KrbDay> {
  const out: Record<string, KrbDay> = {};
  const actual = headingRows(grid);
  if (actual.length !== heads.length || heads.some((h, i) => h.row !== first + actual[i].row - 1 || h.date !== actual[i].date)) {
    throw new Error('date headings changed since column A was read');
  }
  heads.forEach((h, n) => {
    if (out[h.date]) throw new Error(`duplicate date heading for ${h.date}`);
    const start = h.row - first, end = (heads[n + 1]?.row ?? first + grid.length) - first;
    const day: KrbDay = { date: h.date, atraf: 0, baghdad: 0, atrafTours: [], baghdadTours: [], pehliTours: [], wadaTours: [] };
    let inEntries = false;
    let atraf, baghdad;
    for (let i = start + 1; i < end; i++) {
      const r = grid[i] ?? [];
      if (cell(r, 1) === 'Tour ID') { inEntries = true; continue; }
      if (cell(r, 1).toLowerCase() === 'total' || cell(r, 6).toLowerCase() === 'total') {
        atraf = total(cell(r, 9), `J${first + i}`);
        baghdad = total(cell(r, 14), `O${first + i}`);
        break;
      }
      if (!inEntries) continue;
      for (const [at, list] of [[6, day.atrafTours], [11, day.baghdadTours]] as const) {
        const code = cell(r, at), group = cell(r, at + 1), leader = cell(r, at + 2);
        const value = cell(r, at + 3);
        if (!group && !/\d/.test(code) && !/^[\d#-]/.test(value)) continue;
        const pax = total(value, `${at === 6 ? 'J' : 'O'}${first + i}`);
        if (pax && (code || group)) list.push({ code: code.replace(/^\d{2}\//, ''), group: group || leader, leader, pax });
      }
      for (const [at, list] of [[1, day.pehliTours!], [16, day.wadaTours!]] as const) {
        const code = cell(r, at);
        // looked up by tour ID only, so a typing slip in the pax must not stop the transport totals
        if (code) list.push({ code: code.replace(/^\d{2}\//, ''), group: cell(r, at + 1), leader: cell(r, at + 2), pax: Number(cell(r, at + 3)) || 0 });
      }
    }
    if (!inEntries && (atraf == null || baghdad == null)) throw new Error(`missing tour list for ${h.date}`);
    day.atraf = atraf ?? day.atrafTours.reduce((s, t) => s + t.pax, 0);
    day.baghdad = baghdad ?? day.baghdadTours.reduce((s, t) => s + t.pax, 0);
    out[h.date] = day;
  });
  return out;
}
