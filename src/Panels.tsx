import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AMIR_AR, whatsapp } from '../shared/accounts.ts';
import { AMMAR_PRICES, DRIVERS, PROGRAMS, VEHICLES, type VehicleId } from '../shared/catalog.ts';
import type { BoardState, OrderEdit } from '../shared/types.ts';
import { useT, type Lang } from './i18n.ts';
import { Icon } from './icons.tsx';
import { cx, dayMonth, fmt, weekday } from './util.ts';

/* ---------------- the arabesque band (the desk's ornament, in maroon) ---------------- */

/** One 72×28 tile of the scroll, as an SVG string (ink on ground). */
function tile(ink: string, ground: string) {
  return `<svg xmlns='http://www.w3.org/2000/svg' width='72' height='28' viewBox='0 0 72 28'>`
    + `<rect width='72' height='28' fill='${ground}'/><rect width='72' height='3.4' fill='${ink}'/><rect y='24.6' width='72' height='3.4' fill='${ink}'/>`
    + `<g fill='none' stroke='${ink}' stroke-linecap='round'><path d='M0 14 C 9 3.5, 27 3.5, 36 14 S 63 24.5, 72 14' stroke-width='3'/>`
    + `<path d='M24 7.2 C 30 10, 29.5 18.5, 23 18.5 C 18.6 18.5, 17.6 14.2, 20.8 13.1' stroke-width='2.4'/><path d='M12.6 9.2 C 11 7, 12 5.6, 14.4 5.4' stroke-width='2'/>`
    + `<path d='M48 20.8 C 42 18, 42.5 9.5, 49 9.5 C 53.4 9.5, 54.4 13.8, 51.2 14.9' stroke-width='2.4'/><path d='M59.4 18.8 C 61 21, 60 22.4, 57.6 22.6' stroke-width='2'/></g>`
    + `<g fill='${ink}'><path d='M5 22.5 C 4.6 17.2, 10 14.6, 14.6 16.4 C 12.6 19.4, 10 21.8, 5 22.5 Z'/><path d='M67 5.5 C 67.4 10.8, 62 13.4, 57.4 11.6 C 59.4 8.6, 62 6.2, 67 5.5 Z'/></g></svg>`;
}
const uri = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
export const BAND_LIGHT = uri(tile('#7e2a33', '#ffffff'));
export const BAND_DARK = uri(tile('#f3d9dc', '#5a1b23'));

/** The arabesque scroll band (the desk's ornament). `dark` is the light-on-maroon version; `drift` slowly moves it. */
export function Band({ className, height = 22, dark, drift }: { className?: string; height?: number; dark?: boolean; drift?: boolean }) {
  return <div className={cx('band', drift && 'drift', className)} aria-hidden="true"
    style={{ height, backgroundImage: dark ? BAND_DARK : BAND_LIGHT, ['--bw' as string]: `${(72 * height) / 28}px` }} />;
}

/* ---------------- a side sheet ---------------- */

function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const { t } = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('button, select, input, textarea')?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('keydown', key); prev?.focus?.(); };
  }, [onClose]);
  return (
    <div className="sheet-wrap" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={cx('sheet', wide && 'wide')} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="btn btn-ghost icon-btn" onClick={onClose} aria-label={t.close}><Icon name="x" /></button>
        </div>
        <Band className="band-thin" height={14} />
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

/* ---------------- WhatsApp order ---------------- */

type SaveOrder = (o: { date: string; lang: string; only?: string; text: string | null; base?: string }) => Promise<boolean>;

export function WhatsAppPanel({ board, date, onClose, flash, save }: { board: BoardState; date: string; onClose: () => void; flash: (s: string) => void; save: SaveOrder }) {
  const { t, lang } = useT();
  const [msgLang, setMsgLang] = useState<Lang>(lang);
  const [only, setOnly] = useState<string | undefined>(undefined);
  const drivers = useMemo(() => DRIVERS.filter((d) => board.allocations.some((a) => a.date === date && !a.job.startsWith('faiz|') && a.driver === d.id)), [board, date]);
  const generated = useMemo(() => whatsapp(date, board.jobs, board.allocations, board.settings, msgLang, only), [board, date, msgLang, only]);
  return (
    <Sheet title={`${t.whatsapp} · ${weekday(date, lang)} ${dayMonth(date, lang)}`} onClose={onClose}>
      <div className="wa-controls">
        <div className="field">
          <span>{t.orderFor}</span>
          <div className="chips">
            <button type="button" className={cx('chip', !only && 'on')} onClick={() => setOnly(undefined)}><span>{t.everyone}</span></button>
            {drivers.map((d) => (
              <button type="button" key={d.id} className={cx('chip', only === d.id && 'on')} onClick={() => setOnly(d.id)}><span>{d.ar}</span></button>
            ))}
          </div>
        </div>
        <div className="field">
          <span>{t.messageLang}</span>
          <div className="seg">
            <button type="button" className={cx(msgLang === 'ar' && 'on')} onClick={() => setMsgLang('ar')}>عربي</button>
            <button type="button" className={cx(msgLang === 'en' && 'on')} onClick={() => setMsgLang('en')}>English</button>
          </div>
        </div>
      </div>
      <OrderText key={`${date}|${msgLang}|${only ?? ''}`} generated={generated} edit={board.orders?.[`${date}|${msgLang}|${only ?? ''}`]}
        rtl={msgLang === 'ar'} flash={flash} save={(text) => save({ date, lang: msgLang, only, text, base: generated })} />
    </Sheet>
  );
}

/** The message, editable. What the desk types is saved for that day, language and driver until it is rebuilt from the bookings. */
function OrderText({ generated, edit, rtl, flash, save }: {
  generated: string; edit?: OrderEdit; rtl: boolean; flash: (s: string) => void; save: (text: string | null) => Promise<boolean>;
}) {
  const { t } = useT();
  const source = edit?.text ?? generated;
  const [text, setText] = useState(source);
  const [dirty, setDirty] = useState(false);
  // follow the bookings (the board reloads every 20 seconds) until the desk starts typing
  useEffect(() => { if (!dirty) setText(source); }, [source, dirty]);
  const latest = useRef(text);
  latest.current = text;
  const keep = async () => {
    if (!dirty) return;
    const sent = text;
    // typing that continued while the save was on its way stays in the box
    if (sent === source || (await save(sent.trim() && sent !== generated ? sent : null) && latest.current === sent)) setDirty(false);
  };
  // closing the sheet or switching driver or language keeps what was typed, like leaving the box does
  const keepRef = useRef(keep);
  keepRef.current = keep;
  useEffect(() => () => { void keepRef.current(); }, []);
  const reset = async () => { if (!edit || await save(null)) { setDirty(false); setText(generated); } };
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); flash(t.copied); }
    catch { const ta = document.querySelector<HTMLTextAreaElement>('.wa-text'); ta?.select(); document.execCommand('copy'); flash(t.copied); }
  };
  const edited = dirty ? text !== generated : !!edit;
  return (
    <>
      <div className="wa-bubble" dir={rtl ? 'rtl' : 'ltr'}>
        <textarea className="wa-text" aria-label={t.whatsapp} value={text} rows={Math.min(28, text.split('\n').length + 1)}
          onChange={(e) => { setText(e.target.value); setDirty(true); }} onBlur={keep} />
      </div>
      {edited ? (
        <p className="wa-edited">
          <span><Icon name="check" size={14} /> {t.orderEdited}{edit && edit.base !== generated && <em className="warn"> · {t.orderStale}</em>}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={reset}>{t.orderReset}</button>
        </p>
      ) : <p className="help">{t.orderHelp}</p>}
      <div className="sheet-foot">
        <button type="button" className="btn" onClick={copy}><Icon name="copy" size={16} /> {t.copy}</button>
        <a className="btn btn-wa" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
          <Icon name="whatsapp" size={18} /> {t.openWhatsApp}
        </a>
      </div>
    </>
  );
}

/* ---------------- Haji Ammar's prices ---------------- */

const PRICED: VehicleId[] = ['bus', 'coaster28', 'coaster', 'hiace', 'staria', 'carnival', 'tucson', 'taxi'];

export function PricesPanel({ board, onClose, save }: { board: BoardState; onClose: () => void; save: (s: Record<string, unknown>) => Promise<boolean> }) {
  const { t, lang } = useT();
  const [grid, setGrid] = useState(() => structuredClone(board.settings.prices));
  const [nida, setNida] = useState(() => ({ ...board.settings.nida }));
  const [amir, setAmir] = useState(() => ({ ...board.settings.amir }));
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(grid) !== JSON.stringify(board.settings.prices) || JSON.stringify(nida) !== JSON.stringify(board.settings.nida)
    || JSON.stringify(amir) !== JSON.stringify(board.settings.amir);
  return (
    <Sheet title={`${t.prices} · حجي عمار`} onClose={onClose} wide>
      <p className="help">{t.pricesHelp}</p>
      <div className="table-scroll">
        <table className="prices">
          <thead>
            <tr>
              <th />
              {PRICED.map((v) => { const veh = VEHICLES.find((x) => x.id === v)!; return <th key={v}>{lang === 'ar' ? veh.ar : veh.en}<small>{veh.seats}</small></th>; })}
            </tr>
          </thead>
          <tbody>
            {PROGRAMS.filter(p=>p.id!=='safwan').map((p) => (
              <tr key={p.id}>
                <th scope="row">{p.ar}{lang === 'en' && <small>{p.en}</small>}</th>
                {PRICED.map((v) => {
                  const val = grid[p.id]?.[v];
                  const changed = val !== AMMAR_PRICES[p.id][v];
                  return (
                    <td key={v}>
                      <input inputMode="numeric" className={cx(changed && 'changed')} value={val ?? ''} aria-label={`${p.en} ${v}`}
                        onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, '')); setGrid((g) => ({ ...g, [p.id]: { ...g[p.id], [v]: n || 0 } })); }} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="field nida-rates">
        <span>{t.nidaRates}</span>
        <div className="f-row">
          {(['bus', 'coaster28', 'coaster'] as VehicleId[]).map((v) => (
            <label className="field" key={v}>
              <span>{lang === 'ar' ? VEHICLES.find((x) => x.id === v)!.ar : VEHICLES.find((x) => x.id === v)!.en}</span>
              <input inputMode="numeric" value={fmt(nida[v] ?? 0)} onChange={(e) => setNida((n) => ({ ...n, [v]: Number(e.target.value.replace(/\D/g, '')) || 0 }))} />
            </label>
          ))}
        </div>
      </div>
      <div className="field nida-rates">
        <span>{t.amirRates}</span>
        <div className="f-row">
          {(['bus', 'coaster28', 'coaster'] as VehicleId[]).map((v) => (
            <label className="field" key={v}>
              <span>{lang === 'ar' ? VEHICLES.find((x) => x.id === v)!.ar : VEHICLES.find((x) => x.id === v)!.en}</span>
              <input inputMode="numeric" aria-label={`${AMIR_AR} ${v}`} value={fmt(amir[v] ?? 0)} onChange={(e) => setAmir((n) => ({ ...n, [v]: Number(e.target.value.replace(/\D/g, '')) || 0 }))} />
            </label>
          ))}
        </div>
      </div>
      <div className="sheet-foot">
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={async () => { setBusy(true); if (await save({ reset: true })) { setGrid(structuredClone(AMMAR_PRICES)); onClose(); } setBusy(false); }}>{t.resetPrices}</button>
        <button type="button" className="btn btn-primary" disabled={busy || !dirty} onClick={async () => { setBusy(true); if (await save({ prices: grid, nida, amir })) onClose(); setBusy(false); }}>{busy ? t.saving : t.save}</button>
      </div>
    </Sheet>
  );
}
