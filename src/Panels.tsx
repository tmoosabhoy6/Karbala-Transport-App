import { motion, useDragControls } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AMIR_AR, orderChanges, orderMessages } from '../shared/accounts.ts';
import { oddTimes } from '../shared/airport.ts';
import { ampm } from '../shared/barnamaj.ts';
import { AMMAR_PRICES, DRIVERS, PROGRAMS, VEHICLES, type VehicleId } from '../shared/catalog.ts';
import type { BoardState, OrderEdit, OrderSent, SyncEvent } from '../shared/types.ts';
import { dayJobs, isOpen } from './Board.tsx';
import { CopyButton } from './fx.tsx';
import { flightTimes } from './Job.tsx';
import { useT, vName, type Lang } from './i18n.ts';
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

export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const { t, lang } = useT();
  const ref = useRef<HTMLDivElement>(null);
  const drag = useDragControls();
  const phone = matchMedia('(max-width: 640px)').matches, away = phone ? { y: '100%' } : { x: lang === 'ar' ? '-100%' : '100%' };
  // read when it is needed: a new handler comes with every board refresh, and must not move the focus while someone types
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('button, select, input, textarea')?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('keydown', key); prev?.focus?.(); };
  }, []);
  return (
    <motion.div className="sheet-wrap" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.2 } }} role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <motion.div className={cx('sheet', wide && 'wide')} role="dialog" aria-modal="true" aria-label={title} ref={ref}
        initial={away} animate={{ x: 0, y: 0 }} exit={{ ...away, transition: { duration: 0.22, ease: [0.4, 0, 1, 1] } }} transition={{ type: 'spring', stiffness: 380, damping: 40 }}
        drag={phone ? 'y' : false} dragListener={false} dragControls={drag} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.7 }}
        onDragEnd={(_, i) => { if (i.offset.y > 110 || i.velocity.y > 600) onClose(); }}>
        <div className="sheet-head" onPointerDown={e => { if (phone && !(e.target as Element).closest('button')) drag.start(e); }}>
          <h2>{title}</h2>
          <button type="button" className="btn btn-ghost icon-btn" onClick={onClose} aria-label={t.close}><Icon name="x" /></button>
        </div>
        <Band className="band-thin" height={14} />
        <div className="sheet-body">{children}</div>
      </motion.div>
    </motion.div>
  );
}

/** Booked departures whose leaving time cannot be right, so none goes out on the order or the image unseen. */
export function OddTimes({ odd, title, select }: { odd: ReturnType<typeof oddTimes>; title: string; select?: (key: string) => void }) {
  const { t, lang } = useT();
  if (!odd.length) return null;
  return <div className="notice bad" role="alert">
    <Icon name="alert" />
    <div>{title}
      {odd.map(({ a, job, why, time }) => {
        const text = <><bdi>{job.flight} · {a.snap?.groups ?? job.groups} · {vName(a.vehicle, lang)}</bdi> · {t.oddTime(ampm(time), flightTimes(job), why === 'early')}</>;
        return <div key={a.id}>{select ? <button type="button" className="btn btn-sm btn-ghost" onClick={() => select(job.key)}>{text}</button> : text}</div>;
      })}
      <small>{t.oddHelp}</small>
    </div>
  </div>;
}

/* ---------------- WhatsApp order ---------------- */

type SaveOrder = (o: { date: string; lang: string; only?: string; text: string | null; base?: string }) => Promise<boolean>;

export function WhatsAppPanel({ board, date, onClose, flash, save, sent }: { board: BoardState; date: string; onClose: () => void; flash: (s: string, bad?: boolean) => void; save: SaveOrder;
  sent: (o: { date: string; lang: string; only?: string; text: string }) => void }) {
  const { t, lang } = useT();
  const [msgLang, setMsgLang] = useState<Lang>(lang);
  const [only, setOnly] = useState<string | undefined>(undefined);
  const drivers = useMemo(() => DRIVERS.filter((d) => board.allocations.some((a) => a.date === date && !a.job.startsWith('faiz|') && a.driver === d.id)), [board, date]);
  const messages = useMemo(() => orderMessages(board, date, msgLang, only), [board, date, msgLang, only]);
  const open = dayJobs(board, date).filter((j) => isOpen(j, board) && !board.allocations.some((a) => a.job === j.key)).length;
  return (
    <Sheet title={`${t.whatsapp} · ${weekday(date, lang)} ${dayMonth(date, lang)}`} onClose={onClose}>
      <OddTimes odd={oddTimes(date, board.jobs, board.allocations)} title={t.oddOpen} />
      {open > 0 && <div className="notice warn" role="status"><Icon name="alert" /> {t.orderOpen(open)}</div>}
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
      {messages.map(({ to, light, generated, edit, last }) => <OrderText key={`${date}|${msgLang}|${to}`} title={light ? t.orderLight : undefined}
        date={date} generated={generated} edit={edit} last={last} sent={(text) => sent({ date, lang: msgLang, only: to, text })}
        rtl={msgLang === 'ar'} flash={flash} save={(text) => save({ date, lang: msgLang, only: to, text, base: generated })} />)}
    </Sheet>
  );
}

/** The message, editable. What the desk types is saved for that day, language and driver until it is rebuilt from the bookings. */
function OrderText({ date, title, generated, edit, last, rtl, flash, save, sent }: {
  date: string;
  title?: string; generated: string; edit?: OrderEdit; last?: OrderSent; rtl: boolean; flash: (s: string, bad?: boolean) => void; sent: (text: string) => void; save: (text: string | null) => Promise<boolean>;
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
  const edited = dirty ? text !== generated : !!edit;
  const since = last && orderChanges(last.text, text), changed = !!since && since.added.length + since.removed.length > 0;
  const changes = since && [`*${rtl ? 'تعديل' : 'Changes'}*    ${date.split('-').reverse().join('/')}`,
    ...(since.removed.length ? [rtl ? '*إلغاء*' : '*Cancel*', ...since.removed] : []),
    ...(since.added.length ? [rtl ? '*إضافة*' : '*Add*', ...since.added] : [])].join('\n\n');
  return (
    <section className="wa-msg">
      {title && <h3>{title}</h3>}
      {last && <div className={cx('sent', changed && 'changed')} role="status">
        <p><Icon name={changed ? 'alert' : 'check'} size={16} /> {changed ? <b>{t.orderChanged}</b> : t.orderSentAt(new Date(last.at + 3 * 3600_000).toISOString().slice(11, 16))}</p>
        {changed && ([['added', t.orderAdded], ['removed', t.orderGone]] as const).map(([k, title]) => since[k].length > 0 && <div key={k} className={k}>
          <small>{title}</small><ul>{since[k].map((line, i) => <li key={i} dir={rtl ? 'rtl' : 'ltr'}>{line}</li>)}</ul></div>)}
        {changed && changes && <div className="change-copy">{rtl ? 'التعديلات فقط' : 'Changes only'} <CopyButton text={changes} flash={flash} /></div>}
      </div>}
      <div className="wa-bubble" dir={rtl ? 'rtl' : 'ltr'}>
        <textarea className="wa-text" aria-label={title ?? t.whatsapp} value={text} rows={Math.min(28, text.split('\n').length + 1)}
          onChange={(e) => { setText(e.target.value); setDirty(true); }} onBlur={keep} />
      </div>
      {edited ? (
        <p className="wa-edited">
          <span><Icon name="check" size={14} /> {t.orderEdited}{edit && edit.base !== generated && <em className="warn"> · {t.orderStale}</em>}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={reset}>{t.orderReset}</button>
        </p>
      ) : <p className="help">{t.orderHelp}</p>}
      <div className="sheet-foot">
        {(!last || changed) && <button className="btn" disabled={!text.trim()} onClick={() => sent(text)}><Icon name="check" size={16} />{rtl ? 'تسجيل كمرسل' : 'Mark as sent'}</button>}
        <CopyButton text={text} flash={flash} onDone={() => sent(text)} />
        <a className="btn btn-wa" onClick={() => sent(text)} href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
          <Icon name="whatsapp" size={18} /> {t.openWhatsApp}
        </a>
      </div>
    </section>
  );
}

/* ---------------- what happened ---------------- */

export function LogPanel({ log, onClose }: { log: SyncEvent[]; onClose: () => void }) {
  const { t, lang } = useT();
  const days = new Map<string, SyncEvent[]>();
  for (const l of log) { const d = new Date(l.at + 3 * 3600_000).toISOString().slice(0, 10); days.set(d, [...days.get(d) ?? [], l]); }
  return <Sheet title={t.log} onClose={onClose}>
    {!log.length && <p className="help">{t.logEmpty}</p>}
    {[...days].map(([d, list]) => <section className="log-day" key={d}>
      <h3>{weekday(d, lang, 'long')} {dayMonth(d, lang, 'long')}</h3>
      <ul>{list.map((l, i) => <li key={i} className={l.level}><time>{new Date(l.at + 3 * 3600_000).toISOString().slice(11, 16)}</time><span dir="auto">{l.text}</span></li>)}</ul>
    </section>)}
  </Sheet>;
}

/* ---------------- Haji Ammar's prices ---------------- */

const PRICED: VehicleId[] = ['bus55', 'bus', 'coaster28', 'coaster', 'hiace', 'staria', 'tahoe', 'carnival', 'tucson', 'taxi'];

export function PricesPanel({ board, onClose: close, save }: { board: BoardState; onClose: () => void; save: (s: Record<string, unknown>) => Promise<boolean> }) {
  const { t, lang } = useT();
  const [grid, setGrid] = useState(() => structuredClone(board.settings.prices));
  const [nida, setNida] = useState(() => ({ ...board.settings.nida }));
  const [amir, setAmir] = useState(() => ({ ...board.settings.amir }));
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(grid) !== JSON.stringify(board.settings.prices) || JSON.stringify(nida) !== JSON.stringify(board.settings.nida)
    || JSON.stringify(amir) !== JSON.stringify(board.settings.amir);
  const say = (en: string, ar: string) => lang === 'ar' ? ar : en;
  const onClose = () => { if (!dirty || confirm(say('Close without saving the new prices?', 'الإغلاق بدون حفظ الأسعار الجديدة؟'))) close(); };
  return (
    <Sheet title={`${t.prices} · حجي عمار`} onClose={onClose} wide>
      <p className="help">{t.pricesHelp}</p>
      <div className="notice warn"><Icon name="alert" /> {say('A new price also changes earlier bookings that use this list. Bookings with a typed price stay as they are.', 'السعر الجديد يغيّر أيضاً الحجوزات السابقة المسعّرة من هذه القائمة. الحجوزات ذات السعر المكتوب لا تتغير.')}</div>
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
          {(['bus55', 'bus', 'coaster28', 'coaster'] as VehicleId[]).map((v) => (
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
          {(['bus55', 'bus', 'coaster28', 'coaster'] as VehicleId[]).map((v) => (
            <label className="field" key={v}>
              <span>{lang === 'ar' ? VEHICLES.find((x) => x.id === v)!.ar : VEHICLES.find((x) => x.id === v)!.en}</span>
              <input inputMode="numeric" aria-label={`${AMIR_AR} ${v}`} value={fmt(amir[v] ?? 0)} onChange={(e) => setAmir((n) => ({ ...n, [v]: Number(e.target.value.replace(/\D/g, '')) || 0 }))} />
            </label>
          ))}
        </div>
      </div>
      <div className="sheet-foot">
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={async () => {
          if (!confirm(say('Replace every edited price, Nida and Ziyarat al-Amir rate with the printed list?', 'استبدال كل الأسعار والنداء وزيارة الامير المعدّلة بالقائمة المطبوعة؟'))) return;
          setBusy(true); if (await save({ reset: true })) close(); setBusy(false); }}>{t.resetPrices}</button>
        <button type="button" className="btn btn-primary" disabled={busy || !dirty} onClick={async () => { setBusy(true); if (await save({ prices: grid, nida, amir })) close(); setBusy(false); }}>{busy ? t.saving : t.save}</button>
      </div>
    </Sheet>
  );
}
