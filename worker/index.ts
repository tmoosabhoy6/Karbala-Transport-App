/// <reference types="@cloudflare/workers-types" />
/**
 * Karbala Transport Worker: serves the web app and its API, and runs the once-a-minute sync:
 * NKERP (Karbala arrivals, departures, sub-venue transfers) + KRB - 25 (Atraf and Baghdad totals) → jobs,
 * and the booked vehicles → the accounts Google Sheet. All state lives in one SQLite-backed Durable Object.
 */
import { DurableObject } from 'cloudflare:workers';
import { assignLoads, dailyJobs, canJoin, followDeparture, grounded, movementTime, type DailyFields } from '../shared/daily.ts';
import { returnQuantities } from '../shared/airport.ts';
import { validFaiz } from '../shared/faiz.ts';
import { ziyarats } from '../shared/program.ts';
import { accountRows, isBooking, orderKey } from '../shared/accounts.ts';
import { addDays, buildJobs, DEFAULT_SETTINGS, lineView, normFlight, type Lists } from '../shared/barnamaj.ts';
import { driver, DRIVERS, PROGRAMS, vehicle, VEHICLES } from '../shared/catalog.ts';
import type { Allocation, BoardState, DeskFlight, Job, KrbDay, OrderEdit, OrderSent, Settings, SyncEvent, SyncStatus, TourRow, TourSplit } from '../shared/types.ts';
import { followUp } from '../shared/followup.ts';
import { reviewKey } from '../shared/booking.ts';
import { Sheets } from './google.ts';
import { deskTime, pinFlights } from '../shared/flights.ts';
import { refreshFlights, type FlightCache } from './flights.ts';
import { headingRows, KRB_TAB, parseKrb } from './krb.ts';
import { LIST_NAMES, Nkerp, type ListName } from './nkerp.ts';
import { addFlight, listChanges, readList, reconcile, splitTours, undoMove, type ListCache } from './transport.ts';
import { EMPTY_SHEET, ensureLayout, writeAll, type SheetMemory } from './sheet.ts';
// @ts-expect-error: a Text module (wrangler rule), the built web app
import APP from '../dist/app.html';

interface Env {
  TRANSPORT: DurableObjectNamespace<Transport>;
  NKERP_LOGIN_ID: string;
  NKERP_PASSWORD: string;
  GOOGLE_SERVICE_ACCOUNT_JSON: string;
  SHEET_ID: string;
  KRB_SHEET_ID: string;
}

const localNow = (t = Date.now()) => new Date(t + 3 * 3600_000).toISOString().slice(0, 16);
const today = (t = Date.now()) => localNow(t).slice(0, 10);
const range = (from: string, to: string) => { const out: string[] = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; };
const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s);
const PAST_DAYS = 7;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Written into the page by scripts/inline.mjs. An open tab compares it with its own to know a newer page is out. */
const BUILD: string = (APP as string).match(/name="build" content="(\w+)"/)?.[1] ?? '';
/** The script is most of the page, so it has its own address per build and a browser keeps it. The edge strips ETags from HTML. */
const [SCRIPT_TAG = '', SCRIPT = ''] = (APP as string).match(/<script type="module">([\s\S]*?)<\/script>/) ?? [];
const PAGE = SCRIPT && BUILD ? (APP as string).replace(SCRIPT_TAG, () => `<script type="module" src="/app.${BUILD}.js"></script>`) : APP as string;
/** A booked vehicle in one line of the activity list. */
const booking = (a: Allocation) => `${a.qty} × ${vehicle(a.vehicle).en}, ${driver(a.driver).en}, ${a.snap?.groups || a.group || a.job.split('|')[0]} ${a.date.slice(8)}/${a.date.slice(5, 7)}`;

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await fn(items[i++]); }));
}

export class Transport extends DurableObject<Env> {
  private sql: SqlStorage;
  private cache = new Map<string, unknown>();
  private nkerp: Nkerp;
  private sheets: Sheets | null = null;
  private krbSheets: Sheets | null = null;
  private running: Promise<unknown> | null = null;
  private sheetLock: Promise<unknown> = Promise.resolve();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS kv (key TEXT NOT NULL, part INTEGER NOT NULL, value TEXT NOT NULL, PRIMARY KEY (key, part))');
    this.nkerp = new Nkerp(() => ({ id: env.NKERP_LOGIN_ID, password: env.NKERP_PASSWORD }));
  }

  /* ---------- storage (JSON values, chunked under SQLite's row limit) ---------- */

  private get<T>(key: string, fallback: T): T {
    if (this.cache.has(key)) return this.cache.get(key) as T;
    const parts = this.sql.exec<{ value: string }>('SELECT value FROM kv WHERE key = ? ORDER BY part', key).toArray();
    const v = parts.length ? JSON.parse(parts.map((p) => p.value).join('')) : fallback;
    this.cache.set(key, v);
    return v as T;
  }

  private put(key: string, value: unknown) {
    this.cache.set(key, value);
    const s = JSON.stringify(value);
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('DELETE FROM kv WHERE key = ?', key);
      for (let i = 0; i * 500_000 < s.length; i++) this.sql.exec('INSERT INTO kv (key, part, value) VALUES (?, ?, ?)', key, i, s.slice(i * 500_000, (i + 1) * 500_000));
    });
  }

  private log(level: SyncEvent['level'], text: string) {
    const log = this.get<SyncEvent[]>('log', []);
    log.unshift({ at: Date.now(), level, text });
    this.put('log', log.slice(0, 200));
  }

  private settings(): Settings {
    const s = this.get<Partial<Settings>>('settings', {});
    const prices = { ...DEFAULT_SETTINGS.prices };
    for (const [k, v] of Object.entries(s.prices ?? {})) prices[k as keyof typeof prices] = { ...prices[k as keyof typeof prices], ...v };
    return { ...DEFAULT_SETTINGS, ...s, prices, nida: { ...DEFAULT_SETTINGS.nida, ...(s.nida ?? {}) }, amir: { ...DEFAULT_SETTINGS.amir, ...(s.amir ?? {}) } };
  }

  private allocs() { return this.get<Allocation[]>('allocs', []); }

  /* ---------- jobs ---------- */

  /** NKERP's lists with the desk's split tours put on their real flights. */
  private flights(lists: Record<string, ListCache> = this.get('lists', {})) {
    return splitTours(lists, this.get<TourSplit[]>('splits', []));
  }

  private lists(from: string, to: string, lists: Record<string, ListCache>): Lists {
    const out: Lists = { arrival: [], departure: [], transfer: [] };
    // departures a day later can leave Karbala on the last day of the window
    for (const [k, v] of Object.entries(lists)) {
      const date = k.split('/')[0];
      if (date < from || date > addDays(to, 1)) continue;
      out.arrival.push(...(v.rows.arrival ?? []));
      out.departure.push(...(v.rows.departure ?? []));
      out.transfer.push(...(v.rows.transfer ?? []));
    }
    return out;
  }

  private schedule(from: string, to: string, lists: Record<string, ListCache>) {
    const krbAll = this.get<Record<string, KrbDay>>('krb', {});
    const krb: Record<string, KrbDay> = {};
    for (const [d, v] of Object.entries(krbAll)) if (d >= from && d <= to) krb[d] = v;
    const start = addDays(from, -1), end = addDays(to, 1);
    const daily = this.get<Record<string, DailyFields>>('daily', {});
    const lines = this.allocs();
    const { selected } = this.get<FlightCache>('flightWatch', { attempts: {}, checks: {} });
    const jobs = buildJobs(this.lists(start, end, lists), krb, this.get('times', {}), lines, start, end, today(), selected, daily);
    return dailyJobs(jobs, daily, lines);
  }

  /** What the desk sees. A grounded flight counts only in NKERP's totals, unless vehicles are still booked on it. */
  private shown(schedule: Job[], from: string, to: string) {
    return schedule.filter(j => j.date >= from && j.date <= to && !(j.cancelled && grounded(j)));
  }

  jobs(from: string, to: string) {
    return this.shown(this.schedule(from, to, this.flights()), from, to);
  }

  /** Keep each booked line's labels (groups, tour IDs, pax, route) so the accounts stay right after NKERP forgets a day. */
  private snapshot() {
    const allocs = this.allocs();
    if (!allocs.length) return;
    const dates = allocs.map((a) => a.date).sort();
    const first = dates[0] < addDays(today(), -40) ? addDays(today(), -40) : dates[0];
    // a day wider each way: a changed flight time can put a booked departure on the day before or after its booking
    const jobs = this.jobs(addDays(first, -1), addDays(dates[dates.length - 1], 1));
    const byKey = new Map(jobs.map((j) => [j.key, j]));
    const s = this.settings();
    let changed = false;
    const returns = returnQuantities(jobs,allocs,s);
    for (const job of jobs) {
      assignLoads(job, allocs);
      if (!followDeparture(job, allocs, today())) continue;
      changed = true;
      this.log('info', `${job.flight} pickup moved to ${job.date}${job.time ? ` at ${job.time}` : ''} with its vehicles`);
    }
    for (const a of allocs) {
      const job = byKey.get(a.job);
      if (!job) continue;
      if (a.returnQty !== returns.get(a.id)) {
        a.returnQty = returns.get(a.id);
        changed = true;
      }
      const v = lineView(a, job, s);
      const snap = { groups: v.groups, codes: v.codes, pax: v.pax, route: v.route, time: v.time };
      if (JSON.stringify(snap) !== JSON.stringify(a.snap)) { a.snap = snap; changed = true; }
    }
    if (changed) this.put('allocs', allocs);
  }

  board(from?: string, to?: string): BoardState {
    const s = this.settings();
    const t = today();
    const f = from ?? addDays(t, -PAST_DAYS), e = to ?? addDays(t, s.daysAhead);
    const lists = this.flights();
    const schedule = this.schedule(f, e, lists);
    const times = { ...this.get<Record<string, string>>('times', {}) };
    const { checks, selected } = this.get<FlightCache>('flightWatch', { attempts: {}, checks: {} });
    const daily = this.get<Record<string, DailyFields>>('daily', {});
    for (const j of schedule) if (j.section === 'airport') {
      const keys = [j.key, ...j.daily?.joined ?? []];
      for (const k of keys) {
        const auto = (j.bookedFlights?.[k] || selected?.[k]) && !daily[k]?.fixedFlight;
        const typed = times[k];
        if (auto) delete times[k];
        else if (typed) (j.typedLegs ??= []).push(k);
        if (!checks[k]) continue;
        const [,day,,flight] = k.split('|');
        const desk = (!j.bookedFlights?.[k] && typed) || deskTime(j, day, flight);
        (j.checks ??= {})[k] = { ...checks[k], desk };
      }
    }
    const sync = { ...this.get<SyncStatus>('sync', {}) };
    let nkerp: BoardState['nkerp'] = {};
    try { nkerp = reconcile(range(f, e), lists, schedule); }
    catch (err) {
      // A legacy cache mismatch must not turn a successful booking into a failed save response.
      sync.error = [sync.error, `NKERP: ${(err as Error).message}`].filter(Boolean).join(' · ');
    }
    const krbAll = this.get<Record<string, KrbDay>>('krb', {});
    const krb: Record<string, KrbDay> = {};
    for (const [d, { pehliTours, wadaTours, ...v }] of Object.entries(krbAll)) if (d >= f && d <= e) krb[d] = v; // the board has no use for those two
    return {
      now: Date.now(), today: t, from: f, to: e, jobs: this.shown(schedule, f, e),
      nkerp,
      orders: Object.fromEntries(Object.entries(this.get<Record<string, OrderEdit>>('orders', {})).filter(([k]) => k.slice(0, 10) >= f && k.slice(0, 10) <= e)),
      sent: Object.fromEntries(Object.entries(this.get<Record<string, OrderSent>>('sent', {})).filter(([k]) => k.slice(0, 10) >= f && k.slice(0, 10) <= e)),
      allocations: this.allocs().filter((a) => a.date >= f && a.date <= e && !a.job.startsWith('voucher|')),
      times, krb, settings: s,
      sync: { ...sync, running: Boolean(this.running), sheetUrl: this.env.SHEET_ID ? `https://docs.google.com/spreadsheets/d/${this.env.SHEET_ID}/edit` : undefined },
      log: this.get<SyncEvent[]>('log', []).slice(0, 60),
    };
  }

  /* ---------- sync ---------- */

  tick(force = false) {
    if (this.running) return this.running;
    // the alarm and the cron both call this; one run a minute is enough
    if (!force && Date.now() - (this.get<SyncStatus>('sync', {}).lastRun ?? 0) < 45_000) return Promise.resolve();
    this.running = this.sync(force).finally(() => { this.running = null; });
    return this.running;
  }

  private async sync(force: boolean) {
    // Existing bookings predate the lock. Save their current plan before either background feed can change it.
    const lines = this.allocs(), from = addDays(today(), -1);
    if (lines.some(a => a.date >= from && !a.bookedFlights && /^(arrival|departure)\|/.test(a.job))) {
      const jobs = this.jobs(from, addDays(today(), this.settings().daysAhead));
      if (pinFlights(jobs, lines, this.get<FlightCache>('flightWatch', { attempts: {}, checks: {} }).selected)) this.put('allocs', lines);
    }
    const started = Date.now();
    const status = this.get<SyncStatus>('sync', {});
    status.lastRun = started;
    const problems: string[] = [];
    await Promise.all([
      this.watchFlights().catch(e => console.warn('Flight check failed', e)),
      this.pullNkerp(force).then(() => { status.nkerpOk = Date.now(); }, (e) => problems.push(`NKERP: ${(e as Error).message}`)),
      this.pullKrb().then(() => { status.krbOk = Date.now(); }, (e) => problems.push(`KRB - 25: ${(e as Error).message}`)),
    ]);
    try { this.snapshot(); } catch (e) { problems.push(`Labels: ${(e as Error).message}`); }
    try { await this.syncSheet(force); status.sheetOk = Date.now(); } catch (e) { problems.push(`Sheet: ${(e as Error).message}`); }
    status.error = problems.join(' · ') || undefined;
    if (!problems.length) status.lastOk = Date.now();
    status.ms = Date.now() - started;
    this.put('sync', status);
    const lastErr = this.get<string>('lastError', '');
    // the same trouble names another row or date on every read: write it down once
    const kind = (text: string) => text.replace(/\d+/g, '');
    if (problems.length && kind(problems.join()) !== kind(lastErr)) this.log('error', problems.join(' · '));
    if (!problems.length && lastErr) this.log('info', 'Sync recovered');
    this.put('lastError', problems.join());
  }

  private async pullNkerp(force: boolean) {
    const s = this.settings();
    const t = today();
    // Readers keep seeing the last complete board while the next batch is in flight.
    const lists = { ...this.get<Record<string, ListCache>>('lists', {}) };
    const now = Date.now();
    type Job = { date: string; list: ListName; due: number; hot: boolean };
    const jobs: Job[] = [];
    for (const date of range(addDays(t, -1), addDays(t, s.daysAhead + 1))) for (const list of LIST_NAMES) {
      const age = now - (lists[`${date}/${list}`]?.at ?? 0);
      const hot = date >= t && date <= addDays(t, 2);
      const every = hot ? 0 : date <= addDays(t, 4) ? 4 * 60_000 : 15 * 60_000;
      if (force || age >= every || lists[`${date}/${list}`]?.error) jobs.push({ date, list, due: age - every, hot });
    }
    for (const date of range(addDays(t, -PAST_DAYS), addDays(t, -2))) for (const list of LIST_NAMES) {
      const age = now - (lists[`${date}/${list}`]?.at ?? 0);
      if (force || age >= 6 * 3600_000 || lists[`${date}/${list}`]?.error) jobs.push({ date, list, due: age - 1e12, hot: false });
    }
    jobs.sort((a, b) => Number(b.hot) - Number(a.hot) || b.due - a.due);
    const picked = jobs.slice(0, force ? 70 : 24);
    const before = { ...lists };
    await pool(picked, 6, async (j) => {
      const key = `${j.date}/${j.list}`;
      try {
        lists[key] = await readList(this.nkerp, j.list, j.date, lists[key]);
      } catch (e) {
        lists[key] = { ...(lists[key] ?? { rows: {}, at: 0 }), error: (e as Error).message };
      }
    });
    for (const k of Object.keys(lists)) if (k.split('/')[0] < addDays(t, -120)) delete lists[k];
    const start = addDays(t, -PAST_DAYS), end = addDays(t, s.daysAhead);
    const flights = this.flights(lists);
    reconcile(range(start, end), flights, this.schedule(start, end, flights));
    this.put('lists', lists);
    const changes = listChanges(before, lists, [t, addDays(t, 1)]);
    for (const text of changes.slice(0, 8)) this.log('info', text);
    if (changes.length > 8) this.log('info', `NKERP changed ${changes.length - 8} more tours`);
    for (const date of range(start, addDays(end, 1))) for (const list of LIST_NAMES) {
      const entry = lists[`${date}/${list}`];
      if (!entry || entry.error) throw new Error(`${date} ${list} · ${entry?.error || 'awaiting first read'}`);
    }
  }

  /** KRB - 25: find the date headings (cached 10 minutes), then read the window's blocks. */
  private async pullKrb(retry = true): Promise<void> {
    if (!this.env.KRB_SHEET_ID || !this.env.GOOGLE_SERVICE_ACCOUNT_JSON) throw new Error('KRB - 25 is not configured');
    this.krbSheets ??= new Sheets(JSON.parse(this.env.GOOGLE_SERVICE_ACCOUNT_JSON), this.env.KRB_SHEET_ID);
    let heads = this.get<{ at: number; rows: { row: number; date: string }[] }>('krbHeads', { at: 0, rows: [] });
    if (Date.now() - heads.at > 10 * 60_000 || !heads.rows.length) {
      const [colA] = await this.krbSheets.read([`'${KRB_TAB}'!A1:A`]);
      heads = { at: Date.now(), rows: headingRows(colA) };
      this.put('krbHeads', heads);
    }
    const t = today(), s = this.settings();
    const want = heads.rows.filter((h) => h.date >= addDays(t, -PAST_DAYS) && h.date <= addDays(t, s.daysAhead + 2));
    if (!want.length) throw new Error('no date blocks found for the coming days; the tab layout may have changed');
    const next = heads.rows.find((h) => h.row > want[want.length - 1].row);
    const first = want[0].row, last = (next?.row ?? want[want.length - 1].row + 120) - 1;
    const [grid] = await this.krbSheets.read([`'${KRB_TAB}'!A${first}:T${last}`]);
    let parsed: Record<string, KrbDay>;
    try { parsed = parseKrb(grid, first, want); }
    catch (err) {
      // rows were added above since the headings were read: read them again now instead of showing the desk an error
      this.put('krbHeads', { at: 0, rows: [] });
      if (retry) return this.pullKrb(false);
      throw err;
    }
    const krb = this.get<Record<string, KrbDay>>('krb', {});
    for (const date of range(addDays(t, -PAST_DAYS), addDays(t, s.daysAhead))) {
      if (krb[date] && !parsed[date]) throw new Error(`missing date block for ${date}`);
    }
    const was = { ...krb };
    Object.assign(krb, parsed);
    for (const d of Object.keys(krb)) if (d < addDays(t, -120)) delete krb[d];
    // say when the ziyarat team changes today's or tomorrow's totals
    for (const d of [t, addDays(t, 1)]) {
      const o = was[d], n = krb[d];
      if (!o || !n) continue;
      if (o.atraf !== n.atraf) this.log('info', `KRB - 25 Atraf ${d === t ? 'today' : 'tomorrow'}: ${o.atraf} → ${n.atraf} pax`);
      if (o.baghdad !== n.baghdad) this.log('info', `KRB - 25 Baghdad ${d === t ? 'today' : 'tomorrow'}: ${o.baghdad} → ${n.baghdad} pax`);
    }
    this.put('krb', krb);
  }

  private sheetClient() {
    if (!this.sheets && this.env.GOOGLE_SERVICE_ACCOUNT_JSON && this.env.SHEET_ID) this.sheets = new Sheets(JSON.parse(this.env.GOOGLE_SERVICE_ACCOUNT_JSON), this.env.SHEET_ID);
    return this.sheets;
  }

  private syncSheet(force: boolean) {
    const sheets = this.sheetClient();
    if (!sheets) return Promise.reject(new Error('Accounts sheet is not configured'));
    const job = this.sheetLock.then(async () => {
      const mem = this.get<SheetMemory>('sheet', EMPTY_SHEET);
      if (!mem.ready || mem.ids['FAIZ VEHICLES'] == null) { await ensureLayout(sheets, mem); force = true; this.log('info', 'Accounts sheet tabs created'); }
      const allocs = this.allocs();
      const dates = allocs.map((a) => a.date).sort();
      const jobs = dates.length ? this.jobs(dates[0], dates[dates.length - 1]) : [];
      await writeAll(sheets, mem, allocs, jobs, this.settings(), force);
      this.put('sheet', mem);
      const st = this.get<SyncStatus>('sync', {});
      st.sheetOk = Date.now();
      this.put('sync', st);
    });
    this.sheetLock = job.catch(() => undefined);
    return job;
  }

  /** A once-a-minute alarm keeps the sync going on its own, whether or not the cron fires. */
  private async ensureAlarm(reset = false) {
    if (reset || !(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + 60_000);
  }

  private async watchFlights() {
    const t = today(), old = this.get<FlightCache>('flightWatch', { attempts: {}, checks: {} });
    const next = await refreshFlights(this.jobs(addDays(t,-1), addDays(t,1)), t, Date.now(), old);
    if (JSON.stringify(next) !== JSON.stringify(old)) this.put('flightWatch', next);
  }

  async alarm() {
    try { await this.tick(); } finally { await this.ensureAlarm(true); }
  }

  /** Called by the cron. */
  async heartbeat() {
    await this.ensureAlarm();
    await this.tick();
  }

  /* ---------- API ---------- */

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname.replace(/^\/api\//, '');
    const body = req.method === 'POST' ? await req.json().catch(() => ({})) as any : {};
    const reply = () => json(this.board());
    const after = () => this.ctx.waitUntil(this.syncSheet(false).catch((e) => this.log('error', `Sheet: ${(e as Error).message}`)));
    this.ctx.waitUntil(this.ensureAlarm());

    if (path === 'board' && req.method === 'GET') {
      if (!this.get<SyncStatus>('sync', {}).lastRun) this.ctx.waitUntil(this.tick(true));
      return reply();
    }
    if (path === 'range' && req.method === 'GET') {
      const from = url.searchParams.get('from'), to = url.searchParams.get('to');
      if (!isDate(from) || !isDate(to) || from > to) return json({ error: 'Pick a start and end date' }, 400);
      const s = this.settings();
      const jobs = this.jobs(from, to);
      const allocations = this.allocs().filter((a) => a.date >= from && a.date <= to);
      return json({ from, to, jobs, allocations, settings: s, rows: accountRows(this.allocs(), jobs, s, from, to) });
    }
    if (path === 'sync' && req.method === 'POST') { await this.tick(true); return reply(); }

    if ((path === 'daily' || path === 'complete') && req.method === 'POST') {
      const board = this.board();
      const job = board.jobs.find(j => j.key === body?.key);
      // A pickup time can be typed for any job; joins, accommodation, tags and location belong to airport jobs.
      if (!job || (job.section !== 'airport' && ['joined','accommodation','tags','location'].some(k => k in body))) return json({ error: 'Movement unavailable' }, 400);
      const records = this.get<Record<string, DailyFields>>('daily', {});
      const fields = { ...records[job.key] };
      if (path === 'complete') {
        if (job.section !== 'airport' || typeof body.done !== 'boolean') return json({ error: 'Invalid completion' }, 400);
        if (body.date !== job.date) return json({ error: 'Movement changed. Refresh the board.' }, 409);
        const rows = followUp(board, job.date).rows.filter(r=>r.job.key === job.key);
        if ((body.at != null || rows.length > 1) && !rows.some(r=>r.at === body.at))
          return json({ error: 'Pickup changed. Refresh the board.' },409);
        const done = rows.filter(r => r.at === body.at || rows.length === 1 ? body.done : r.done);
        fields.completedOn = done.length === rows.length ? job.date : undefined;
        fields.completedPickups = done.length && !fields.completedOn ? done.map(r=>r.at) : undefined;
        this.put('daily', { ...records, [job.key]: fields });
        return reply();
      }
      if (Array.isArray(body.joined)) {
        const keys: string[] = [...new Set<string>(body.joined)];
        const booked = (key: string) => this.allocs().some(a => a.job === key);
        if (booked(job.key) || keys.some(k => {
          const other = board.jobs.find(j => j.key === k);
          return !other || !canJoin(job, other) || movementTime(job) > movementTime(other) || booked(k) || other.daily?.joined?.length;
        })) return json({ error: 'Select departures within 30 minutes at one airport, earliest first' }, 400);
        if (keys.length) {
          for (const field of ['accommodation','tags'] as const) {
            const values = [job.key,...keys].map(k=>records[k]?.[field]).filter(Boolean);
            fields[field] = [...new Set(values)].join(' / ');
          }
        }
        if (!keys.length) {
          for (const k of job.daily?.joined ?? []) records[k] = { ...records[k], joined: [] };
        }
        fields.joined = keys;
      }
      for (const k of ['accommodation','tags','pickup','location'] as const) {
        if (typeof body[k] === 'string') fields[k] = body[k].trim().slice(0,500);
      }
      if (fields.pickup && !CLOCK.test(fields.pickup)) return json({ error: 'Invalid pickup time' }, 400);
      this.put('daily', { ...records, [job.key]: fields });
      this.snapshot();
      after();
      return reply();
    }
    if (path === 'cancel' && req.method === 'POST') {
      // One flight, by its own key: it may be travelling together with others under another flight's key.
      const { key, cancelled } = body;
      const job = this.board().jobs.find(j => j.section === 'airport' && (j.key === key || j.daily?.joined?.includes(key)));
      if (!job || typeof cancelled !== 'boolean') return json({ error: 'Movement unavailable' }, 400);
      if (cancelled && this.allocs().some(a => a.job === key)) return json({ error: 'Cancel its vehicles first' }, 409);
      const records = this.get<Record<string, DailyFields>>('daily', {});
      this.put('daily', { ...records, [key]: { ...records[key], cancelled: cancelled || undefined } });
      this.log('info', `${key.split('|')[3]} on ${key.split('|')[1]} ${cancelled ? 'cancelled' : 'is back on'}`);
      this.snapshot();
      after();
      return reply();
    }
    if (path === 'alloc' && req.method === 'POST') {
      // Validate the entire selection before changing any persisted or cached line.
      const lines: Partial<Allocation>[] = body.lines ?? [body];
      if (!Array.isArray(lines) || !lines.length || lines.length > (body.review ? 100 : 30)) return json({ error: 'Invalid selection' }, 400);
      if (body.review) {
        const board = this.board();
        for (const key of new Set(lines.map(l=>l?.job))) {
          const job = board.jobs.find(j=>j.key === key);
          if (!job || job.cancelled || body.review[job.key] !== reviewKey(job, board.allocations, board.settings))
            return json({ error: 'The movement or booking changed. Review it again.' },409);
        }
      }
      const allocs = [...this.allocs()];
      const now = Date.now();
      const newJob = crypto.randomUUID();
      for (const a of lines) {
        if (!a || typeof a.job !== 'string' || !a.job || !isDate(a.date)) return json({ error: 'Missing job or date' }, 400);
        const i = a.id ? allocs.findIndex(x => x.id === a.id) : -1;
        const prev = i >= 0 ? allocs[i] : undefined;
        if (a.id && !prev) return json({ error: 'Booking no longer exists' }, 409);
        const id = prev?.id ?? crypto.randomUUID();
        const line: Allocation = {
          vehicle: 'coaster', qty: 1, driver: 'ammar', program: 'internal', price: null, nida: false,
          ...prev, ...a, date: a.date, job: a.job === 'private|new' ? 'private|' + newJob : a.job === 'faiz|new' ? 'faiz|' + id :
            a.job === 'voucher|new' ? 'voucher|' + id : a.job,
          bookedFlights: prev?.job === a.job ? prev?.bookedFlights : undefined,
          id, returnQty: prev?.returnQty, createdAt: prev?.createdAt ?? now, updatedAt: now,
        };
        if (!VEHICLES.some(v => v.id === line.vehicle) || !DRIVERS.some(d => d.id === line.driver)
          || !PROGRAMS.some(p => p.id === line.program) || !Number.isSafeInteger(line.qty) || line.qty < 1
          || ![line.price,line.pax,line.nidaRate,line.amirRate].every(x => x == null || (Number.isSafeInteger(x) && x >= 0))
          || (line.tours != null && (!Array.isArray(line.tours) || !line.tours.every(x=>typeof x === 'string' && x.length > 0)))
          || (line.split != null && (typeof line.split !== 'object' || Array.isArray(line.split) || !Object.values(line.split).every(x => Number.isSafeInteger(x) && x > 0)))
          || (line.time && !CLOCK.test(line.time))
          || (line.faiz != null && !validFaiz(line.faiz))) return json({ error: 'Invalid booking' }, 400);
        if (line.voucher != null && (typeof line.voucher !== 'string' || line.voucher.length > 40))
          return json({ error: 'Invalid voucher number' }, 400);
        const bill = line.bill;
        if (bill != null && (!line.voucher?.trim() || line.driver === 'faiz' || !Number.isSafeInteger(bill.line) || bill.line < 1
          || !Number.isSafeInteger(bill.price) || bill.price < 0 || !Number.isSafeInteger(bill.price * line.qty)
          || (bill.date != null && !isDate(bill.date)) || (bill.route != null && (typeof bill.route !== 'string' || bill.route.length > 120))
          || (bill.review != null && (typeof bill.review !== 'string' || bill.review.length > 250))
          || (bill.nidaLine != null && (!line.nida || !Number.isSafeInteger(bill.nidaLine) || bill.nidaLine < 1))))
          return json({ error: 'Invalid voucher charge' }, 400);
        if (line.accountExclusion != null && (typeof line.accountExclusion !== 'string' || line.accountExclusion.length > 250
          || (line.accountExclusion && (line.voucher || line.driver === 'faiz' || !isBooking(line)))))
          return json({ error: 'Only unvouchered hires can be excluded from Accounts' }, 400);
        const voucherOnly = line.job.startsWith('voucher|');
        if (prev && prev.job.startsWith('voucher|') !== voucherOnly) return json({ error: 'Cannot convert a booking to or from a voucher charge' }, 409);
        if (voucherOnly && (line.job !== 'voucher|' + id || !line.voucher?.trim() || typeof line.group !== 'string' || !line.group.trim()
          || !line.price || line.driver === 'faiz' || line.nida || line.amir || line.pax || line.tourText || line.tours?.length || line.snap))
          return json({ error: 'A voucher charge needs a description and a price without trip details' }, 400);
        if (line.driver !== 'faiz' && a.faiz) return json({ error: 'Faiz expenses require a Faiz vehicle' }, 400);
        if (line.driver === 'faiz') {
          line.price = 0;
          line.nida = false;
          line.amir = false;
          line.faiz ??= {};
        } else if (prev?.driver === 'faiz') {
          if (Object.values(prev.faiz ?? {}).some(x => typeof x === 'object' ? Object.values(x).some(Boolean) : Boolean(x))) return json({ error: 'Clear Faiz details before changing supplier' }, 409);
          delete line.faiz;
        }
        if (prev) allocs[i] = line;
        else allocs.push(line);
      }
      // Pin a suggested set only on confirmation, so the next sync cannot detach its passengers.
      const airport = lines.filter(a => /^(arrival|departure)\|/.test(a.job ?? ''));
      if (airport.length) {
        const records = this.get<Record<string, DailyFields>>('daily', {});
        const board = this.board();
        for (const a of airport) {
          if (a.id) continue;
          const job = board.jobs.find(j => j.key === a.job);
          if (!job || job.cancelled || job.date !== a.date) return json({ error: 'Flight changed. Refresh the board.' },409);
          if (job.daily?.joined?.length) records[job.key] = job.daily;
        }
        pinFlights(board.jobs, allocs, this.get<FlightCache>('flightWatch', { attempts: {}, checks: {} }).selected);
        this.put('daily', records);
      }
      this.put('allocs', allocs);
      this.snapshot();
      for (const a of this.allocs()) if (a.updatedAt === now) {
        if (isBooking(a)) this.log('info', `${a.createdAt === now ? 'Booked' : 'Changed'}: ${booking(a)}`);
        else if (a.job.startsWith('voucher|')) this.log('info', `Voucher ${a.voucher} · ${a.group} · ${a.price! * a.qty} IQD`);
      }
      after();
      return reply();
    }
    if (path === 'alloc/delete' && req.method === 'POST') {
      const gone = this.allocs().find((a) => a.id === body.id);
      this.put('allocs', this.allocs().filter((a) => a.id !== body.id));
      if (gone) this.log('info', gone.job.startsWith('voucher|') ? `Removed voucher charge · ${gone.voucher} · ${gone.group}` : `Cancelled: ${booking(gone)}`);
      this.snapshot();
      after();
      return json({ ...this.board(), removed: gone }); // for Undo: the line as it was saved, not as a page last saw it
    }
    if (path === 'voucher' && req.method === 'POST') {
      const ids: string[] = Array.isArray(body.ids) ? body.ids : [];
      const voucher = String(body.voucher ?? '').trim().slice(0, 40);
      const allocs = this.allocs();
      if (!ids.every(id => typeof id === 'string')) return json({ error: 'Invalid selection' }, 400);
      if (allocs.some(a => ids.includes(a.id) && (a.accountExclusion || (!voucher && a.job.startsWith('voucher|')))))
        return json({ error: 'Check the excluded booking or voucher-only charge' }, 400);
      for (const id of ids) {
        const [aid, extra] = id.split('#');
        const a = allocs.find((x) => x.id === aid);
        if (!a) continue;
        if (extra === 'amir') a.amirVoucher = voucher;
        else if (extra) a.nidaVoucher = voucher;
        else { a.voucher = voucher; if (!voucher) delete a.bill; }
        a.updatedAt = Date.now();
      }
      this.put('allocs', allocs);
      after();
      const from = isDate(body.from) ? body.from : undefined, to = isDate(body.to) ? body.to : undefined;
      if (from && to) {
        const s = this.settings(); const jobs = this.jobs(from, to);
        const allocations = allocs.filter((a) => a.date >= from && a.date <= to);
        return json({ from, to, jobs, allocations, settings: s, rows: accountRows(allocs, jobs, s, from, to) });
      }
      return reply();
    }
    if (path === 'time' && req.method === 'POST') {
      const times = this.get<Record<string, string>>('times', {});
      if (!this.board().jobs.some(j => j.section === 'airport' && (j.key === body.key || j.daily?.joined?.includes(body.key))))
        return json({ error: 'Flight changed. Refresh the board.' }, 409);
      if (body.time === null) delete times[body.key];
      else if (typeof body.time === 'string' && CLOCK.test(body.time)) times[body.key] = body.time;
      else return json({ error: 'Invalid flight time' }, 400);
      const daily = this.get<Record<string, DailyFields>>('daily', {});
      const watch = this.get<FlightCache>('flightWatch', { attempts: {}, checks: {} });
      const fixedFlight = !!body.time && !!(watch.checks[body.key] || watch.selected?.[body.key] || this.allocs().some(a => a.bookedFlights?.[body.key]));
      this.put('daily', { ...daily, [body.key]: { ...daily[body.key], fixedFlight } });
      this.put('times', times);
      this.snapshot();
      after();
      return reply();
    }
    if (path === 'tours' && req.method === 'GET') {
      // Every flight and sub-venue run these tours are on, including those the board leaves out (Safwan, grounded flights, from Najaf), and their ziyarats.
      const codes = (url.searchParams.get('codes') ?? '').split(',');
      const lists = Object.values(this.flights());
      return json({ ziyarat: ziyarats(this.get('krb', {}), codes), rows: LIST_NAMES.flatMap(type =>
        lists.flatMap((l): TourRow[] => l.rows[type] ?? []).filter(r => codes.includes(r.code)).map(r => ({ ...r, type }))) });
    }
    if (path === 'flight' && req.method === 'POST') {
      // A flight typed by the desk with the tours on it, the same for a day's Karbala → Najaf run (type transfer), or `undo`: one tour back where it was.
      const { undo, type, date, time, port, tours } = body;
      const count = (n: unknown) => Number.isSafeInteger(n) && (n as number) > 0;
      const text = (s: unknown, max: number) => typeof s === 'string' && s.trim().length > 0 && s.length <= max;
      const flight = typeof body.flight === 'string' ? normFlight(body.flight) : '';
      if (!undo && (!LIST_NAMES.includes(type) || !isDate(date) || !/^(NA|[A-Z0-9]{2} ?\d[A-Z0-9 ]{0,12})$/.test(flight)
        || typeof time !== 'string' || !CLOCK.test(time) || (type === 'transfer' ? port !== 'OT' || flight !== 'NA' : !['BA', 'NA'].includes(port)) || !Array.isArray(tours) || !tours.length || tours.length > 30
        || !tours.every(x => x && text(x.code, 20) && count(x.pax) && (x.was ? isDate(x.was.date) && text(x.was.flight, 40) && count(x.was.pax) : text(x.group, 60))))) {
        return json({ error: 'Check the flight, time and tours' }, 400);
      }
      if (!undo && grounded({ type, date, port, flight })) return json({ error: 'Iraqi Airways arrivals into Najaf are left out of the app' }, 400);
      const lists = this.get<Record<string, ListCache>>('lists', {}), splits = this.get<TourSplit[]>('splits', []);
      let next: TourSplit[];
      try { next = undo ? undoMove(splits, undo) : addFlight(lists, splits, { type, date, time, port, flight, tours }); }
      catch (e) { return json({ error: (e as Error).message }, 409); }
      // A flight left without passengers goes off the board, and its vehicles would stay booked unseen.
      const from = addDays(today(), -PAST_DAYS), to = addDays(today(), this.settings().daysAhead + 1);
      const flights = (s: TourSplit[]) => new Set(this.schedule(from, to, splitTours(lists, s)).filter(j => j.source === 'NKERP').map(j => j.key));
      const was = flights(splits), now = flights(next);
      const stranded = this.allocs().find(a => was.has(a.job) && !now.has(a.job));
      if (stranded) return json({ error: `Cancel the vehicles on ${stranded.job.split('|')[3] ?? `the sub-venue of ${stranded.date}`} first` }, 409);
      this.put('splits', next);
      const name = (f: string) => (undo ?? body).type === 'transfer' ? 'Sub-venue' : f;
      this.log('info', undo ? `${undo.code} ${undo.was ? `put back on ${name(undo.was.flight)} ${undo.was.date}` : 'removed, it was added by the desk'}`
        : `${name(flight)} on ${date}: ${(tours as DeskFlight['tours']).map(x => `${x.code} ${x.pax} pax${x.was ? ` from ${name(x.was.flight)} ${x.was.date}` : ''}`).join(', ')}`);
      this.snapshot();
      after();
      return reply();
    }
    if (path === 'order' && req.method === 'POST') {
      // The WhatsApp order as the desk edited it, kept per day, language and driver. No text = back to the generated one.
      const key = orderKey(body);
      if (!key) return json({ error: 'Invalid order' }, 400);
      const orders = { ...this.get<Record<string, OrderEdit>>('orders', {}) };
      if (typeof body.text === 'string' && body.text.trim()) orders[key] = { text: body.text.slice(0, 8000), base: String(body.base ?? '').slice(0, 8000), at: Date.now() };
      else delete orders[key];
      this.put('orders', orders);
      return reply();
    }
    if (path === 'order/sent' && req.method === 'POST') {
      const key = orderKey(body);
      if (!key || typeof body.text !== 'string') return json({ error: 'Invalid order' }, 400);
      this.put('sent', { ...this.get<Record<string, OrderSent>>('sent', {}), [key]: { text: body.text.slice(0, 8000), at: Date.now() } });
      return reply();
    }
    if (path === 'settings' && req.method === 'POST') {
      const cur = this.get<Partial<Settings>>('settings', {});
      if (body.prices) cur.prices = { ...(cur.prices ?? {}), ...body.prices };
      if (body.nida) cur.nida = { ...(cur.nida ?? {}), ...body.nida };
      if (body.amir) cur.amir = { ...(cur.amir ?? {}), ...body.amir };
      if (body.reset) { delete cur.prices; delete cur.nida; delete cur.amir; }
      this.put('settings', cur);
      this.snapshot();
      after();
      return reply();
    }
    if (path === 'health') return json({ sync: this.get('sync', {}), running: Boolean(this.running), allocs: this.allocs().length });
    return json({ error: 'Not found' }, 404);
  }
}

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      const origin = req.headers.get('origin');
      if (req.method !== 'GET' && origin && origin !== url.origin) return json({ error: 'Invalid origin' }, 403);
      const res = await env.TRANSPORT.getByName('karbala').fetch(req);
      const headers = new Headers(res.headers);
      headers.set('X-Build', BUILD);
      return new Response(res.body, { status: res.status, headers });
    }
    if (url.pathname === '/favicon.ico') return new Response(null, { status: 204 });
    if (/^\/app\.\w+\.js$/.test(url.pathname)) {
      // while a release rolls out the page and the script can come from different versions: answer, but do not let that be kept
      const same = url.pathname === `/app.${BUILD}.js`;
      return new Response(SCRIPT, { headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': same ? 'public, max-age=31536000, immutable' : 'no-store' } });
    }
    return new Response(PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' } });
  },
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(env.TRANSPORT.getByName('karbala').heartbeat());
  },
};
