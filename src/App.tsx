import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { orderChanges, whatsapp } from '../shared/accounts.ts';
import { addDays, ampm } from '../shared/barnamaj.ts';
import { byTime, dispatchPax, firstPickup, jobTime, overnight } from '../shared/daily.ts';
import type { Allocation, BoardState, Job, SyncEvent } from '../shared/types.ts';
import { BookAll } from './BookAll.tsx';
import { flightLegs, staleCheck } from '../shared/flights.ts';
import { Accounts } from './Accounts.tsx';
import { api, onNewBuild } from './api.ts';
import logoWhite from './assets/logo-white.png';
import { BoardView, dayJobs, dayTotal, Inspector, isOpen, type Tab } from './Board.tsx';
import { Daily } from './Daily.tsx';
import { Departures } from './Departures.tsx';
import { FaizLedger } from './Faiz.tsx';
import { FollowUp } from './FollowUp.tsx';
import { petals, Ticker } from './fx.tsx';
import { LangCtx, STRINGS, useT, type Lang, type T } from './i18n.ts';
import { Icon, type IconName } from './icons.tsx';
import { statusLabel, TONE, type Actions } from './Job.tsx';
import { transition, useIndicator } from './motion.ts';
import { Band, LogPanel, PricesPanel, Sheet, WhatsAppPanel } from './Panels.tsx';
import { Program } from './Program.tsx';
import { Search } from './Search.tsx';
import { cx, dayMonth, relDay, store, weekday } from './util.ts';

const TABS: { id: Tab; icon: IconName }[] = [
  { id: 'today', icon: 'day' }, { id: 'followup', icon: 'clock' }, { id: 'program', icon: 'people' }, { id: 'airport', icon: 'land' }, { id: 'departures', icon: 'image' }, { id: 'atraf', icon: 'dome' },
  { id: 'subvenue', icon: 'swap' }, { id: 'private', icon: 'car' }, { id: 'faiz', icon: 'bus' }, { id: 'accounts', icon: 'receipt' },
];

interface Place { tab: Tab; date?: string; sel: string | null }
/** #/today/2026-12-26/<job>: the browser's Back button closes a job, then goes back a day or a tab. */
function readHash(): Place {
  const [tab, date, sel] = location.hash.replace(/^#\/?/, '').split('/');
  let job: string | null = null;
  try { job = sel ? decodeURIComponent(sel) : null; } catch { /* a cut link opens the day */ }
  return { tab: (TABS.some((t) => t.id === tab) ? tab : 'today') as Tab, date: /^\d{4}-\d\d-\d\d$/.test(date ?? '') ? date : undefined, sel: job };
}

/** The board comes back whole every 20 seconds. Parts that did not change keep their identity, so nothing redraws or reloads for them. */
function keepSame(old: BoardState | null, next: BoardState): BoardState {
  if (!old) return next;
  const out = { ...next } as Record<string, unknown>;
  for (const [k, v] of Object.entries(old)) if (k in out && JSON.stringify(v) === JSON.stringify(out[k])) out[k] = v;
  return out as unknown as BoardState;
}

export default function App() {
  const [lang, setLang] = useState<Lang>(() => (store.get('lang') === 'ar' ? 'ar' : 'en'));
  const t = STRINGS[lang];
  const [board, setBoard] = useState<BoardState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const showBoard = useCallback((next: BoardState) => {
    setBoard(old => old && old.now > next.now ? old : keepSame(old, next));
    setError(null);
  }, []);
  const [{ tab, date, sel }, setPlace] = useState(readHash);
  const [dir, setDir] = useState('none'); // which way the day last moved
  const [panel, setPanel] = useState<'wa' | 'book' | 'prices' | 'log' | 'search' | null>(null);
  const [toast, setToast] = useState<{ text: string; bad?: boolean; n: number; act?: { label: string; run: () => void } } | null>(null);
  const latest = useRef(board);
  latest.current = board;
  const [syncing, setSyncing] = useState(false);
  const day = date ?? board?.today;
  const dayless = tab === 'accounts' || tab === 'faiz' || tab === 'program'; // pages with no day header

  const setSel = useCallback((sel: string | null) => setPlace(p => ({ ...p, sel })), []);
  const setTab = (tab: Tab) => transition(() => { setDir('none'); setPlace(p => ({ ...p, tab, sel: null })); });
  const setDate = (d: string, sel: string | null = null) => {
    if (d !== day) setDir(d > day! ? 'fwd' : 'back');
    setPlace(p => ({ ...p, date: d === board?.today ? undefined : d, sel }));
  };

  const openJob = (j: Job) => { if (dayless || tab === 'private') setPlace(p => ({ ...p, tab: 'today' })); setDate(j.date, j.key); };

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    store.set('lang', lang);
  }, [lang]);

  const load = useCallback(async () => {
    try { showBoard(await api.board()); } catch (e) { setError((e as Error).message); }
  }, [showBoard]);
  useEffect(() => {
    void load();
    const h = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 20_000);
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    const onShow = () => { if (document.visibilityState === 'visible') void load(); }; // phones do not send focus when the app comes back
    document.addEventListener('visibilitychange', onShow);
    return () => { clearInterval(h); window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onShow); };
  }, [load]);

  const first = useRef(true);
  useEffect(() => {
    const h = `#/${tab}${date || sel ? `/${date ?? ''}` : ''}${sel ? `/${encodeURIComponent(sel)}` : ''}`;
    if (location.hash !== h) history[first.current ? 'replaceState' : 'pushState'](null, '', h);
    first.current = false;
  }, [tab, date, sel]);
  useEffect(() => {
    const on = () => { setDir('none'); setPlace(readHash()); };
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);
  const openToday = board ? dayJobs(board, board.today).filter((j) => isOpen(j, board)).length : 0;
  useEffect(() => { document.title = `${openToday ? `(${openToday}) ` : ''}${t.app}`; }, [openToday, t]);

  const keys = useRef((_: KeyboardEvent) => {});
  keys.current = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (board && !panel) setPanel('search'); return; }
    if (panel || e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.target as HTMLElement;
    if (el.closest('input:not([type=checkbox]):not([type=radio]), textarea, select')) { if (e.key === 'Escape') el.blur(); return; } // never lose a half-typed form to Escape
    if (e.key === 'Escape' && sel) setSel(null);
    else if (e.key === '/' && board) { e.preventDefault(); setPanel('search'); }
    else if (board && day && !dayless) {
      const step = (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0) * (lang === 'ar' ? -1 : 1);
      const next = e.key.toLowerCase() === 't' ? board.today : step ? addDays(day, step) : day;
      if (next !== day && next >= board.from && next <= board.to) setDate(next);
    }
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  const flash = useCallback((text: string, bad = false, act?: { label: string; run: () => void }) => setToast({ text, bad, act, n: Date.now() }), []);
  const life = toast?.act ? (toast.n === Infinity ? 0 : 9000) : toast?.bad ? 6000 : 2200;
  useEffect(() => { if (!toast || !life) return; const h = setTimeout(() => setToast(null), life); return () => clearTimeout(h); }, [toast, life]);
  useEffect(() => {
    onNewBuild.call = () => setToast(old => old?.n === Infinity ? old : { text: STRINGS[lang].newBuild, n: Infinity, act: { label: STRINGS[lang].refresh, run: () => location.reload() } });
  }, [lang]);

  const run = useCallback(async (p: Promise<BoardState>) => {
    try { showBoard(await p); flash(STRINGS[lang].saved); return true; }
    catch (e) {
      flash(STRINGS[lang].errorSave + (e as Error).message, true);
      void load(); // the answer may have been lost after the save went through: show what the server really holds
      return false;
    }
  }, [lang, flash, showBoard, load]);

  const actions: Actions = useMemo(() => ({
    save: (a, review) => run(api.save(a, review)),
    remove: async (id: string) => {
      let was = latest.current?.allocations.find(a => a.id === id);
      const ok = await run(api.remove(id).then(({ removed, ...next }) => { was = removed ?? was; return next; }));
      if (ok && was) flash(STRINGS[lang].removed, false, { label: STRINGS[lang].undo, run: () => { setToast(null); void run(api.save([{ ...was, id: undefined }])); } });
      return ok;
    },
    setTime: (key, time) => run(api.time(key, time).then(next => {
      const job = next.jobs.find(j => j.key === key || j.daily?.joined?.includes(key));
      if (job) setPlace(p => p.sel ? { ...p, date: job.date === next.today ? undefined : job.date, sel: job.key } : p);
      return next;
    })),
    cancelFlight: (key: string, cancelled: boolean) => run(api.cancelFlight(key, cancelled)),
    addFlight: (f) => run(api.flight(f).then((next) => {
      const is = (key: string) => f.type === 'transfer' ? key === 'kn|' + f.date : key.startsWith(`${f.type}|${f.date}|${f.port}|`) && key.replace(/\s/g, '').endsWith(`|${f.flight.replace(/\s/g, '').toUpperCase()}`);
      const job = next.jobs.find((j) => is(j.key) || j.daily?.joined?.some(is));
      if (job) setPlace((p) => ({ ...p, date: job.date === next.today ? undefined : job.date, sel: job.key }));
      return next;
    })),
    undoFlight: (move) => run(api.undoFlight(move)),
    sent: (o) => { api.sent(o).then(showBoard, e => flash(STRINGS[lang].errorSave + e.message, true)); },
    setPickup: (key: string, time: string) => run(api.daily(key, { pickup: time })),
  }), [run, flash, lang, showBoard]);

  const syncNow = async () => {
    setSyncing(true);
    try {
      const next = await api.sync();
      showBoard(next);
      if (next.sync.error) flash(t.syncProblem, true);
      else flash(t.synced);
    } catch (e) { setError((e as Error).message); flash(t.syncProblem, true); }
    finally { setSyncing(false); }
  };
  const isAcc = tab === 'accounts';
  const voucherRange = sel?.match(/^voucher(?:-(\d{4}-\d\d-\d\d))?$/);
  // one failed read in a minute is retried by itself: only trouble that lasts is worth a banner
  const old = (at?: number) => !!board && board.now - (at ?? 0) > 3 * 60_000;
  const lasting = old(board?.sync.nkerpOk) || (!!board?.sync.error && (old(board.sync.krbOk) || old(board.sync.sheetOk)));
  const problem = error || (lasting ? board?.sync.error || 'NKERP' : null);
  const plain = tab === 'airport' || tab === 'departures' || tab === 'followup'; // the inspector opens only for a job

  return (
    <LangCtx.Provider value={{ lang, t }}><MotionConfig reducedMotion="user">
      <div className={cx('app', isAcc && 'is-acc', sel && 'has-sel')}>
        <Rail tab={tab} setTab={setTab} board={board} syncing={syncing} onSync={syncNow} error={problem} openToday={openToday}
          lang={lang} setLang={setLang} onPanel={setPanel} />

        <div className="stage">
          {!board && !error && <Skeleton />}
          {error && !board && <div className="notice bad"><Icon name="alert" /> {t.offline} <small>{error}</small></div>}
          {board && problem && <div className="notice bad" role="alert"><Icon name="alert" /> {t.stale} <small>{problem}</small></div>}

          {board && day && !dayless && (
            <>
              <Hero tracking={tab === 'followup'} board={board} date={day} dir={dir} onPick={setDate} onOrder={() => setPanel('wa')} sel={sel} onSelect={setSel} />
              {(tab === 'today' || tab === 'airport') && <DeskTools board={board} date={day} book={() => setPanel('book')} open={openJob} />}
              {(tab === 'today' || tab === 'atraf') && <SheetCheck board={board} date={day} />}
              <div className={cx('work', plain && 'daily-work', `dir-${dir}`)}>
                <div className="board-wrap" key={tab}>
                  {tab === 'followup' ? <FollowUp key={day} board={board} date={day} sel={sel} select={setSel} complete={(key, done, at) => run(api.complete(key, day, done, at))} /> :
                    tab === 'airport' ? <Daily key={day} board={board} date={day} sel={sel} select={setSel} save={(key, patch) => run(api.daily(key, patch))} /> :
                    tab === 'departures' ? <Departures key={day} board={board} date={day} select={setSel} flash={flash} save={(key, patch) => run(api.daily(key, patch))} /> :
                    <BoardView tab={tab} b={board} date={day} sel={sel} onSelect={setSel} actions={actions} />}
                </div>
                <aside className={cx('inspector', sel && 'open')} aria-label={t.dayView}>
                  <div className="insp-scrim" onClick={() => setSel(null)} aria-hidden="true" />
                  <div className="insp-panel">
                    <Inspector tab={tab} b={board} date={day} sel={sel} onSelect={setSel} actions={actions} flash={flash} />
                  </div>
                </aside>
              </div>
            </>
          )}
          {board && tab === 'program' && <Program key={sel} board={board} code={sel ?? ''} show={setSel} open={openJob} />}
          {board && tab === 'faiz' && <FaizLedger board={board} actions={actions}/>}
          {board && isAcc && <Accounts key={`${date}/${sel}`} board={board} flash={flash}
            voucherFrom={voucherRange ? date : undefined} voucherTo={voucherRange?.[1]} />}
        </div>

        <AnimatePresence>
          {board && day && panel === 'book' && <BookAll key={'book'+day} board={board} date={day} save={actions.save}
            close={()=>setPanel(null)} open={j=>{ setPanel(null); openJob(j); }} />}
          {board && day && panel === 'wa' && <WhatsAppPanel key="wa" board={board} date={day} onClose={() => setPanel(null)} flash={flash} save={(o) => run(api.order(o))}
            sent={actions.sent} />}
          {board && panel === 'prices' && <PricesPanel key="prices" board={board} onClose={() => setPanel(null)} save={(s) => run(api.settings(s))} />}
          {board && panel === 'log' && <LogPanel key="log" log={board.log} onClose={() => setPanel(null)} />}
        </AnimatePresence>
        {board && panel === 'search' && <Search board={board} onClose={() => setPanel(null)}
          onPick={(j) => { setPanel(null); openJob(j); }} />}

        <div className="toast-zone" aria-live="polite">
          <AnimatePresence mode="popLayout">
            {toast && <motion.div key={toast.n} className={cx('toast', toast.bad && 'bad')} initial={{ opacity: 0, y: 28, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96, transition: { duration: 0.16 } }} transition={{ type: 'spring', stiffness: 520, damping: 34 }}>
              <Icon name={toast.bad ? 'alert' : 'check'} size={16} /> {toast.text}
              {toast.act && <button type="button" onClick={toast.act.run}>{toast.act.label}</button>}
              {life > 0 && <i className="toast-life" style={{ animationDuration: `${life}ms` }} />}
            </motion.div>}
          </AnimatePresence>
        </div>
      </div>
    </MotionConfig></LangCtx.Provider>
  );
}

function SheetCheck({ board, date }: { board: BoardState; date: string }) {
  const { lang, t } = useT();
  const day = board.krb[date];
  if (!day) return <div className="notice warn" role="alert">KRB - 25 · {date} · {t.stale}</div>;
  return (['atraf', 'baghdad'] as const).map(key => {
    const listed = day[`${key}Tours`].reduce((sum, tour) => sum + tour.pax, 0);
    if (listed === day[key]) return null;
    return <div key={key} className="notice warn" role="alert">
      <Icon name="alert" /> {key === 'atraf' ? t.atrafK : t.atrafB} · KRB - 25 · {t.total} {day[key]} · {lang === 'ar' ? 'تفاصيل المجموعات' : 'Tour rows'} {listed}
    </div>;
  });
}

/* ---------------- the maroon rail ---------------- */

/** What changed in the work. Sync trouble has its own card, so it does not push the news off the list. */
const isNews = (l: SyncEvent) => l.level !== 'error' && l.text !== 'Sync recovered';
const iraqClock = (at: number) => new Date(at + 3 * 3600_000).toISOString().slice(11, 16);

function ago(ms: number, t: T) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 45) return t.justNow;
  const m = Math.round(s / 60);
  return m < 60 ? t.ago(m, t.min) : t.ago(Math.round(m / 60), t.h);
}

function Rail({ tab, setTab, board, syncing, onSync, error, openToday, lang, setLang, onPanel }: {
  tab: Tab; setTab: (t: Tab) => void; board: BoardState | null; syncing: boolean; onSync: () => void; error: string | null; openToday: number;
  lang: Lang; setLang: (l: Lang) => void; onPanel: (p: 'prices' | 'log' | 'search') => void;
}) {
  const { t } = useT();
  const nav = useRef<HTMLElement>(null);
  const ind = useIndicator(nav, '.nav-item.on', [tab, lang]);
  const [, tick] = useState(0);
  useEffect(() => { const h = setInterval(() => tick((x) => x + 1), 15_000); return () => clearInterval(h); }, []);
  const ok = board?.sync.nkerpOk;
  const bad = Boolean(error || board?.sync.error);
  const busy = syncing || board?.sync.running;
  // on a phone the sections scroll sideways: keep the open one in sight
  useEffect(() => { const n = nav.current, el = n?.querySelector<HTMLElement>('.nav-item.on'); if (n && el) n.scrollTo({ left: el.offsetLeft - n.clientWidth / 2 + el.offsetWidth / 2, behavior: 'smooth' }); }, [tab]);
  const news = board?.log.filter(isNews) ?? [];
  return (
    <aside className="rail">
      <div className="rail-brand">
        <img src={logoWhite} alt="" width={64} height={68} />
        <span><b>{t.app}</b><small>{lang === 'ar' ? 'جمعية فيض حسيني' : 'Faiz-e-Husaini Society'}</small></span>
      </div>
      <div className={cx('rail-band-wrap', busy && 'busy')}><Band dark height={14} className="rail-band" /></div>
      <button type="button" className="find-btn" onClick={() => onPanel('search')} aria-label={t.search}><Icon name="search" size={18} /><span>{t.search}</span><kbd>/</kbd></button>

      <nav className="rail-nav" ref={nav} aria-label="Sections">
        {ind && <span className="nav-ind" style={{ transform: `translateY(${ind.y}px)`, height: ind.h }} aria-hidden="true" />}
        {TABS.map((x) => (
          <button key={x.id} type="button" className={cx('nav-item', `nav-${x.id}`, tab === x.id && 'on')} onClick={() => setTab(x.id)} aria-current={tab === x.id ? 'page' : undefined}>
            <Icon name={x.icon} size={20} />
            <span className="long">{t.tabs[x.id]}</span>
            <span className="short">{t.short[x.id]}</span>
            {x.id === 'today' && openToday > 0 && <i className="nav-count">{openToday}</i>}
          </button>
        ))}
      </nav>

      <div className="rail-foot">
        <button type="button" className={cx('sync-card', bad && 'bad', busy && 'busy')} onClick={onSync} title={board?.sync.error || error || t.syncNow}>
          <i className="dot" aria-hidden="true" />
          <span><b>{busy ? t.syncing : bad ? t.syncProblem : 'NKERP · KRB - 25'}</b><small>{ok ? `${t.synced} ${ago(Date.now() - ok, t)}` : t.syncNow}</small></span>
          <Icon name="sync" size={16} className="spin" />
        </button>
        {news.length > 0 && (
          <div className="feed">
            <h3>{t.log}</h3>
            <ul>{news.slice(0, 6).map((l) => <li key={l.at + l.text}><time>{iraqClock(l.at)}</time><span dir="auto">{l.text}</span></li>)}</ul>
          </div>
        )}
        <div className="rail-tools">
          <button type="button" className="lang-btn" onClick={() => setLang(lang === 'en' ? 'ar' : 'en')} aria-label="Language">
            <span className={cx(lang === 'en' && 'on')}>EN</span><span className={cx(lang === 'ar' && 'on')}>عربي</span>
          </button>
          <button type="button" className="rail-icon" onClick={() => onPanel('log')} title={t.log} aria-label={t.log}><Icon name="list" /></button>
          <button type="button" className="rail-icon" onClick={() => onPanel('prices')} title={t.prices} aria-label={t.prices}><Icon name="sliders" /></button>
          {board?.sync.sheetUrl && <a className="rail-icon" href={board.sync.sheetUrl} target="_blank" rel="noreferrer" title={t.sheet} aria-label={t.sheet}><Icon name="sheet" /></a>}
        </div>
      </div>
    </aside>
  );
}

/* ---------------- the maroon hero: the day ---------------- */

/** The driver's copy of a day's order is out of date: what is on the order now is not what was last copied or opened. */
function orderStale(board: BoardState, date: string) {
  if (date < board.today) return false;
  return Object.entries(board.sent ?? {}).some(([key, sent]) => {
    const [d, l, only, light] = key.split('|');
    if (d !== date) return false;
    const now = whatsapp(date, board.jobs, board.allocations, board.settings, l as Lang, only || undefined, !!light), edit = board.orders?.[key];
    const { added, removed } = orderChanges(sent.text, edit?.text ?? now);
    return added.length + removed.length > 0 || (!!edit && edit.base !== now);
  });
}

function Hero({ tracking, board, date, dir, onPick, onOrder, sel, onSelect }: {
  tracking: boolean; board: BoardState; date: string; dir: string; onPick: (d: string) => void; onOrder: () => void; sel: string | null; onSelect: (k: string | null) => void;
}) {
  const { t, lang } = useT();
  const jobs = dayJobs(board, date).filter((j) => !j.cancelled).sort(byTime);
  const open = jobs.filter((j) => isOpen(j, board)).length;
  const tot = dayTotal(board, date);
  const rel = relDay(date, board.today, t);
  const stale = useMemo(() => orderStale(board, date), [board, date]);
  const strip = useRef<HTMLDivElement>(null);
  // the last open trip of this day was just booked
  const was = useRef({ date, open });
  useEffect(() => {
    if (was.current.date === date && was.current.open > 0 && open === 0 && jobs.length && strip.current) petals(strip.current);
    was.current = { date, open };
  }, [date, open, jobs.length]);
  const clock = new Date(board.now + 3 * 3600_000).toISOString().slice(11, 16);
  // the needle stands before the first trip still to come
  const next = date === board.today ? jobs.findIndex((j) => overnight(j) || (jobTime(j) ?? '99') > clock) : -1;
  return (
    <header className="hero">
      <div className="hero-top">
        <div className={cx('hero-date', `dir-${dir}`)} key={date}>
          <h1><span className="wd">{weekday(date, lang, 'long')}</span> <span className="dm">{dayMonth(date, lang, 'long')}</span></h1>
          {rel && <span className="hero-rel">{rel}</span>}
          {!rel && <button type="button" className="hero-today" onClick={() => onPick(board.today)} title={t.goToday}><Icon name="day" size={15} /> {t.today}</button>}
        </div>
        {!tracking && <dl className="hero-stats">
          <div><dt>{t.trips}</dt><dd><Ticker value={jobs.length} /></dd></div>
          <div className={cx(open > 0 && 'hot')}><dt>{t.open}</dt><dd><Ticker value={open} /></dd></div>
          <div><dt>{t.dispatchPax}</dt><dd><Ticker value={dispatchPax(jobs)} /></dd></div>
          <div className="iqd"><dt>{t.dayTotal} · IQD</dt><dd><Ticker value={tot.total} /></dd></div>
        </dl>}
        <button type="button" className={cx('btn btn-wa hero-wa', stale && 'stale')} onClick={onOrder} title={stale ? t.orderChanged : undefined}>
          <Icon name="whatsapp" size={19} /> <span>{t.whatsapp}{stale && <small>{t.orderChanged}</small>}</span></button>
      </div>

      <DateRibbon tracking={tracking} board={board} date={date} onPick={onPick} />

      {!tracking && jobs.length > 0 && (
        <div className="strip" aria-label={t.tabs.today} role="group" ref={strip} key={date}>
          {jobs.map((j, i) => {
            const st = j.needsTime ? 'time' : isOpen(j, board) ? 'open' : 'done';
            const label = `${ampm(firstPickup(j,board.allocations)) || '—'} · ${j.flight ?? t[j.type as 'atrafK'] ?? j.groups} · ${j.pax} ${t.pax} · ${st === 'time' ? t.needsTime : st === 'open' ? t.open : t.booked}`;
            return (
              <button key={j.key} type="button" className={cx('seg-j', st, `tone-${TONE[j.type]}`, sel === j.key && 'sel', i === next && 'now')}
                style={{ ['--i' as string]: i, flexGrow: Math.max(1, Math.sqrt(j.pax)) }} onClick={() => onSelect(sel === j.key ? null : j.key)} title={label} aria-label={label}>
                <span />
              </button>
            );
          })}
        </div>
      )}
      <Band dark height={18} drift className="hero-band" />
    </header>
  );
}

function DateRibbon({ tracking, board, date, onPick }: { tracking: boolean; board: BoardState; date: string; onPick: (d: string) => void }) {
  const { t, lang } = useT();
  const ref = useRef<HTMLDivElement>(null);
  const days: string[] = [];
  for (let d = board.from; d <= board.to; d = addDays(d, 1)) days.push(d);
  const ind = useIndicator(ref, '.date.on', [date, lang, days.length]);
  useEffect(() => {
    // scroll only the strip (scrollIntoView would also scroll the header and the page)
    const strip = ref.current, el = strip?.querySelector<HTMLElement>('.date.on');
    if (strip && el) strip.scrollTo({ left: el.offsetLeft - strip.clientWidth / 2 + el.offsetWidth / 2, behavior: 'smooth' });
  }, [date, lang]);
  const openBy = useMemo(() => {
    const m: Record<string, { open: number; all: number }> = {};
    for (const j of board.jobs) {
      if (j.cancelled || (tracking && j.section !== 'airport')) continue;
      const x = (m[j.date] ??= { open: 0, all: 0 });
      x.all++;
      if (tracking ? j.daily?.completedOn !== j.date : isOpen(j,board)) x.open++;
    }
    return m;
  }, [board, tracking]);
  const step = (n: number) => { const i = days.indexOf(date) + n; if (days[i]) onPick(days[i]); };
  return (
    <div className="dates">
      <button type="button" className="date-arrow flip" onClick={() => step(-1)} aria-label={t.prevDay} title={t.prevDay}><Icon name="left" /></button>
      <div className="date-strip" ref={ref}>
        {ind && <span className="date-ind" style={{ transform: `translateX(${ind.x}px)`, width: ind.w }} aria-hidden="true" />}
        {days.map((d) => {
          const c = openBy[d];
          const rel = relDay(d, board.today, t);
          return (
            <button key={d} type="button" className={cx('date', d === date && 'on', d === board.today && 'is-today', d < board.today && 'past')}
              onClick={() => onPick(d)} aria-current={d === date ? 'date' : undefined}>
              <small>{rel ?? weekday(d, lang)}</small>
              <b>{Number(d.slice(8, 10))}</b>
              <span className="date-meta">
                {c ? (c.open ? <i className="pip open">{c.open}</i> : <i className="pip ok"><Icon name="check" size={11} /></i>) : <i className="pip none" />}
              </span>
            </button>
          );
        })}
      </div>
      <button type="button" className="date-arrow flip" onClick={() => step(1)} aria-label={t.nextDay} title={t.nextDay}><Icon name="right" /></button>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="skeleton" aria-busy="true">
      <div className="sk sk-hero"><span className="sk-road"><Icon name="bus" size={34} /></span></div>
      <div className="sk-lanes">{Array.from({ length: 3 }, (_, i) => <div key={i} className="sk sk-lane" style={{ animationDelay: `${i * 120}ms` }} />)}</div>
    </div>
  );
}

function DeskTools({ board, date, book, open }: { board: BoardState; date: string; book: () => void; open: (j: Job) => void }) {
  const { lang } = useT(), ar = lang === 'ar';
  const [show, setShow] = useState(false);
  const flights = dayJobs(board,date).filter(j=>j.section === 'airport' && !j.cancelled);
  const tomorrow = date === board.today && addDays(date,1);
  const alerts = board.jobs.filter(j=>j.date === date || j.date === tomorrow)
    .flatMap(job=>flightLegs(job).filter(l=>l.changed).map(l=>({...l,job})))
    .sort((a,b)=>Number(b.review)-Number(a.review) || a.difference-b.difference);
  const legs = flights.flatMap(job=>flightLegs(job).map(l=>({...l,job})));
  const title = ar ? 'مواعيد الرحلات' : 'Flight checks';
  if (!flights.length && !alerts.length) return null;
  return <div className="desk-tools">
    {date >= board.today && !!flights.length && <button className="btn btn-primary btn-sm" onClick={book}>
      <Icon name="check" size={15} /> {ar ? 'حجز الكل' : 'Book all'}</button>}
    {legs.length > 0 && <button className="btn btn-sm" onClick={()=>setShow(true)}><Icon name="plane" size={15} /> {title} · {legs.filter(l=>l.check).length}/{legs.length}</button>}
    {show && <Sheet title={title + ' · ' + dayMonth(date,lang)} onClose={()=>setShow(false)}>
      <p className="help">{ar ? 'بتوقيت العراق. نعتمد الوقت الفعلي ثم المتوقع ثم المجدول تلقائياً. مواعيد السيارات المكتوبة تبقى ثابتة.' :
        'Iraq time. The desk uses actual, then estimated, then scheduled times automatically. Fixed vehicle pickups stay in place.'}</p>
      {legs.map(l=><button key={l.key} className={cx('flight-row', l.changed && 'diff')} onClick={()=>{setShow(false);open(l.job);}}>
        <strong><bdi>{l.flight}</bdi> · {l.type === 'arrival' ? ar ? 'وصول' : 'Arrival' : ar ? 'مغادرة' : 'Departure'} · {dayMonth(l.date,lang)}</strong>
        <span>{ar?'المكتب':'Desk'} {ampm(l.desk) || '—'} · {l.check ? statusLabel(l,ar) : ar?'غير مؤكد':'Unverified'}</span>
        {l.check && <small>{l.check.source.includes('planemapper')?'PlaneMapper':'Flight-Status'} · {staleCheck(l.check,board.now) ? ar?'نتيجة قديمة':'Stale result' : ar?'آخر فحص':'Checked'} {new Date(l.check.checked + 10800000).toISOString().slice(5,16).replace('T',' ')}</small>}
      </button>)}
    </Sheet>}
    {alerts.map(l => <button className="btn btn-sm flight-alert" key={l.key} onClick={()=>open(l.job)}>
      <Icon name="alert" size={14} /> {l.flight} · {dayMonth(l.date,lang)} · {statusLabel(l,ar)}
    </button>)}
  </div>;
}
