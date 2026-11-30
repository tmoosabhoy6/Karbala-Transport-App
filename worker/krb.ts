/**
 * NEW Karbala Ziyarat Sheet, tab "KRB - 25" (read only). Each day is a block: the date heading in column A,
 * the program rows, a "Tour ID" header, the entries, then a row with "Total" in B and the SUMs in E, J, O, T.
 * Atraf is G:J (total in J), Baghdad is L:O (total in O).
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

const num = (v: unknown) => { const n = Number(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
const cell = (r: unknown[] | undefined, i: number) => String(r?.[i] ?? '').trim();

/** Parse the grid read from A{first}:T{last}; `first` is the sheet row of grid[0]. */
export function parseKrb(grid: unknown[][], first: number, heads: { row: number; date: string }[]): Record<string, KrbDay> {
  const out: Record<string, KrbDay> = {};
  const inGrid = heads.filter((h) => h.row >= first && h.row < first + grid.length);
  inGrid.forEach((h, n) => {
    const start = h.row - first, end = (inGrid[n + 1]?.row ?? first + grid.length) - first;
    const day: KrbDay = { date: h.date, atraf: 0, baghdad: 0, atrafTours: [], baghdadTours: [] };
    let inEntries = false;
    for (let i = start + 1; i < end; i++) {
      const r = grid[i] ?? [];
      if (cell(r, 1) === 'Tour ID') { inEntries = true; continue; }
      if (cell(r, 1).toLowerCase() === 'total' || cell(r, 6).toLowerCase() === 'total') {
        day.atraf = num(r[9]); day.baghdad = num(r[14]);
        break;
      }
      if (!inEntries) continue;
      for (const [at, list] of [[6, day.atrafTours], [11, day.baghdadTours]] as const) {
        const pax = num(r[at + 3]);
        const code = cell(r, at), group = cell(r, at + 1), leader = cell(r, at + 2);
        if (pax > 0 && (code || group)) list.push({ code: code.replace(/^\d{2}\//, ''), group: group || leader, leader, pax });
      }
    }
    // a block without a Total row: add up its entries
    if (!day.atraf) day.atraf = day.atrafTours.reduce((s, t) => s + t.pax, 0);
    if (!day.baghdad) day.baghdad = day.baghdadTours.reduce((s, t) => s + t.pax, 0);
    out[h.date] = day;
  });
  return out;
}
