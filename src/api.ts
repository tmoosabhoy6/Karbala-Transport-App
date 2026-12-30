import type { FoundTour, ZiyaratRow } from '../shared/program.ts';
import type { AccountRow, Allocation, BoardState, DeskFlight, Job, Settings, TourSplit } from '../shared/types.ts';

export interface RangeData { from: string; to: string; jobs: Job[]; allocations: Allocation[]; settings: Settings; rows: AccountRow[] }

export type { FoundTour };

/** The page's own build, and what to do when the server starts serving another one. */
const BUILD = document.querySelector<HTMLMetaElement>('meta[name="build"]')?.content;
export const onNewBuild = { call: () => {} };

async function call<T>(path: string, body?: unknown): Promise<T> {
  // a phone that loses signal must not sit on "Saving…"; a full sync can take over a minute
  const signal = AbortSignal.timeout(path === 'sync' ? 150_000 : 40_000);
  const res = await fetch('/api/' + path, body === undefined ? { cache: 'no-store', signal } : {
    signal, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const live = res.headers.get('x-build');
  if (BUILD && live && live !== BUILD) onNewBuild.call();
  const j = await res.json().catch(() => ({ error: `The server answered ${res.status}` }));
  if (!res.ok || j.error) throw new Error(j.error || `The server answered ${res.status}`);
  return j as T;
}

export const api = {
  board: () => call<BoardState>('board'),
  sync: () => call<BoardState>('sync', {}),
  save: (lines: Partial<Allocation>[], review?: Record<string,string>) => call<BoardState>('alloc', { lines, review }),
  complete: (key: string, date: string, done: boolean, at: string) => call<BoardState>('complete', { key, date, done, at }),
  cancelFlight: (key: string, cancelled: boolean) => call<BoardState>('cancel', { key, cancelled }),
  tours: (codes: string[]) => call<{ rows: FoundTour[]; ziyarat?: ZiyaratRow[] }>(`tours?codes=${encodeURIComponent(codes.join(','))}`),
  flight: (f: DeskFlight) => call<BoardState>('flight', f),
  undoFlight: (undo: Pick<TourSplit, 'code' | 'type' | 'was'>) => call<BoardState>('flight', { undo }),
  daily: (key: string, patch: import('../shared/daily.ts').DailyFields) => call<BoardState>('daily', {key, ...patch}),
  order: (o: { date: string; lang: string; only?: string; text: string | null; base?: string }) => call<BoardState>('order', o),
  sent: (o: { date: string; lang: string; only?: string; text: string }) => call<BoardState>('order/sent', o),
  remove: (id: string) => call<BoardState & { removed?: Allocation }>('alloc/delete', { id }),
  time: (key: string, time: string | null) => call<BoardState>('time', { key, time }),
  settings: (s: Record<string, unknown>) => call<BoardState>('settings', s),
  range: (from: string, to: string) => call<RangeData>(`range?from=${from}&to=${to}`),
  voucher: (ids: string[], voucher: string, from: string, to: string) => call<RangeData>('voucher', { ids, voucher, from, to }),
};
