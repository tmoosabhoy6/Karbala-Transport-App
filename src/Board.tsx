import { AnimatePresence, motion } from 'motion/react';
import { byTime as inOrder, dispatchPax, jobTime, remainingSeats } from '../shared/daily.ts';
import { faizTotal } from '../shared/faiz.ts';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { orderMessages } from '../shared/accounts.ts';
import { ampm, lineView } from '../shared/barnamaj.ts';
import { DRIVERS } from '../shared/catalog.ts';
import type { BoardState, Job, NkerpDay } from '../shared/types.ts';
import { AddFlight } from './AddFlight.tsx';
import { CopyButton, Ring } from './fx.tsx';
import { DispatchBreakdown, DispatchTotal } from './Movement.tsx';
import { useT, type Lang } from './i18n.ts';
import { Icon, type IconName } from './icons.tsx';
import { JobCard, JobDetail, jobTitle, LineEditor, type Actions } from './Job.tsx';
import { SubvenuePlan } from './Subvenue.tsx';
import { cx, fmt } from './util.ts';

export type Tab = 'today' | 'followup' | 'program' | 'airport' | 'departures' | 'atraf' | 'subvenue' | 'private' | 'accounts' | 'faiz';
export const NEW_PRIVATE = 'new:private';
export const NEW_MUSAYYAB = 'new:musayyab';
export const NEW_FLIGHT = { arrival: 'new:arrival', departure: 'new:departure', transfer: 'new:transfer' };

const byTime = (a: Job, b: Job) => Number(!!a.cancelled) - Number(!!b.cancelled) || inOrder(a, b);
export const dayJobs = (b: BoardState, date: string) => b.jobs.filter((j) => j.date === date);
export const isOpen = (j: Job, b: BoardState) => !j.cancelled && (remainingSeats(j,b.allocations)>0 || !b.allocations.some((a) => a.job === j.key));

/** Booked total for a day (vehicles + nida). */
export function dayTotal(b: BoardState, date: string) {
  const byKey = new Map(b.jobs.map((j) => [j.key, j]));
  let total = 0, vehicles = 0;
  for (const a of b.allocations) if (a.date === date) { const v = lineView(a, byKey.get(a.job), b.settings); total += v.amount + v.nidaAmount + faizTotal(a.faiz); vehicles += a.job.startsWith('faiz|') ? 0 : a.qty; }
  return { total, vehicles };
}

/* ---------------- lanes ---------------- */

interface LaneDef { id: string; title: string; icon: IconName; tone: string; jobs: Job[]; wide?: boolean; grid?: boolean; extra?: ReactNode; empty?: string; after?: ReactNode; list?: keyof NkerpDay; dated?: boolean }

function Lane({ lane, b, date, sel, onSelect, n }: { lane: LaneDef; b: BoardState; date: string; sel: string | null; onSelect: (k: string | null) => void; n: number }) {
  const { t } = useT();
  const total = lane.list && b.nkerp?.[date]?.[lane.list];
  const pax = dispatchPax(lane.jobs);
  const open = lane.jobs.filter((j) => isOpen(j, b)).length;
  return (
    <section className={cx('lane', `tone-${lane.tone}`, lane.grid && 'lane-grid')} style={{ ['--lane' as string]: n }}>
      <header className="lane-head">
        <span className="lane-mark"><Icon name={lane.icon} size={18} /></span>
        <h2>{lane.title}</h2>
        <span className="lane-meta">
          {lane.list ? <DispatchTotal total={total} jobs={lane.jobs} /> : <><b>{pax}</b> {t.pax}</>}
          {lane.jobs.length > 0 && <> {open ? <em>{t.stillOpen(open)}</em> : <em className="ok"><Icon name="check" size={12} /></em>}</>}
        </span>
        <DispatchBreakdown total={total} />
      </header>
      <motion.div className="lane-body" layoutScroll>
        {lane.extra}
        {lane.jobs.length === 0 && !lane.extra && <p className="lane-empty">{lane.list && !total ? t.loading : <><Icon name={lane.icon} size={34} className="empty-draw" />{lane.empty ?? t.nothingDay}</>}</p>}
        <div className="cards">
          <AnimatePresence initial={false} mode="popLayout">
            {lane.jobs.map((j, i) => (
              <motion.div key={j.key} layout="position" className="card-slot" exit={{ opacity: 0, scale: 0.92 }} transition={{ type: 'spring', stiffness: 420, damping: 38 }}>
                <JobCard job={j} allocs={b.allocations} settings={b.settings} selected={sel === j.key} wide={lane.wide} dated={lane.dated}
                  onSelect={() => onSelect(sel === j.key ? null : j.key)} index={i} />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
        {lane.after}
      </motion.div>
    </section>
  );
}

function ToursTable({ job }: { job: Job }) {
  const { t } = useT();
  return (
    <div className="tours-table">
      <table>
        <thead><tr><th>{t.tourIds}</th><th>{t.group}</th><th className="hide-s">{t.notes}</th><th>{t.pax}</th></tr></thead>
        <tbody>
          {job.tours.map((tr, i) => (
            <tr key={tr.code + i} style={{ ['--i' as string]: Math.min(i, 16) }}><td dir="ltr"><b>{tr.code}</b></td><td>{tr.group}</td><td className="hide-s dim">{tr.leader}</td><td className="num">{tr.pax}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BoardView({ tab, b, date, sel, onSelect, actions }: { actions: Actions; tab: Tab; b: BoardState; date: string; sel: string | null; onSelect: (k: string | null) => void }) {
  const { t, lang } = useT();
  const jobs = dayJobs(b, date).sort(byTime);
  const of = (...types: string[]) => jobs.filter((j) => types.includes(j.type));
  const upcoming = (type: string) => b.jobs.filter((j) => j.type === type && j.date > date).sort((x, y) => x.date.localeCompare(y.date) || byTime(x, y)).slice(0, 12);
  const addFlight = (type: 'arrival' | 'departure') => <button type="button" className={cx('btn btn-add', sel === NEW_FLIGHT[type] && 'on')} onClick={() => onSelect(NEW_FLIGHT[type])}><Icon name="plus" size={16} /> {t.addFlight[type]}</button>;
  let lanes: LaneDef[] = [];
  if (tab === 'today') {
    lanes = [
      { id: 'arr', title: t.arrivals, icon: 'land', tone: 'arr', list: 'arrival', jobs: of('arrival'), after: addFlight('arrival') },
      { id: 'dep', title: t.departures, icon: 'takeoff', tone: 'dep', list: 'departure', jobs: of('departure'), after: addFlight('departure') },
      { id: 'other', title: `${t.section.atraf} · ${t.section.subvenue} · ${t.section.private}`, icon: 'dome', tone: 'atr', jobs: of('atrafK', 'atrafB', 'musayyab', 'kn', 'private') },
    ];
  } else if (tab === 'atraf') {
    const k = of('atrafK'), g = of('atrafB'), m = of('musayyab');
    lanes = [
      { id: 'k', title: t.atrafK, icon: 'dome', tone: 'atr', jobs: k, after: k[0]?.tours.length ? <ToursTable job={k[0]} /> : undefined },
      { id: 'b', title: t.atrafB, icon: 'dome', tone: 'dep', jobs: g, after: g[0]?.tours.length ? <ToursTable job={g[0]} /> : undefined },
      { id: 'm', title: t.musayyab, icon: 'dome', tone: 'sub', jobs: m, after: (
        <button type="button" className={cx('btn btn-add', sel === NEW_MUSAYYAB && 'on')} onClick={() => onSelect(NEW_MUSAYYAB)}><Icon name="plus" size={16} /> {t.addMusayyab}</button>
      ), extra: !m.length ? <p className="lane-help">{t.musayyabHelp}</p> : undefined },
    ];
  } else if (tab === 'subvenue') {
    const kn = of('kn');
    lanes = [
      { id: 'kn', title: t.kn, icon: 'swap', tone: 'sub', list: 'transfer', jobs: kn, extra: <>
        <button className="btn btn-add" type="button" onClick={() => onSelect(NEW_FLIGHT.transfer)}><Icon name="plus" size={16} /> {lang === 'ar' ? 'إضافة أو نقل مجموعة' : 'Add or move a tour'}</button>
        <p className="inbound">{t.nk} <b>{b.nkerp?.[date]?.transfer?.inboundTransport ?? '—'}</b> {t.withTransport}</p></>, after: kn[0] && <SubvenuePlan job={kn[0]} b={b} actions={actions} onEdit={() => onSelect(kn[0].key)} /> },
      { id: 'next', title: `${t.kn} · ${t.comingDays}`, icon: 'day', tone: 'sub', jobs: upcoming('kn'), wide: true, dated: true, empty: t.nothingComing },
    ];
  } else if (tab === 'private') {
    lanes = [
      { id: 'p', title: t.tabs.private, icon: 'car', tone: 'pri', jobs: of('private'), wide: true, empty: t.privateHelp, after: (
        <button type="button" className={cx('btn btn-add', sel === NEW_PRIVATE && 'on')} onClick={() => onSelect(NEW_PRIVATE)}><Icon name="plus" size={16} /> {t.newPrivate}</button>
      ) },
      { id: 'next', title: `${t.tabs.private} · ${t.comingDays}`, icon: 'day', tone: 'pri', jobs: upcoming('private'), wide: true, dated: true, empty: t.nothingComing },
    ];
  }
  return (
    <div className={cx('lanes', `lanes-${lanes.length}`, tab === 'subvenue' && 'lanes-plan')} key={`${tab}-${date}`}>
      {lanes.map((l, i) => <Lane key={l.id} lane={l} b={b} date={date} sel={sel} onSelect={onSelect} n={i} />)}
    </div>
  );
}

/* ---------------- the inspector ---------------- */

export function Inspector({ tab, b, date, sel, onSelect, actions, flash }: {
  tab: Tab; b: BoardState; date: string; sel: string | null; onSelect: (k: string | null) => void; actions: Actions; flash: (s: string, bad?: boolean) => void;
}) {
  const { t } = useT();
  const job = sel ? b.jobs.find((j) => j.key === sel) : undefined;
  if (job) {
    // booking a day goes trip by trip: the next open one is always a tap away
    const open = dayJobs(b, date).sort(byTime).filter((j) => isOpen(j, b) && j.key !== job.key);
    const next = open.find((j) => byTime(j, job) > 0) ?? open[0];
    return <div className="insp-in" key={job.key}>
      <JobDetail jobs={b.jobs} job={job} allocs={b.allocations} settings={b.settings} actions={actions} onClose={() => onSelect(null)} />
      {next && <button type="button" className="next-open" onClick={() => onSelect(next.key)}>
        <span><small>{t.nextOpen} · {open.length}</small><b>{ampm(jobTime(next)) || '—'} · {jobTitle(next, t)}</b></span><i>{next.pax} {t.pax}</i><Icon name="right" size={18} className="flip-x" />
      </button>}
    </div>;
  }
  if (sel === NEW_FLIGHT.arrival || sel === NEW_FLIGHT.departure || sel === NEW_FLIGHT.transfer) {
    return <div className="insp-in" key={`${sel}-${date}`}><AddFlight type={sel === NEW_FLIGHT.transfer ? 'transfer' : sel === NEW_FLIGHT.arrival ? 'arrival' : 'departure'} b={b} date={date} actions={actions} onClose={() => onSelect(null)} /></div>;
  }
  if (sel === NEW_MUSAYYAB || sel === NEW_PRIVATE || (tab === 'private' && !sel)) {
    const musayyab = sel === NEW_MUSAYYAB;
    const blank: Job = musayyab
      ? { key: `musayyab|${date}`, type: 'musayyab', section: 'atraf', date, groups: 'MUSAYYAB', codes: '', pax: 0, tours: [], route: 'MUSAYYAB', program: 'musayyab', vehicle: 'coaster', source: 'typed' }
      : { key: 'private|new', type: 'private', section: 'private', date, groups: '', codes: '', pax: 0, tours: [], route: '', program: 'internal', vehicle: 'carnival', source: 'typed' };
    return (
      <div className="insp-in" key={sel ?? 'private'}>
        <div className={cx('detail', musayyab ? 'tone-sub' : 'tone-pri')}>
          <div className="detail-head">
            <span className="detail-mark"><Icon name={musayyab ? 'dome' : 'car'} size={22} /></span>
            <div className="detail-title"><h2>{musayyab ? t.addMusayyab : t.newPrivate}</h2><small>{musayyab ? t.musayyabHelp : t.privateHelp}</small></div>
            {sel && <button type="button" className="btn btn-ghost icon-btn" onClick={() => onSelect(null)} aria-label={t.close}><Icon name="x" /></button>}
          </div>
          <LineEditor key={`${sel}-${date}`} job={blank} settings={b.settings} actions={actions} onDone={() => onSelect(null)} />
        </div>
      </div>
    );
  }
  return <div className="insp-in" key={`sum-${date}`}><DaySummary b={b} date={date} onSelect={onSelect} actions={actions} flash={flash} /></div>;
}

function DaySummary({ b, date, onSelect, actions, flash }: { b: BoardState; date: string; onSelect: (k: string | null) => void; actions: Actions; flash: (s: string, bad?: boolean) => void }) {
  const { t, lang } = useT();
  const jobs = dayJobs(b, date).filter((j) => !j.cancelled).sort(byTime);
  const open = jobs.filter((j) => isOpen(j, b));
  const needTime = jobs.filter((j) => j.needsTime);
  const booked = jobs.length - open.length;
  const drivers = useMemo(() => {
    const m = new Map<string, { vehicles: number; amount: number }>();
    const byKey = new Map(b.jobs.map((j) => [j.key, j]));
    for (const a of b.allocations) {
      if (a.date !== date) continue;
      const v = lineView(a, byKey.get(a.job), b.settings);
      const x = m.get(a.driver) ?? { vehicles: 0, amount: 0 };
      x.vehicles += a.job.startsWith('faiz|') ? 0 : a.qty; x.amount += v.amount + v.nidaAmount + faizTotal(a.faiz);
      m.set(a.driver, x);
    }
    return DRIVERS.filter((d) => m.has(d.id)).map((d) => ({ d, ...m.get(d.id)! }));
  }, [b, date]);
  const [msgLang, setMsgLang] = useState<Lang>(lang);
  useEffect(() => setMsgLang(lang), [lang]);
  // the order as the desk edited it on the WhatsApp screen, else the one built from the bookings
  const messages = useMemo(() => orderMessages(b, date, msgLang).map((m) => ({ ...m, text: m.edit?.text ?? m.generated })), [b, date, msgLang]);

  return (
    <div className="summary">
      <div className="sum-progress">
        <Ring part={booked} of={jobs.length}>{open.length || <Icon name="check" size={26} />}</Ring>
        <div>
          <h2>{open.length ? t.open : t.allBooked}</h2>
          <p>{booked} / {jobs.length} {t.booked.toLowerCase()}</p>
        </div>
      </div>

      {needTime.length > 0 && (
        <div className="sum-sec">
          <h3><Icon name="alert" size={15} /> {t.needsTime}</h3>
          {needTime.map((j) => (
            <button type="button" key={j.key} className="sum-row warn-row" onClick={() => onSelect(j.key)}>
              <b dir="ltr">{j.flight}</b><span>{j.nkerpTimes?.map(ampm).join(' · ')}</span><Icon name="right" size={15} className="flip" />
            </button>
          ))}
        </div>
      )}

      {open.length > 0 && (
        <div className="sum-sec">
          <h3>{t.open}</h3>
          {open.map((j) => (
            <button type="button" key={j.key} className="sum-row" onClick={() => onSelect(j.key)}>
              <b>{ampm(jobTime(j)) || '—'}</b><span>{j.section === 'airport' ? `${j.flight} · ${j.groups}` : `${jobTitle(j, t)} · ${j.groups}`}</span><i>{j.pax}</i>
            </button>
          ))}
        </div>
      )}

      {drivers.length > 0 && (
        <div className="sum-sec">
          <h3>{t.driver}</h3>
          {drivers.map(({ d, vehicles, amount }) => (
            <div key={d.id} className="sum-row static"><b>{d.ar}</b><span>{vehicles} {t.vehicles}</span><i className="money-i">{fmt(amount)}</i></div>
          ))}
        </div>
      )}

      <div className="sum-sec wa-sec">
        <h3><Icon name="whatsapp" size={15} /> {t.whatsapp}
          <span className="seg seg-sm">
            <button type="button" className={cx(msgLang === 'ar' && 'on')} onClick={() => setMsgLang('ar')}>عربي</button>
            <button type="button" className={cx(msgLang === 'en' && 'on')} onClick={() => setMsgLang('en')}>EN</button>
          </span>
        </h3>
        {messages.map(({ to, light, text }) => <div className="wa-msg" key={to}>
          {light && <h4>{t.orderLight}</h4>}
          <pre className="wa-preview" dir={msgLang === 'ar' ? 'rtl' : 'ltr'}>{text}</pre>
          <div className="wa-act">
            <CopyButton text={text} flash={flash} onDone={() => actions.sent({ date, lang: msgLang, only: to, text })} />
            <a className="btn btn-wa" onClick={() => actions.sent({ date, lang: msgLang, only: to, text })} href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"><Icon name="whatsapp" size={16} /> {t.openWhatsApp}</a>
          </div>
        </div>)}
      </div>
    </div>
  );
}

