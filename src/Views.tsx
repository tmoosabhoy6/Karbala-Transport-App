import { useState } from 'react';
import { lineView } from '../shared/barnamaj.ts';
import type { BoardState, Job } from '../shared/types.ts';
import { useT } from './i18n.ts';
import { Icon } from './icons.tsx';
import { JobRow, LineEditor, type Actions } from './Job.tsx';
import { cx, fmt } from './util.ts';

export type Tab = 'today' | 'airport' | 'atraf' | 'subvenue' | 'private' | 'accounts';

interface ViewProps { board: BoardState; date: string; actions: Actions; go: (t: Tab) => void }

const dayJobs = (b: BoardState, date: string) => b.jobs.filter((j) => j.date === date);
const isOpen = (j: Job, b: BoardState) => !b.allocations.some((a) => a.job === j.key);

function List({ jobs, b, actions, empty }: { jobs: Job[]; b: BoardState; actions: Actions; empty?: string }) {
  const { t } = useT();
  if (!jobs.length) return <p className="empty-line">{empty ?? t.nothingSection}</p>;
  return (
    <div className="list">
      {jobs.map((j) => <JobRow key={j.key} job={j} allocs={b.allocations} settings={b.settings} actions={actions} />)}
    </div>
  );
}

/* ---------------- Day plan (the dashboard) ---------------- */

export function DayView({ board: b, date, actions, go }: ViewProps) {
  const { t } = useT();
  const jobs = dayJobs(b, date);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const open = jobs.filter((j) => isOpen(j, b));
  const needTime = jobs.filter((j) => j.needsTime);
  const count = (pred: (j: Job) => boolean) => jobs.filter(pred);
  const air = count((j) => j.section === 'airport'), atr = count((j) => j.section === 'atraf'), sub = count((j) => j.section === 'subvenue'), pri = count((j) => j.section === 'private');
  const sum = (js: Job[]) => js.reduce((s, j) => s + j.pax, 0);
  const shown = onlyOpen ? open : jobs;
  const timed = shown.filter((j) => j.time), untimed = shown.filter((j) => !j.time);

  if (!jobs.length) {
    return (
      <div className="empty-day">
        <Icon name="day" size={28} />
        <h2>{t.nothingDay}</h2>
        <p>{t.nothingDayHelp}</p>
        <div className="empty-act">
          <button type="button" className="btn" onClick={() => go('private')}><Icon name="car" size={16} /> {t.newPrivate}</button>
          <button type="button" className="btn" onClick={() => go('atraf')}><Icon name="dome" size={16} /> {t.addMusayyab}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="day">
      <div className="day-status">
        <p className="status-line">
          {open.length ? <><b className="c-open">{t.stillOpen(open.length)}</b><span className="of"> / {jobs.length}</span></> : <b className="c-ok"><Icon name="check" size={16} /> {t.allBooked}</b>}
          {needTime.length > 0 && <b className="c-warn"><Icon name="alert" size={15} /> {needTime.length} × {t.needsTime.toLowerCase()}</b>}
        </p>
        <div className="seg" role="group">
          <button type="button" className={cx(!onlyOpen && 'on')} onClick={() => setOnlyOpen(false)}>{jobs.length} · {t.total}</button>
          <button type="button" className={cx(onlyOpen && 'on')} onClick={() => setOnlyOpen(true)}>{open.length} · {t.open}</button>
        </div>
      </div>

      <nav className="index" aria-label={t.tabs.today}>
        <button type="button" onClick={() => go('airport')} className="ix tone-arr"><Icon name="land" size={17} /><span>{t.section.airport}</span><b>{air.length}</b><small>{sum(air)} {t.pax}</small></button>
        <button type="button" onClick={() => go('atraf')} className="ix tone-atr"><Icon name="dome" size={17} /><span>{t.section.atraf}</span><b>{atr.length}</b><small>{sum(atr)} {t.pax}</small></button>
        <button type="button" onClick={() => go('subvenue')} className="ix tone-sub"><Icon name="swap" size={17} /><span>{t.section.subvenue}</span><b>{sub.length}</b><small>{sum(sub)} {t.pax}</small></button>
        <button type="button" onClick={() => go('private')} className="ix tone-pri"><Icon name="car" size={17} /><span>{t.section.private}</span><b>{pri.length}</b><small>{sum(pri)} {t.pax}</small></button>
      </nav>

      {shown.length === 0 ? <p className="empty-line"><Icon name="check" size={16} /> {t.allBooked}</p> : (
        <div className="list">
          {[...timed, ...untimed].map((j) => <JobRow key={j.key} job={j} allocs={b.allocations} settings={b.settings} actions={actions} />)}
        </div>
      )}
    </div>
  );
}

/* ---------------- Arrivals & departures ---------------- */

export function AirportView({ board: b, date, actions }: ViewProps) {
  const { t } = useT();
  const jobs = dayJobs(b, date);
  const arr = jobs.filter((j) => j.type === 'arrival'), dep = jobs.filter((j) => j.type === 'departure');
  const pax = (js: Job[]) => js.reduce((s, j) => s + j.pax, 0);
  return (
    <div className="split">
      <section>
        <h2 className="sec-h tone-arr"><Icon name="land" size={18} /> {t.arrivals} <small>{arr.length} · {pax(arr)} {t.pax}</small></h2>
        <List jobs={arr} b={b} actions={actions} />
      </section>
      <section>
        <h2 className="sec-h tone-dep"><Icon name="takeoff" size={18} /> {t.departures} <small>{dep.length} · {pax(dep)} {t.pax}</small></h2>
        <List jobs={dep} b={b} actions={actions} />
      </section>
    </div>
  );
}

/* ---------------- Atraf: Karbala, Baghdad, Musayyab ---------------- */

export function AtrafView({ board: b, date, actions }: ViewProps) {
  const { t } = useT();
  const jobs = dayJobs(b, date);
  const k = jobs.filter((j) => j.type === 'atrafK'), g = jobs.filter((j) => j.type === 'atrafB'), m = jobs.filter((j) => j.type === 'musayyab');
  const [adding, setAdding] = useState(false);
  const mJob: Job = m[0] ?? {
    key: `musayyab|${date}`, type: 'musayyab', section: 'atraf', date, groups: 'MUSAYYAB', codes: '', pax: 0, tours: [],
    route: 'MUSAYYAB', program: 'musayyab', vehicle: 'coaster', source: 'typed',
  };
  return (
    <div className="stack">
      <section>
        <h2 className="sec-h tone-atr"><Icon name="dome" size={18} /> {t.atrafK}</h2>
        <List jobs={k} b={b} actions={actions} />
      </section>
      <section>
        <h2 className="sec-h tone-atr"><Icon name="dome" size={18} /> {t.atrafB}</h2>
        <List jobs={g} b={b} actions={actions} />
      </section>
      <section>
        <h2 className="sec-h tone-atr"><Icon name="dome" size={18} /> {t.musayyab} <small>{t.musayyabHelp}</small></h2>
        {m.length > 0 && <List jobs={m} b={b} actions={actions} />}
        {!m.length && (adding
          ? <div className="card-pad"><LineEditor job={mJob} settings={b.settings} actions={actions} onDone={() => setAdding(false)} /></div>
          : <button type="button" className="btn btn-add" onClick={() => setAdding(true)}><Icon name="plus" size={16} /> {t.addMusayyab}</button>)}
      </section>
    </div>
  );
}

/* ---------------- Sub-venue ---------------- */

export function SubvenueView({ board: b, date, actions }: ViewProps) {
  const { t } = useT();
  const jobs = dayJobs(b, date);
  return (
    <div className="stack">
      <section>
        <h2 className="sec-h tone-sub"><Icon name="swap" size={18} /> {t.kn}</h2>
        <List jobs={jobs.filter((j) => j.type === 'kn')} b={b} actions={actions} />
      </section>
      <section>
        <h2 className="sec-h tone-sub"><Icon name="swap" size={18} /> {t.nk}</h2>
        <List jobs={jobs.filter((j) => j.type === 'nk')} b={b} actions={actions} />
      </section>
    </div>
  );
}

/* ---------------- Private bookings ---------------- */

export function PrivateView({ board: b, date, actions }: ViewProps) {
  const { t } = useT();
  const jobs = dayJobs(b, date).filter((j) => j.type === 'private');
  const [adding, setAdding] = useState(false);
  const blank: Job = { key: 'private|new', type: 'private', section: 'private', date, groups: '', codes: '', pax: 0, tours: [], route: '', program: 'internal', vehicle: 'carnival', source: 'typed' };
  return (
    <div className="stack">
      <section>
        <h2 className="sec-h tone-pri"><Icon name="car" size={18} /> {t.tabs.private} <small>{t.privateHelp}</small></h2>
        {jobs.length > 0 && <List jobs={jobs} b={b} actions={actions} />}
        {adding
          ? <div className="card-pad"><h3 className="card-h">{t.newPrivate}</h3><LineEditor job={blank} settings={b.settings} actions={actions} onDone={() => setAdding(false)} /></div>
          : <button type="button" className="btn btn-add" onClick={() => setAdding(true)}><Icon name="plus" size={16} /> {t.newPrivate}</button>}
      </section>
    </div>
  );
}

/** Booked total for a day (vehicles + nida), for the day header. */
export function dayTotal(b: BoardState, date: string) {
  const byKey = new Map(b.jobs.map((j) => [j.key, j]));
  let total = 0, vehicles = 0;
  for (const a of b.allocations) if (a.date === date) { const v = lineView(a, byKey.get(a.job), b.settings); total += v.amount + v.nidaAmount; vehicles += a.qty; }
  return { total, vehicles, label: fmt(total) };
}
