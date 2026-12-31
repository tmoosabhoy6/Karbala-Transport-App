import { canSplit, reviewKey } from '../shared/booking.ts';
import { Split } from './Split.tsx';
import { flightLegs, staleCheck } from '../shared/flights.ts';
import { InlineField } from './InlineField.tsx';
import { Muraja } from './Subvenue.tsx';
import { canMuraja } from '../shared/subvenue.ts';
import { airportPlan, airportRun, fleet, oddTime, returnProgram, returnQuantities, type Pair } from '../shared/airport.ts';
import { firstPickup, jobTime, openTours, remainingSeats, seats } from '../shared/daily.ts';
import { useEffect, useRef, useState } from 'react';
import { AMIR_AR } from '../shared/accounts.ts';
import { ampm, carried, defaultNida, lineView, parseClock } from '../shared/barnamaj.ts';
import { DRIVERS, PROGRAMS, VEHICLES, listPrice, type DriverId, type ProgramId, type VehicleId } from '../shared/catalog.ts';
import type { Allocation, DeskFlight, Job, Settings, TourSplit } from '../shared/types.ts';
import { dName, dNameEn, pName, useT, vName } from './i18n.ts';
import { Icon, type IconName } from './icons.tsx';
import { clock, cx, dayMonth, flightDay, fmt, googleFlightUrl, span, weekday } from './util.ts';

export interface Actions {
  save: (a: Partial<Allocation>[], review?: Record<string,string>) => Promise<boolean>;
  remove: (id: string) => Promise<boolean>;
  setTime: (key: string, time: string | null) => Promise<boolean>;
  cancelFlight: (key: string, cancelled: boolean) => Promise<boolean>;
  setPickup: (key: string, time: string) => Promise<boolean>;
  addFlight: (f: DeskFlight) => Promise<boolean>;
  undoFlight: (move: Pick<TourSplit, 'code' | 'type' | 'was'>) => Promise<boolean>;
  /** Remember the order as it was copied or opened in WhatsApp. */
  sent: (o: { date: string; lang: string; only?: string; text: string }) => void;
}

export const ICON: Record<string, IconName> = {
  arrival: 'land', departure: 'takeoff', atrafK: 'dome', atrafB: 'dome', musayyab: 'dome', kn: 'swap', private: 'car', nk: 'swap', pehli: 'dome', wada: 'dome',
};
export const TONE: Record<string, string> = {
  arrival: 'arr', departure: 'dep', atrafK: 'atr', atrafB: 'atr', musayyab: 'atr', kn: 'sub', private: 'pri', nk: 'sub', pehli: 'atr', wada: 'atr',
};

export function jobTitle(job: Job, t: ReturnType<typeof useT>['t']) {
  if (job.type === 'arrival' || job.type === 'departure') {
    const fl = job.flight && !/^NA\b/.test(job.flight) ? job.flight : t.noFlight;
    return `${fl} · ${t.ports[job.port ?? 'OT']}`;
  }
  if (job.type === 'private') return job.groups || t.privateBooking;
  return t[job.type as 'atrafK'];
}

/* ---------------- the ink stamp ---------------- */

export function Stamp({ fresh }: { fresh: boolean }) {
  const { t } = useT();
  return (
    <span className={cx('stamp', fresh && 'stamp-in')} aria-label={t.booked}>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="29" fill="none" stroke="currentColor" strokeWidth="2.2" />
        <circle cx="32" cy="32" r="24.5" fill="none" stroke="currentColor" strokeWidth="1" />
        <path d="m22 33 7 7 13-15" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="stamp-word">{t.stampBooked}</span>
    </span>
  );
}

/* ---------------- a job on the board ---------------- */

export function jobSub(job: Job, t: ReturnType<typeof useT>['t']) {
  if (job.type === 'atrafK' || job.type === 'atrafB') return `${t.fromKrb} · ${job.tours.length} ${t.tours.toLowerCase()}`;
  if (job.type === 'musayyab') return t.typed;
  if (job.type === 'private') return [job.route, job.codes].filter(Boolean).join(' · ') || t.typed;
  return job.groups;
}

/** Every flight time on a departure, empty while the real one is still to be found. */
export const flightTimes = (job: Job) => (job.flightTimes ?? [job.flightTime]).map(ampm).join(' / ');

/** Booked lines of a job, worked out. */
export function jobMoney(job: Job, allocs: Allocation[], settings: Settings) {
  const mine = allocs.filter((a) => a.job === job.key);
  let amount = 0, missing = false;
  for (const a of mine) { const v = lineView(a, job, settings); amount += v.amount + v.nidaAmount; if (v.price == null) missing = true; }
  return { mine, amount, missing, vehicles: mine.reduce((s, a) => s + a.qty, 0) };
}

export function JobCard({ job, allocs, settings, selected, onSelect, index = 0, wide, dated }: {
  job: Job; allocs: Allocation[]; settings: Settings; selected: boolean; onSelect: () => void; index?: number; wide?: boolean; dated?: boolean;
}) {
  const { t, lang } = useT();
  const { mine, amount, missing } = jobMoney(job, allocs, settings);
  const short = remainingSeats(job,mine);
  const booked = mine.length > 0 && !short;
  const wasBooked = useRef(booked);
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (booked && !wasBooked.current) { setFresh(true); const h = setTimeout(() => setFresh(false), 900); wasBooked.current = booked; return () => clearTimeout(h); }
    wasBooked.current = booked;
  }, [booked]);
  const c = clock(firstPickup(job,mine));
  return (
    <button type="button" onClick={onSelect} aria-pressed={selected}
      className={cx('card', `tone-${TONE[job.type]}`, selected && 'is-sel', job.cancelled && 'is-cancelled', booked && 'is-booked', job.needsTime && 'needs-time', wide && 'wide')}
      style={{ ['--i' as string]: Math.min(index, 10) }}>
      <span className="card-face">
        <span className="card-top">
          <span className="card-time">
            {c ? <><b>{c.hm}</b><small>{c.p}</small></> : <b className="dim">—:—</b>}
          </span>
          <span className="card-kind"><Icon name={ICON[job.type]} size={15} /><span>{dated ? `${weekday(job.date, lang)} ${dayMonth(job.date, lang)}` : job.type === 'arrival' ? t.lands : job.type === 'departure' ? (job.time ? t.leaves : t.flight) : t.section[job.section]}</span></span>
          <span className="card-pax"><b key={job.pax}>{job.pax}</b> {t.pax}</span>
        </span>
        <span className="card-title">{jobTitle(job, t)}</span>
        <span className="card-sub">{jobSub(job, t)}</span>
        {wide && job.codes && job.section !== 'atraf' && job.type !== 'private' && <span className="card-codes">{job.codes}</span>}
        {job.type === 'departure' && (job.flightTime || flightDay(job, lang)) && (
          <span className="card-flight"><Icon name="plane" size={12} /> {t.flightAt} {[flightTimes(job), flightDay(job, lang)].filter(Boolean).join(' · ')}</span>
        )}
        <FlightAlerts job={job} />
        <span className="card-foot">
          {job.needsTime && <span className="flag"><Icon name="alert" size={12} /> {t.needsTime}</span>}
          {job.cancelled ? <span className="flag cancelled"><Icon name="x" size={12} /> {t.cancelled}</span> : mine.length ? (
            <span className="booked-sum">
              <span className="booked-cars">{mine.map((a) => `${a.qty} × ${vName(a.vehicle, lang)}${job.type === 'departure' && mine.some(l => l.time) ? ' · ' + ampm(a.time || jobTime(job)) : ''}`).join(', ')}</span>
              <small className={cx((short > 0 || missing) && 'warn')}>{short ? '+' + short + ' ' + t.pax : missing ? t.priceMissing : `${fmt(amount)} IQD`}</small>
            </span>
          ) : !job.needsTime && <span className="open-pill"><Icon name="plus" size={13} /> {t.addVehicle}</span>}
        </span>
        {booked && <span className="card-stamp"><Stamp fresh={fresh} /></span>}
      </span>
    </button>
  );
}

/** Everything about one job, in the inspector: time fix, tours, booked lines, the editor. */
export function JobDetail({ jobs, job, allocs, settings, actions, onClose }: { jobs: Job[]; job: Job; allocs: Allocation[]; settings: Settings; actions: Actions; onClose: () => void }) {
  const { t, lang } = useT();
  const { mine, amount, missing, vehicles } = jobMoney(job, allocs, settings);
  const plan = job.section === 'airport' ? airportPlan(jobs,allocs) : undefined;
  const [adding, setAdding] = useState(mine.length === 0 && job.type !== 'kn'); // Najaf runs are planned on the Sub-venue tab
  const [splitting, setSplitting] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  useEffect(() => { setAdding(job.type !== 'kn' && !allocs.some((a) => a.job === job.key)); setEditing(null); setSplitting(false); }, [job.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const c = clock(firstPickup(job,mine));
  // Both sides in one save: a vehicle booked on the arrival alone would be a second hire.
  const collect = async ({ out: { booking, job: out }, back, vehicle, qty }: Pair) => {
    const { key, date, program } = back.job;
    if (await actions.save([{ id: booking!.id, job: booking!.job, date: booking!.date, noReturn: false },
      { job: key, date, program, vehicle, qty, driver: booking!.driver, nida: booking!.driver !== 'faiz' && defaultNida(back.job, vehicle), returnFare: true, autoLoad: true, tours: [] }],
      { [out.key]: reviewKey(out, allocs, settings), [key]: reviewKey(back.job, allocs, settings) })) setAdding(false);
  };
  return (
    <div className={cx('detail', `tone-${TONE[job.type]}`)}>
      <div className="detail-head">
        <span className="detail-mark"><Icon name={ICON[job.type]} size={22} /></span>
        <div className="detail-title">
          <h2>{jobTitle(job, t)}</h2>
          <small>{job.type === 'arrival' ? t.arrival : job.type === 'departure' ? t.departure : t.section[job.section]} · {weekday(job.date, lang)} {dayMonth(job.date, lang)}</small>
        </div>
        <button type="button" className="btn btn-ghost icon-btn" onClick={onClose} aria-label={t.close}><Icon name="x" /></button>
      </div>
      <div className="detail-facts">
        <span><small>{job.type === 'arrival' ? t.lands : job.type === 'departure' ? t.leaves : t.time}</small><b>{c ? `${c.hm} ${c.p}` : '—'}</b></span>
        <span><small>{t.pax}</small><b>{job.pax}</b></span>
        <span><small>{t.route}</small><b dir="ltr">{job.route || '—'}</b></span>
        <span><small>{t.amount}</small><b className={cx('money-b', missing && 'warn')}>{vehicles ? (missing ? t.priceMissing : fmt(amount)) : '—'}</b></span>
      </div>
      {job.cancelled && <CancelFlight job={job} booked={mine.length > 0} actions={actions} />}
      {job.type === 'departure' && mine.some(l=>l.time) ? mine.map(a=>
        <RunLine key={a.id} job={job} line={a} />) : <RunLine job={job} />}
      {job.type !== 'private' && !job.cancelled && <Pickup job={job} actions={actions} />}
      {job.type === 'departure' && job.flightDate && (
        <p className="detail-note"><Icon name="plane" size={14} /> {job.flight} · {t.flightAt} {[flightTimes(job), `${weekday(job.flightDate, lang)} ${dayMonth(job.flightDate, lang)}`].filter(Boolean).join(' · ')}</p>
      )}
      {job.groups && job.section !== 'atraf' && job.type !== 'private' && <p className="detail-groups">{job.groups}</p>}

      {mine.length > 0 && remainingSeats(job,mine)>0 && <p className="detail-note warn">{remainingSeats(job,mine)} {lang==='ar'?'مقعد مطلوب':'more seats needed'}</p>}
      {flightLegs(job).map(l => <FlightTime key={l.key} job={job} leg={l} actions={actions} />)}

      {job.type === 'kn' && remainingSeats(job, mine) > 0 && <p className="detail-note"><Icon name="swap" size={14} /> {t.planHint}</p>}
      {!job.cancelled && <div className="detail-sec">
        <h3>{t.vehiclesTitle} {vehicles > 0 && <small>{vehicles}</small>}</h3>
        {plan?.pairs.filter(p => p.out.job.key === job.key || p.back.job.key === job.key).map((p,i) => {
          const dep = p.out.job.key === job.key, other = dep ? p.back.job : p.out.job;
          const confirmed = p.out.booking && p.back.booking;
          const fare = listPrice(settings.prices,p.out.booking?.driver ?? p.back.booking?.driver ?? 'ammar',returnProgram(job),p.vehicle,job.date);
          return <p key={i} className="detail-note">
            <span><bdi>{confirmed ? 'مرجع' : lang === 'ar' ? 'مرجع مقترح' : 'Suggested مرجع'}</bdi> · {p.qty} × {vName(p.vehicle,lang)}
              {' · '}{dep ? (lang === 'ar' ? 'تستلم' : 'collects') : lang === 'ar' ? 'تغادر كربلاء مع' : 'leaves Karbala with'} {other.flight} · {weekday(other.date,lang)} {dayMonth(other.date,lang)} {ampm(dep ? p.back.time : p.out.time)}
              {' · '}{lang === 'ar' ? 'انتظار تقديري' : 'Est. wait'} {p.wait} {lang === 'ar' ? 'د' : 'min'}
              {fare != null && <> · {lang === 'ar' ? 'سعر المرجع للمركبة' : 'Return list price per vehicle'} {fmt(fare)} IQD</>}</span>
            {p.out.booking && !p.back.booking && <button type="button" className="btn btn-sm" onClick={() => collect(p)}>{lang === 'ar' ? 'احجزها مرجع' : 'Book as مرجع'}</button>}
          </p>;
        })}
        {splitting ? <Split job={job} lines={mine} settings={settings} save={actions.save} close={() => setSplitting(false)} /> : <div className="lines">
          {canSplit(job,mine) && !editing && <button type="button" className="btn" onClick={() => { setSplitting(true); setAdding(false); }}>
            <Icon name="swap" size={16} /> {lang==='ar' ? 'فصل الركاب وأوقات السيارات' : 'Separate vehicles & times'}
          </button>}
          {mine.map((a) => editing === a.id
            ? <LineEditor jobs={jobs} allocs={allocs} key={a.id} job={job} initial={a} settings={settings} actions={actions} onDone={() => setEditing(null)} />
            : <LineSummary key={a.id} a={a} job={job} settings={settings} onEdit={() => { setEditing(a.id); setAdding(false); }} />)}
          {adding
            ? <LineEditor jobs={jobs} allocs={allocs} remaining={remainingSeats(job,mine)} job={job} settings={settings} actions={actions} onDone={() => setAdding(false)} />
            : <button type="button" className="btn btn-add" onClick={() => { setAdding(true); setEditing(null); }}>
                <Icon name="plus" size={16} /> {mine.length ? t.addAnother : t.addVehicle}
              </button>}
        </div>}
      </div>}
      {job.tours.length > 0 && (
        <div className="detail-sec">
          <h3>{t.tours} <small>{job.tours.length}</small></h3>
          <div className="tours">
            {job.tours.map((tr, i) => (
              <span className="tour" key={tr.code + i} style={{ ['--i' as string]: Math.min(i, 14) }}>
                <b>{tr.code}</b><span>{tr.group}</span>{tr.leader && <span className="leader">{tr.leader}</span>}<i>{tr.pax}</i>
                {job.nkerpTimes && tr.time && <span className="tt">{ampm(tr.time)}</span>}
              </span>
            ))}
          </div>
          {job.tours.filter((tr) => tr.moved !== undefined && !(tr.moved?.date === tr.date && tr.moved.flight === tr.flight)).map((tr, i) => (
            <p className="detail-note" key={i}>
              <span><b>{tr.code}</b> · {tr.moved ? t.movedFrom(job.type === 'kn' ? t.section.subvenue : tr.moved.flight, dayMonth(tr.moved.date, lang)) : t.notInNkerp}</span>
              <button type="button" className="btn btn-sm" onClick={() => actions.undoFlight({ code: tr.code, type: job.type === 'kn' ? 'transfer' : job.type as 'arrival', was: tr.moved! })}>{t.undo}</button>
            </p>
          ))}
        </div>
      )}
      {job.section === 'airport' && !job.cancelled && <CancelFlight job={job} booked={mine.length > 0} actions={actions} />}
    </div>
  );
}

/** The run between Karbala and the airport on the desk's drive estimates, with the vehicles where they should be by now. */
function RunLine({ job, line }: { job: Job; line?: Allocation }) {
  const { t, lang } = useT();
  const run = airportRun(job,line);
  if (!run) return null;
  const now = Date.now() / 60000 + 180; // Iraq time
  const gone = Math.max(0, Math.min(1, (now - run.from) / run.drive));
  const at = (m: number) => ampm(new Date(m * 60000).toISOString().slice(11, 16));
  const airport = t.ports[job.port!], dep = job.type === 'departure';
  const late = run.spare != null && run.spare < 120;
  return <div className={cx('run', late && 'late')} style={{ ['--gone' as string]: gone }}>
    {line && <b>{vName(line.vehicle,lang)} · {line.snap?.groups || job.groups}</b>}
    <div className="run-ends"><span><b>{dep ? t.karbala : airport}</b><small>{at(run.from)}</small></span><span><b>{dep ? airport : t.karbala}</b><small>{t.about} {at(run.to)}</small></span></div>
    <div className="run-road" aria-hidden="true"><i /><span><Icon name="bus" size={16} /></span></div>
    <p>{span(run.drive, t)}{run.spare != null && <> · {run.spare >= 0 ? <b>{t.beforeFlight(span(run.spare, t))}</b> : null}</>}{late && <em className="warn"><Icon name="alert" size={14} /> {t.tooLate}</em>}</p>
  </div>;
}

/** Cancels a flight, or one flight of a set that leaves together. Its vehicles are cancelled first, so no charge is dropped unseen. */
function CancelFlight({ job, booked, actions }: { job: Job; booked: boolean; actions: Actions }) {
  const { t, lang } = useT();
  const [busy, setBusy] = useState(false);
  const act = async (key: string, on: boolean) => { setBusy(true); await actions.cancelFlight(key, on); setBusy(false); };
  if (job.cancelled) return <div className="cancel-row off" role="status">
    <Icon name="x" size={16} /><b>{t.flightCancelled}</b>
    <button type="button" className="btn btn-sm" disabled={busy} onClick={() => act(job.key, false)}>{t.uncancel}</button>
  </div>;
  const keys = [job.key, ...job.daily?.joined ?? []];
  return <div className="cancel-row">
    {keys.map((key) => <button type="button" key={key} className="btn btn-sm btn-danger" disabled={busy || (booked && key === job.key)} onClick={() => act(key, true)}>
      <Icon name="x" size={14} /> {t.cancelFlight}{keys.length > 1 && <bdi>{key.split('|')[3]}</bdi>}</button>)}
    {booked && <small>{lang === 'ar' ? 'ألغِ سيارات الرحلة أولاً.' : `Cancel its vehicles first${keys.length > 1 ? ` to cancel ${job.key.split('|')[3]}` : ''}.`}</small>}
  </div>;
}

function LineSummary({ a, job, settings, onEdit }: { a: Allocation; job: Job; settings: Settings; onEdit: () => void }) {
  const { t, lang } = useT();
  const v = lineView(a, job, settings), odd = oddTime(job, a);
  return (
    <div className="line">
      <span className="line-veh"><Icon name="bus" size={16} /> <b>{a.qty} × {vName(a.vehicle, lang)}</b></span>
      <span className="line-drv">{dName(a.driver)}{lang === 'en' && <small> {dNameEn(a.driver)}</small>}</span>
      <span className="line-prog">{pName(a.program, lang)}{!!a.returnQty && (job.type==='departure' ? <> · مرجع {a.returnQty}/{a.qty} · {pName(returnProgram(job),lang)}</> : <> · {lang==='ar'?'مشمول بالمغادرة':'Included in departure'} {a.returnQty}/{a.qty}</>)}</span>
      {a.tours?.length ? <span className="line-tours">{v.groups} · {v.codes} · {v.pax} {t.pax}</span> : null}
      <span className="line-money">
        {v.price == null ? <em className="warn">{t.priceMissing}</em> : <>{fmt(v.amount)}</>}
        {a.nida && v.nidaAmount > 0 && <small> + {t.nida} {fmt(v.nidaAmount)}</small>}
        {v.amirAmount > 0 && <small> + <span lang="ar">{AMIR_AR}</span> ${fmt(v.amirAmount)}</small>}
      </span>
      {job.type === 'departure' && v.time && <span className="line-note">{t.leaves} <bdi>{ampm(v.time)}</bdi></span>}
      {odd && <span className="line-note"><em className="warn"><Icon name="alert" size={14} /> {t.oddTime(ampm(v.time), flightTimes(job), odd === 'early')} {t.oddHelp}</em></span>}
      {a.note && <span className="line-note">{a.note}</span>}
      {a.accountExclusion && <span className="line-note">{lang === 'ar' ? 'خارج الحسابات' : 'Excluded from Accounts'} · {a.accountExclusion}</span>}
      <button type="button" className="btn btn-ghost btn-sm" onClick={onEdit}>{t.edit}</button>
    </div>
  );
}

/* ---------------- a booked line, edited ---------------- */

interface Choice {
  noReturn?: boolean;
  vehicle: VehicleId;
  qty: number;
  driver: DriverId;
  price: number | null;
  nida: boolean;
  nidaRate: number | null;
  amir: boolean;
  amirRate: number | null;
}

export function LineEditor({ job, initial, settings, actions, onDone, extra, remaining, jobs, allocs }: {
  jobs?: Job[]; allocs?: Allocation[];
  job: Job; initial?: Allocation; settings: Settings; actions: Actions; onDone: () => void;
  extra?: Partial<Allocation>; remaining?: number;
}) {
  const { t, lang } = useT();
  const ar = lang === 'ar';
  const choice = (vehicle: VehicleId, driver: DriverId = 'ammar'): Choice => ({
    noReturn: job.type === 'departure',
    vehicle, driver, qty: job.type === 'kn' && vehicle === 'coaster' ? Math.max(1,Math.ceil((remaining ?? job.pax) / seats(job,vehicle))) : 1,
    price: null, nida: driver !== 'faiz' && defaultNida(job, vehicle), nidaRate: null, amir: false, amirRate: null,
  });
  const airport = job.type === 'arrival' || job.type === 'departure';
  const [returnFare,setReturnFare] = useState(initial ? !!initial.returnFare : true);
  const [editedLines, setLines] = useState<Choice[] | null>(() => initial ? [{
    noReturn: initial.noReturn, vehicle: initial.vehicle, qty: initial.qty, driver: initial.driver, price: initial.price,
    nida: initial.nida, nidaRate: initial.nidaRate ?? null, amir: !!initial.amir, amirRate: initial.amirRate ?? null,
  }] : null);
  const [prog, setProg] = useState<ProgramId>(initial?.program ?? job.program);
  const left = !initial && (airport || job.type === 'kn') && allocs?.some(a=>a.job === job.key) ? openTours(job,allocs) : undefined;
  const [tours, setTours] = useState<string[] | null>(() => {
    if (initial) return initial.tours?.length ? initial.tours : null;
    return left?.length ? left.map(x => x.code) : null;
  });
  const [pax, setPax] = useState(initial?.autoLoad ? '' : initial?.pax?.toString() ?? '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [busy, setBusy] = useState(false);
  const isPrivate = job.type === 'private';
  const typedPax = job.type === 'musayyab' || isPrivate;
  // another vehicle on a private booking is for the same people, time and route
  const [name, setName] = useState(initial?.group ?? job.groups);
  const [tourText, setTourText] = useState(initial?.tourText ?? (isPrivate ? job.codes : ''));
  const [time, setTime] = useState(ampm(initial ? initial.time : isPrivate ? job.time : ''));
  const [route, setRoute] = useState(initial?.route ?? (isPrivate ? job.route : ''));
  const [timeBad, setTimeBad] = useState(false);
  const codes = [...new Set(job.tours.map(x => x.code).filter(Boolean))];
  const split = initial?.split ?? (left && Object.fromEntries(left.filter(t=>tours?.includes(t.code) && t.pax !== job.tours.find(x=>x.code===t.code)?.pax).map(t=>[t.code,t.pax])));
  const pickedPax = tours ? carried({split}, job.tours.filter(x => tours.includes(x.code))) : (initial?.autoLoad ? initial.pax : remaining) ?? job.pax;
  const count = typedPax || pax !== '' ? Number(pax) : pickedPax;
  const lines = editedLines ?? (airport && count > 0
    ? fleet(count).map(({vehicle,qty}) => ({...choice(vehicle),qty}))
    : [choice(job.vehicle)]);
  const hiredCoaster = job.type === 'kn' && lines.length === 1 && canMuraja(lines[0].driver, lines[0].vehicle);
  const lighter = count === 6 ? 'staria' : count >= 10 && count <= 13 ? 'coaster' : null;
  const capacity = lines.reduce((sum,l) => sum + seats(job,l.vehicle) * l.qty, 0);
  const update = (i: number, patch: Partial<Choice>) => setLines(lines.map((l,n) => n === i ? {...l,...patch} : l));
  const toggle = (v: VehicleId) => {
    if (hiredCoaster && prog === 'najafCityReturn' && (!initial || !canMuraja(lines[0].driver, v))) setProg(job.program);
    const next = choice(v, lines[0]?.driver);
    if (initial) setLines([{...next, noReturn:lines[0].noReturn, qty: lines[0].qty, amir: lines[0].amir}]);
    else if (lines.some(l => l.vehicle === v)) setLines(lines.filter(l => l.vehicle !== v));
    else setLines([...lines, next]);
  };
  const preview = lines.map((line,i): Allocation => ({
    ...line, id: initial?.id ?? 'draft-'+i, job: job.key, date: job.date, program: prog,
    time: parseClock(time) ?? undefined, returnFare, createdAt: 0, updatedAt: 0,
  }));
  if (airport && returnFare && jobs && allocs) {
    const pending = initial ? allocs.map(a=>a.id===initial.id ? preview[0] : a) : [...allocs,...preview];
    const counts = returnQuantities(jobs,pending,settings);
    for (const line of preview) line.returnQty = counts.get(line.id);
  }
  const views = preview.map(a=>lineView(a,job,settings));
  const total = views.reduce((sum,v)=>sum+v.amount+v.nidaAmount,0);
  const usd = views.reduce((sum,v)=>sum+v.amirAmount,0);

  const submit = async () => {
    const clockTime = time.trim() ? parseClock(time) : '';
    if (clockTime == null) { setTimeBad(true); return; }
    let remaining = count;
    const batch = lines.map((line,i) => {
      const load = i === lines.length - 1 ? remaining : Math.min(remaining, seats(job,line.vehicle) * line.qty);
      remaining -= load;
      return {
        ...(initial ? { id: initial.id } : {}), ...extra,
        ...(job.type === 'departure' ? { time: clockTime } : {}),
        ...(isPrivate ? { group: name.trim(), tourText: tourText.trim(), time: clockTime, route: route.trim().toUpperCase() } : {}),
        job: initial?.job ?? job.key, date: initial?.date ?? job.date, ...line, program: prog, ...(airport ? {returnFare} : {}),
        tours: tours ?? [], ...(split ? { split } : {}),
        ...(job.type === 'kn' && initial?.route === 'K-N-K' && prog === 'najafCity' ? { route: job.route } : {}),
        autoLoad: !typedPax && !tours && pax === '',
        pax: typedPax || lines.length > 1 || pax !== '' ? load : null, note: note.trim(),
      };
    });
    setBusy(true);
    const ok = await actions.save(batch, airport && allocs ? { [job.key]: reviewKey(job, allocs, settings) } : undefined);
    setBusy(false);
    if (ok) onDone();
  };

  return (
    <form className="editor" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      {isPrivate && (
        <div className="f-row f-private">
          <label className="field f-name"><span>{t.group}</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder={t.namePh} required /></label>
          <label className="field"><span>{t.tourIds}</span><input value={tourText} onChange={(e) => setTourText(e.target.value)} placeholder={t.tourIdPh} /></label>
          <label className="field f-time"><span>{t.time}</span><input value={time} onChange={(e) => { setTime(e.target.value); setTimeBad(false); }} placeholder={t.timePh} aria-invalid={timeBad} /></label>
          <label className="field f-route"><span>{t.route}</span><input value={route} onChange={(e) => setRoute(e.target.value)} placeholder={t.routePh} /></label>
        </div>
      )}
      {airport && <strong>{ar ? 'عدد الركاب مع السامان' : 'Passenger limits with full luggage'}</strong>}
      {job.type === 'departure' && <label className="field"><span>{t.ownTime}</span>
        <input value={time} onChange={e => { setTime(e.target.value); setTimeBad(false); }} placeholder={t.ownTimePh(ampm(jobTime(job)))} aria-invalid={timeBad} />
      </label>}
      <fieldset className="f-veh">
        <legend>{initial ? (ar ? 'استبدال السيارة' : 'Replace vehicle') : (ar ? 'اختر سيارة أو أكثر' : 'Select one or more vehicles')}</legend>
        <div className="chips">
          {VEHICLES.map(v => {
            const checked = lines.some(l => l.vehicle === v.id);
            return <label key={v.id} className={cx('chip', checked && 'on')}>
              <input type={initial ? 'radio' : 'checkbox'} name="vehicle" checked={checked} onChange={() => toggle(v.id)} />
              <span>{v[lang]}</span><small>{seats(job,v.id)}</small>
            </label>;
          })}
        </div>
      </fieldset>
      <div className="f-row">
        <label className="field f-pax"><span>{t.paxCount}</span>
          <input type="number" min={typedPax ? 1 : 0} required={typedPax} value={pax} placeholder={String(pickedPax)} onChange={e=>setPax(e.target.value)} />
        </label>
      </div>
      <div className={cx('meter', capacity < count && 'short')} role="status">
        <span><b>{count}</b> {t.pax} · <b>{capacity}</b> {ar ? 'مقعد' : 'seats'}</span><em>{count > 0 && (capacity < count ? t.seatsShort(count - capacity) : t.seatsOk)}</em>
        <i aria-hidden="true"><i style={{ transform: `scaleX(${count ? Math.min(1, capacity / count) : 0})` }} /></i>
      </div>
      {airport && !editedLines && lighter && <small>{ar
        ? `استُخدم ${vName(lighter,lang)} سابقاً لهذا العدد. الحد مع السامان ${seats(job,lighter)} ركاب.`
        : `Past orders also used a ${vName(lighter,lang)} for this group size. Its full-luggage limit is ${seats(job,lighter)}.`}</small>}
      {hiredCoaster && ['najafCity','najafCityReturn'].includes(prog) && <Muraja on={prog === 'najafCityReturn'} change={on => {
        setProg(on ? 'najafCityReturn' : 'najafCity');
        update(0, { price: null });
      }} />}
      {lines.map((l,i) => {
        const listed = listPrice(settings.prices,l.driver,prog,l.vehicle,job.date);
        return <fieldset className="vehicle-choice" key={l.vehicle}>
          <legend>{vName(l.vehicle,lang)}</legend>
          <div className="f-row">
            <label className="field f-qty"><span>{t.qty}</span>
              <input type="number" min="1" required value={l.qty || ''} onChange={e=>update(i,{qty:Number(e.target.value)})} />
            </label>
            <label className="field f-drv"><span>{t.driver}</span>
              <select value={l.driver} onChange={e=>{
                if (hiredCoaster && prog === 'najafCityReturn') setProg(job.program);
                update(i,{...choice(l.vehicle,e.target.value as DriverId),noReturn:l.noReturn,qty:l.qty,amir:l.amir,amirRate:l.amirRate});
              }}>
                {DRIVERS.map(d => <option key={d.id} value={d.id}>{d[lang]}</option>)}
              </select>
            </label>
          </div>
          {job.type === 'departure' && <label>
            <input type="checkbox" checked={!l.noReturn} onChange={e=>update(i,{noReturn:!e.target.checked})} />
            {ar ? ' السماح بالمرجع · انتظار حتى ٥ ساعات' : ' Allow مرجع · up to 5 hours at the airport'}
          </label>}
          {l.driver === 'faiz' ? <small>{ar ? 'السعر صفر · سجّل المصاريف في سيارات الفيض' : '0 IQD hire · Record expenses under Faiz vehicles'}</small> :
          <div className="f-row">
            <label className="field f-price"><span>{t.price} · IQD</span>
              <input type="number" min="0" placeholder={listed == null ? t.typePrice : fmt(listed)} value={l.price ?? ''}
                onChange={e=>update(i,{price:e.target.value === '' ? null : Number(e.target.value)})} />
              {preview[i].returnQty ? <small>{job.type === 'departure' ? 'مرجع' : ar ? 'مشمول بالمغادرة' : 'Included in departure'} {preview[i].returnQty}/{l.qty} · {fmt(views[i].amount)} IQD</small> :
                listed != null && l.price == null && <small>{t.listPrice} · {fmt(listed)}</small>}
            </label>
            <div className="field f-nida">
              <span>{t.nida}</span>
              <span className="nida">
                <label className={cx('switch',l.nida && 'on')}>
                  <input type="checkbox" aria-label={t.nida} checked={l.nida} onChange={e=>update(i,{nida:e.target.checked})}/><i />
                </label>
                {l.nida && (settings.nida[l.vehicle] != null ? <small>{fmt(settings.nida[l.vehicle]!)} × {l.qty}</small> :
                  <input type="number" min="0" className="nida-rate" aria-label={t.nidaPer} placeholder={t.nidaPer} value={l.nidaRate ?? ''}
                    onChange={e=>update(i,{nidaRate:Number(e.target.value)})} />)}
              </span>
            </div>
            {airport && <div className="field f-nida">
              <span lang="ar">{AMIR_AR}</span>
              <span className="nida">
                <label className={cx('switch',l.amir && 'on')}>
                  <input type="checkbox" aria-label={AMIR_AR} checked={l.amir} onChange={e=>update(i,{amir:e.target.checked})}/><i />
                </label>
                {l.amir && (settings.amir[l.vehicle] != null ? <small dir="ltr">${fmt(settings.amir[l.vehicle]!)} × {l.qty}</small> :
                  <input type="number" min="0" required className="nida-rate" aria-label={t.amirPer} placeholder={t.amirPer} value={l.amirRate ?? ''}
                    onChange={e=>update(i,{amirRate:e.target.value === '' ? null : Number(e.target.value)})} />)}
              </span>
            </div>}
          </div>}
        </fieldset>;
      })}
      {job.type === 'departure' && prog === job.program && lines.some(l=>!l.noReturn && l.driver === 'ammar' && l.price == null) &&
        <label><input type="checkbox" checked={returnFare} onChange={e=>setReturnFare(e.target.checked)} /> {ar ?
          'سعر مرجع واحد عندما ترجع نفس السيارة باستلام بسعر القائمة. يُحسب النداء بشكل منفصل.' :
          'One return fare when the same vehicle brings an arrival back at list prices. Nida stays separate.'}</label>}
      <details className="more" open={!!initial && (prog !== job.program || !!tours || !!note || !!initial.time)}>
      <summary>{t.more}<Icon name="down" size={16} /></summary>
      <label className="field f-prog"><span>{t.programLabel}</span>
        <select value={prog} onChange={e => setProg(e.target.value as ProgramId)}>
          {PROGRAMS.filter(p=>p.id!=='safwan').map(p => <option key={p.id} value={p.id}>{p[lang]}</option>)}
        </select>
      </label>
      {codes.length > 1 && (
        <fieldset className="f-tours">
          <legend>{t.carries} <small>{t.splitHelp}</small></legend>
          <div className="chips">
            {codes.map((code) => {
              const on = !tours || tours.includes(code);
              const tr = job.tours.find((x) => x.code === code)!;
              return (
                <label key={code} className={cx('chip', 'chip-tour', on && 'on')}>
                  <input type="checkbox" checked={on} onChange={() => {
                    const cur = tours ?? codes;
                    const next = on ? cur.filter((c) => c !== code) : [...cur, code];
                    setTours(next.length === codes.length ? null : next);
                  }} />
                  <span>{code}</span><small>{tr.group} · {job.tours.filter((x) => x.code === code).reduce((s, x) => s + x.pax, 0)}</small>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}

      <label className="field f-note">
        <span>{t.note}</span>
        <input value={note} placeholder={t.notePh} onChange={(e) => setNote(e.target.value)} maxLength={140} />
      </label>
      </details>

      <div className="editor-foot">
        <span className="editor-total">
          {!typedPax && <small>{pickedPax} {t.pax} · </small>}
          {views.some(v=>v.price==null) ? <em className="warn">{t.priceMissing}</em> : <><b>{fmt(total)}</b> <small>IQD</small></>}
          {usd > 0 && <small dir="ltr"> + ${fmt(usd)}</small>}
        </span>
        <span className="editor-btns">
          {initial && (
            <button type="button" className="btn btn-danger btn-ghost" disabled={busy} onClick={async () => { setBusy(true); const ok = await actions.remove(initial.id); setBusy(false); if (ok) onDone(); }}>
              <Icon name="trash" size={16} /> {ar ? 'إلغاء السيارة' : 'Cancel vehicle'}
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={onDone} disabled={busy}>{t.cancel}</button>
          <button type="submit" className="btn btn-primary" disabled={!lines.length || busy || (typedPax && !Number(pax)) || (isPrivate && !name.trim()) || (tours != null && tours.length === 0)}>
            {busy && <i className="spinner" />}{busy ? t.saving : t.save}
          </button>
        </span>
      </div>
    </form>
  );
}

/* ---------------- the time the vehicles are ordered for ---------------- */

/** A typed pickup replaces the worked-out time on the board, the Daily sheet and the WhatsApp order, for every vehicle on the job. */
function Pickup({ job, actions }: { job: Job; actions: Actions }) {
  const { t } = useT();
  const typed = job.daily?.pickup ?? '';
  return (
    <div className="timefix compact pickup">
      <Icon name="clock" size={15} />
      <label className="timefix-in">{t.pickupTime}
        <InlineField type="time" value={typed} aria-label={t.pickupTime} save={time => actions.setPickup(job.key, time)} />
      </label>
      {typed
        ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => actions.setPickup(job.key, '')}>{job.time ? `${t.pickupClear} · ${ampm(job.time)}` : t.pickupClear}</button>
        : <small>{job.time ? t.pickupAuto(ampm(job.time)) : t.pickupNone}</small>}
    </div>
  );
}

type Leg = ReturnType<typeof flightLegs>[number];

export function statusLabel(l: Leg, ar: boolean) {
  const c = l.check;
  const state = c?.status && (ar ? { cancelled: 'ملغاة', delayed: 'تأخير', diverted: 'تغيير المسار' }[c.status] : c.status);
  const label = c?.actual ? (ar ? 'الفعلي' : 'Actual') : c?.estimate ? (ar ? 'المتوقع' : 'Estimated') : (ar ? 'المجدول' : 'Scheduled');
  const latest = c && [state, label, ampm(l.latest), c.day && c.day !== l.date && dayMonth(c.day, ar ? 'ar' : 'en')].filter(Boolean).join(' ');
  if (!l.booked || !l.changed) return latest || '';
  const schedule = c && c.scheduled !== l.latest && c.scheduled !== l.booked.time && (ar ? 'المجدول ' : 'Scheduled ') + ampm(c.scheduled);
  const desk = l.deskChanged && l.desk !== l.latest && l.desk !== c?.scheduled && 'NKERP ' + ampm(l.desk);
  return [(ar ? 'الرحلة عند الحجز ' : 'Flight at booking ') + ampm(l.booked.time), schedule, latest, desk,
    ar ? 'لا يتغير موعد السيارة تلقائياً' : 'Pickup stays fixed'].filter(Boolean).join(' · ');
}

export function FlightAlerts({ job }: { job: Job }) {
  const { lang } = useT();
  return <>{flightLegs(job).filter(l => l.changed).map(l =>
    <span className="flight-alert" key={l.key}><Icon name="alert" size={13} /> <bdi>{l.flight} · {statusLabel(l, lang === 'ar')}</bdi></span>)}</>;
}

function FlightTime({ job, leg: l, actions }: { job: Job; leg: Leg; actions: Actions }) {
  const { t, lang } = useT(), ar = lang === 'ar';
  const [value, setValue] = useState<string>();
  const [busy, setBusy] = useState(false);
  const check = l.check, typed = job.typedLegs?.includes(l.key);
  const stale = check && staleCheck(check);
  const automatic = check && !typed && !l.booked && l.time === check.scheduled && check.status !== 'cancelled' && check.status !== 'diverted';
  async function save(time: string | null) {
    setBusy(true);
    if (await actions.setTime(l.key, time)) setValue(undefined);
    setBusy(false);
  }
  const lookup = googleFlightUrl(l.flight, l.date);
  return <div className={cx('timefix flight-check', !l.changed && !job.needsTime && 'compact')}>
    <strong><bdi>{l.flight}</bdi> · {dayMonth(l.day,lang)} · {t.flightAt} {ampm(l.time) || '—'} {typed && '('+t.typedTime+')'} {automatic && (ar ? '· تلقائي' : '· Auto')}{l.booked && (ar ? ' · موعد السيارة ثابت' : ' · Pickup locked')}</strong>
    {job.needsTime && <span>{t.needsTimeHelp} {job.nkerpTimes?.map(ampm).join(' / ')}</span>}
    {l.deskChanged && !check && <b className="warn">{statusLabel(l,ar)}</b>}
    {check ? <>
      <b>{statusLabel(l,ar)}{!l.booked && (check.actual || check.estimate) && check.scheduled !== l.latest && ' · ' + (ar ? 'المجدول ' : 'Scheduled ') + ampm(check.scheduled)}</b>
      {l.changed && !l.booked && l.desk && <span>{ar?'وقت المكتب':'Desk time'} · {ampm(l.desk)}</span>}
      {l.review && <b className="warn">{ar?'تحقق من شركة الطيران قبل إرسال السيارة':'Confirm with the airline before dispatch'}</b>}
      <small><a href={check.source} target="_blank" rel="noreferrer">{check.source.includes('planemapper') ? 'PlaneMapper' : 'Flight-Status'}</a>
        {' · '}{stale ? ar ? 'آخر نتيجة قديمة' : 'Stale result' : ar ? 'آخر فحص' : 'Checked'} {new Date(check.checked + 10800000).toISOString().slice(5,16).replace('T',' ')} {ar ? 'بغداد' : 'Iraq'}</small>
    </> : <small>{ar ? 'لم يتم التحقق من الموعد بعد' : 'No verified update yet'} · <a href={lookup} target="_blank" rel="noreferrer">{t.searchGoogle}</a></small>}
    <details open={!!job.needsTime}>
      <summary>{ar ? 'تعديل وقت الرحلة' : 'Edit flight time'}</summary>
      <form className="timefix-act" onSubmit={e => { e.preventDefault(); if (value) void save(value); }}>
        <label className="timefix-in"><input type="time" required value={value ?? l.time ?? ''} aria-label={t.flightAt + ' ' + l.flight} onChange={e => setValue(e.target.value)} /></label>
        <button className="btn btn-sm btn-primary" disabled={busy || !value || value === l.time}>{check ? ar?'تثبيت يدوي':'Use fixed time' : t.setTime}</button>
        {typed && <button type="button" className="btn btn-sm" disabled={busy} onClick={() => save(null)}>{l.booked ? ar?'استعادة وقت الحجز':'Restore booked time' : check ? ar?'العودة للتلقائي':'Resume auto' : t.clearTime}</button>}
      </form>
      <small>{l.booked ? ar ? 'تعديل وقت الرحلة يدوياً قد يغيّر موعد السيارة المحجوزة.' : 'Manually editing the flight can move the booked pickup.' :
        check ? ar ? 'التثبيت اليدوي يوقف التحديث التلقائي لهذه الرحلة فقط.' : 'A fixed time pauses automatic updates for this flight only.' :
        ar ? 'يُستخدم الوقت المكتوب حتى يصل موعد مؤكد.' : 'This time applies until a matching flight report arrives.'}</small>
    </details>
  </div>;
}
