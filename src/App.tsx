import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { addDays } from '../shared/barnamaj.ts';
import type { Allocation, BoardState } from '../shared/types.ts';
import { Accounts } from './Accounts.tsx';
import { api } from './api.ts';
import logo from './assets/logo.png';
import { LangCtx, STRINGS, useT, type Lang, type T } from './i18n.ts';
import { Icon, type IconName } from './icons.tsx';
import type { Actions } from './Job.tsx';
import { Band, PricesPanel, WhatsAppPanel } from './Panels.tsx';
import { cx, dayMonth, relDay, weekday } from './util.ts';
import { AirportView, AtrafView, DayView, dayTotal, PrivateView, SubvenueView, type Tab } from './Views.tsx';

const TABS: { id: Tab; icon: IconName }[] = [
  { id: 'today', icon: 'day' }, { id: 'airport', icon: 'land' }, { id: 'atraf', icon: 'dome' },
  { id: 'subvenue', icon: 'swap' }, { id: 'private', icon: 'car' }, { id: 'accounts', icon: 'receipt' },
];

const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

function readHash(): { tab: Tab; date?: string } {
  const [tab, date] = location.hash.replace(/^#\/?/, '').split('/');
  return { tab: (TABS.some((t) => t.id === tab) ? tab : 'today') as Tab, date: /^\d{4}-\d\d-\d\d$/.test(date ?? '') ? date : undefined };
}

export default function App() {
  const [lang, setLang] = useState<Lang>(() => (store.get('lang') === 'ar' ? 'ar' : 'en'));
  const t = STRINGS[lang];
  const [board, setBoard] = useState<BoardState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(() => readHash().tab);
  const [date, setDate] = useState<string | undefined>(() => readHash().date);
  const [panel, setPanel] = useState<'wa' | 'prices' | null>(null);
  const [toast, setToast] = useState<{ text: string; bad?: boolean; n: number } | null>(null);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    store.set('lang', lang);
  }, [lang]);

  const load = useCallback(async () => {
    try { setBoard(await api.board()); setError(null); } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => {
    void load();
    const h = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 20_000);
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(h); window.removeEventListener('focus', onFocus); };
  }, [load]);

  const day = date ?? board?.today;
  useEffect(() => {
    const h = `#/${tab}${date ? `/${date}` : ''}`;
    if (location.hash !== h) history.replaceState(null, '', h);
  }, [tab, date]);
  useEffect(() => {
    const on = () => { const r = readHash(); setTab(r.tab); setDate(r.date); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  const flash = (text: string, bad = false) => setToast({ text, bad, n: Date.now() });
  useEffect(() => { if (!toast) return; const h = setTimeout(() => setToast(null), toast.bad ? 6000 : 2200); return () => clearTimeout(h); }, [toast]);

  const run = useCallback(async (p: Promise<BoardState>, ok = STRINGS[lang].saved) => {
    try { setBoard(await p); flash(ok); return true; }
    catch (e) { flash(STRINGS[lang].errorSave + (e as Error).message, true); return false; }
  }, [lang]);

  const actions: Actions = useMemo(() => ({
    save: (a: Partial<Allocation>) => run(api.save(a)),
    remove: (id: string) => run(api.remove(id)),
    setTime: (key: string, time: string | null) => run(api.time(key, time)),
  }), [run]);

  const syncNow = async () => { setSyncing(true); await run(api.sync(), t.synced); setSyncing(false); };

  return (
    <LangCtx.Provider value={{ lang, t }}>
      <div className="app">
        <div className="masthead">
        <header className="top">
          <div className="brand">
            <img src={logo} alt="" width={46} height={49} />
            <span className="brand-name">
              <b>{t.app}</b>
              <small>{lang === 'ar' ? 'جمعية فيض حسيني' : 'Faiz-e-Husaini · Karbala'}</small>
            </span>
          </div>
          <div className="top-tools">
            <SyncBadge board={board} syncing={syncing} onSync={syncNow} error={error} />
            {board?.sync.sheetUrl && (
              <a className="btn btn-ghost icon-btn" href={board.sync.sheetUrl} target="_blank" rel="noreferrer" title={t.sheet} aria-label={t.sheet}><Icon name="sheet" /></a>
            )}
            <button type="button" className="btn btn-ghost icon-btn" onClick={() => setPanel('prices')} title={t.prices} aria-label={t.prices}><Icon name="sliders" /></button>
            <button type="button" className="btn lang-btn" onClick={() => setLang(lang === 'en' ? 'ar' : 'en')} aria-label="Language">
              <span className={cx(lang === 'en' && 'on')}>EN</span><span className={cx(lang === 'ar' && 'on')}>عربي</span>
            </button>
          </div>
        </header>
        <Band />
        </div>

        {board && day && tab !== 'accounts' && <DateRibbon board={board} date={day} onPick={(d) => setDate(d === board.today ? undefined : d)} />}

        <div className="shell">
          <nav className="tabs" aria-label="Sections">
            {TABS.map((x) => (
              <button key={x.id} type="button" className={cx('tab', tab === x.id && 'on')} onClick={() => setTab(x.id)} aria-current={tab === x.id ? 'page' : undefined}>
                <Icon name={x.icon} size={20} />
                <span className="long">{t.tabs[x.id]}</span>
                <span className="short">{t.short[x.id]}</span>
              </button>
            ))}
          </nav>

          <main className="main">
            {error && !board && <div className="notice bad"><Icon name="alert" /> {t.offline} <small>{error}</small></div>}
            {!board && !error && <Skeleton />}
            {board && day && tab !== 'accounts' && (
              <>
                <DayHead board={board} date={day} onOrder={() => setPanel('wa')} />
                <div className="view" key={`${tab}-${day}`}>
                  {tab === 'today' && <DayView board={board} date={day} actions={actions} go={setTab} />}
                  {tab === 'airport' && <AirportView board={board} date={day} actions={actions} go={setTab} />}
                  {tab === 'atraf' && <AtrafView board={board} date={day} actions={actions} go={setTab} />}
                  {tab === 'subvenue' && <SubvenueView board={board} date={day} actions={actions} go={setTab} />}
                  {tab === 'private' && <PrivateView board={board} date={day} actions={actions} go={setTab} />}
                </div>
              </>
            )}
            {board && tab === 'accounts' && <Accounts board={board} flash={flash} />}
          </main>
        </div>

        {board && day && panel === 'wa' && <WhatsAppPanel board={board} date={day} onClose={() => setPanel(null)} flash={flash} />}
        {board && panel === 'prices' && <PricesPanel board={board} onClose={() => setPanel(null)} save={(s) => run(api.settings(s))} />}

        <div className="toast-zone" aria-live="polite">
          {toast && <div key={toast.n} className={cx('toast', toast.bad && 'bad')}><Icon name={toast.bad ? 'alert' : 'check'} size={16} /> {toast.text}</div>}
        </div>
      </div>
    </LangCtx.Provider>
  );
}

/* ---------------- header pieces ---------------- */

function ago(ms: number, t: T) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 45) return t.justNow;
  const m = Math.round(s / 60);
  return m < 60 ? t.ago(m, t.min) : t.ago(Math.round(m / 60), t.h);
}

function SyncBadge({ board, syncing, onSync, error }: { board: BoardState | null; syncing: boolean; onSync: () => void; error: string | null }) {
  const { t } = useT();
  const [, tick] = useState(0);
  useEffect(() => { const h = setInterval(() => tick((x) => x + 1), 15_000); return () => clearInterval(h); }, []);
  const ok = board?.sync.nkerpOk;
  const bad = Boolean(error || board?.sync.error);
  const stale = !ok || Date.now() - ok > 5 * 60_000;
  return (
    <button type="button" className={cx('sync', bad && 'bad', !bad && stale && 'stale', (syncing || board?.sync.running) && 'busy')} onClick={onSync}
      title={board?.sync.error || error || t.syncNow}>
      <i className="dot" aria-hidden="true" />
      <span>{syncing ? t.syncing : bad ? t.syncProblem : ok ? t.lastSync(ago(Date.now() - ok, t)) : t.syncing}</span>
      <Icon name="sync" size={15} className="spin" />
    </button>
  );
}

function DateRibbon({ board, date, onPick }: { board: BoardState; date: string; onPick: (d: string) => void }) {
  const { t, lang } = useT();
  const ref = useRef<HTMLDivElement>(null);
  const days: string[] = [];
  for (let d = board.from; d <= board.to; d = addDays(d, 1)) days.push(d);
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('[aria-current="date"]');
    el?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [date]);
  const openBy = useMemo(() => {
    const m: Record<string, { open: number; all: number }> = {};
    for (const j of board.jobs) {
      const x = (m[j.date] ??= { open: 0, all: 0 });
      x.all++;
      if (!board.allocations.some((a) => a.job === j.key)) x.open++;
    }
    return m;
  }, [board]);
  const step = (n: number) => { const i = days.indexOf(date) + n; if (days[i]) onPick(days[i]); };
  return (
    <div className="dates">
      <button type="button" className="btn btn-ghost icon-btn flip" onClick={() => step(-1)} aria-label="Previous day"><Icon name="left" /></button>
      <div className="date-strip" ref={ref}>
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
      <button type="button" className="btn btn-ghost icon-btn flip" onClick={() => step(1)} aria-label="Next day"><Icon name="right" /></button>
    </div>
  );
}

function DayHead({ board, date, onOrder }: { board: BoardState; date: string; onOrder: () => void }) {
  const { t, lang } = useT();
  const tot = dayTotal(board, date);
  const rel = relDay(date, board.today, t);
  return (
    <div className="dayhead">
      <h1>
        <span>{weekday(date, lang, 'long')}</span> {dayMonth(date, lang, 'long')}
        {rel && <em>{rel}</em>}
      </h1>
      <div className="dayhead-act">
        <span className="money" title={t.dayTotal}>
          <small>{t.dayTotal}</small>
          <b>{tot.label}</b><small>IQD · {tot.vehicles} {t.vehicles}</small>
        </span>
        <button type="button" className="btn btn-wa" onClick={onOrder}><Icon name="whatsapp" size={18} /> {t.whatsapp}</button>
      </div>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="skeleton" aria-busy="true">
      <div className="sk sk-h" />
      {Array.from({ length: 6 }, (_, i) => <div key={i} className="sk sk-row" style={{ animationDelay: `${i * 80}ms` }} />)}
    </div>
  );
}
