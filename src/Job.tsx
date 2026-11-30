import { useEffect, useMemo, useRef, useState } from 'react';
import { ampm, defaultNida, lineView, parseClock } from '../shared/barnamaj.ts';
import { DRIVERS, PROGRAMS, VEHICLES, listPrice, type DriverId, type ProgramId, type VehicleId } from '../shared/catalog.ts';
import type { Allocation, Job, Settings } from '../shared/types.ts';
import { dName, dNameEn, pName, useT, vName } from './i18n.ts';
import { Icon, type IconName } from './icons.tsx';
import { clock, cx, dayMonth, fmt, googleFlightUrl, weekday } from './util.ts';

export interface Actions {
  save: (a: Partial<Allocation>) => Promise<boolean>;
  remove: (id: string) => Promise<boolean>;
  setTime: (key: string, time: string | null) => Promise<boolean>;
}

export const ICON: Record<string, IconName> = {
  arrival: 'land', departure: 'takeoff', atrafK: 'dome', atrafB: 'dome', musayyab: 'dome', kn: 'swap', nk: 'swap', private: 'car',
};
export const TONE: Record<string, string> = {
  arrival: 'arr', departure: 'dep', atrafK: 'atr', atrafB: 'atr', musayyab: 'atr', kn: 'sub', nk: 'sub', private: 'pri',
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

/* ---------------- a job row ---------------- */

export function JobRow({ job, allocs, settings, actions, showDate }: {
  job: Job; allocs: Allocation[]; settings: Settings; actions: Actions; showDate?: boolean;
}) {
  const { t, lang } = useT();
  const mine = allocs.filter((a) => a.job === job.key);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const booked = mine.length > 0;
  const wasBooked = useRef(booked);
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (booked && !wasBooked.current) { setFresh(true); const h = setTimeout(() => setFresh(false), 900); wasBooked.current = booked; return () => clearTimeout(h); }
    wasBooked.current = booked;
  }, [booked]);

  const c = clock(job.time);
  const vehicles = mine.reduce((s, a) => s + a.qty, 0);
  const amount = mine.reduce((s, a) => { const v = lineView(a, job, settings); return s + v.amount + v.nidaAmount; }, 0);
  const missing = mine.some((a) => lineView(a, job, settings).price == null);
  const tone = TONE[job.type];

  const sub = (() => {
    if (job.type === 'atrafK' || job.type === 'atrafB') return `${t.fromKrb} · ${job.tours.length} ${t.tours.toLowerCase()}`;
    if (job.type === 'musayyab') return t.typed;
    if (job.type === 'private') return [job.route, job.codes].filter(Boolean).join(' · ') || t.typed;
    return job.groups;
  })();

  return (
    <article className={cx('job', `tone-${tone}`, open && 'is-open', booked && 'is-booked', job.needsTime && 'needs-time')}>
      <button type="button" className="job-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="job-time">
          {c ? <span className="clk"><b>{c.hm}</b><small>{c.p}</small></span> : <span className="clk"><b className="dim">—:—</b></span>}
          <em>{job.type === 'arrival' ? t.lands : job.type === 'departure' ? (job.time ? t.leaves : t.flight) : showDate ? `${weekday(job.date, lang)} ${dayMonth(job.date, lang)}` : ''}</em>
        </span>
        <span className="job-mark"><Icon name={ICON[job.type]} size={20} /></span>
        <span className="job-main">
          <span className="job-title">{jobTitle(job, t)}</span>
          <span className="job-sub">{sub}</span>
          {job.codes && job.section !== 'atraf' && job.type !== 'private' && <span className="job-codes">{job.codes}</span>}
          {job.type === 'departure' && job.flightTime && (
            <span className="job-flight"><Icon name="plane" size={13} /> {t.flightAt} {ampm(job.flightTime)}{job.flightDate !== job.date ? ` · ${weekday(job.flightDate!, lang)} ${dayMonth(job.flightDate!, lang)}` : ''}</span>
          )}
          {job.needsTime && <span className="flag"><Icon name="alert" size={13} /> {t.needsTime}</span>}
        </span>
        <span className="job-pax"><b>{job.pax}</b><small>{t.pax}</small></span>
        <span className="job-state">
          {booked ? (
            <span className="booked-sum">
              <span>{mine.map((a) => `${a.qty} × ${vName(a.vehicle, lang)}`).join(', ')}</span>
              <small className={cx(missing && 'warn')}>{missing ? t.priceMissing : `${fmt(amount)} IQD`}</small>
            </span>
          ) : <span className="open-pill">{t.addVehicle}</span>}
        </span>
        <span className="job-stamp">{booked && <Stamp fresh={fresh} />}</span>
        <Icon name="down" size={18} className="chev" />
      </button>

      <div className="job-body" hidden={!open}>
        {open && (
          <div className="job-inner">
            {job.needsTime && <TimeFix job={job} actions={actions} />}
            {!job.needsTime && job.timeTyped && <TimeFix job={job} actions={actions} compact />}

            {job.tours.length > 0 && (
              <div className="tours">
                {job.tours.map((tr, i) => (
                  <span className="tour" key={tr.code + i}>
                    <b>{tr.code}</b><span>{tr.group}</span>{tr.leader && <span className="leader">{tr.leader}</span>}<i>{tr.pax}</i>
                    {job.nkerpTimes && tr.time && <span className="tt">{ampm(tr.time)}</span>}
                  </span>
                ))}
              </div>
            )}

            <div className="lines">
              {mine.map((a) => editing === a.id
                ? <LineEditor key={a.id} job={job} initial={a} settings={settings} actions={actions} onDone={() => setEditing(null)} />
                : <LineSummary key={a.id} a={a} job={job} settings={settings} onEdit={() => { setEditing(a.id); setAdding(false); }} />)}
              {adding
                ? <LineEditor job={job} settings={settings} actions={actions} onDone={() => setAdding(false)} />
                : <button type="button" className="btn btn-add" onClick={() => { setAdding(true); setEditing(null); }}>
                    <Icon name="plus" size={16} /> {booked ? t.addAnother : t.addVehicle}
                  </button>}
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

function LineSummary({ a, job, settings, onEdit }: { a: Allocation; job: Job; settings: Settings; onEdit: () => void }) {
  const { t, lang } = useT();
  const v = lineView(a, job, settings);
  return (
    <div className="line">
      <span className="line-veh"><Icon name="bus" size={16} /> <b>{a.qty} × {vName(a.vehicle, lang)}</b></span>
      <span className="line-drv">{dName(a.driver)}{lang === 'en' && <small> {dNameEn(a.driver)}</small>}</span>
      <span className="line-prog">{pName(a.program, lang)}</span>
      {a.tours?.length ? <span className="line-tours">{v.codes} · {v.pax} {t.pax}</span> : null}
      <span className="line-money">
        {v.price == null ? <em className="warn">{t.priceMissing}</em> : <>{fmt(v.amount)}</>}
        {a.nida && v.nidaAmount > 0 && <small> + {t.nida} {fmt(v.nidaAmount)}</small>}
      </span>
      {a.note && <span className="line-note">{a.note}</span>}
      <button type="button" className="btn btn-ghost btn-sm" onClick={onEdit}>{t.edit}</button>
    </div>
  );
}

/* ---------------- a booked line, edited ---------------- */

export function LineEditor({ job, initial, settings, actions, onDone, extra }: {
  job: Job; initial?: Allocation; settings: Settings; actions: Actions; onDone: () => void;
  extra?: Partial<Allocation>;
}) {
  const { t, lang } = useT();
  const [veh, setVeh] = useState<VehicleId>(initial?.vehicle ?? job.vehicle);
  const [qty, setQty] = useState(initial?.qty ?? 1);
  const [drv, setDrv] = useState<DriverId>(initial?.driver ?? 'ammar');
  const [prog, setProg] = useState<ProgramId>(initial?.program ?? job.program);
  const [price, setPrice] = useState<string>(initial?.price != null ? String(initial.price) : '');
  const [override, setOverride] = useState(initial?.price != null);
  const [nida, setNida] = useState(initial?.nida ?? defaultNida(job, initial?.vehicle ?? job.vehicle));
  const [nidaTouched, setNidaTouched] = useState(Boolean(initial));
  const [nidaRate, setNidaRate] = useState<string>(initial?.nidaRate != null ? String(initial.nidaRate) : '');
  const [tours, setTours] = useState<string[] | null>(initial?.tours?.length ? initial.tours : null);
  const [pax, setPax] = useState<string>(initial?.pax != null ? String(initial.pax) : '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [busy, setBusy] = useState(false);
  const isPrivate = job.type === 'private';
  const typedPax = job.type === 'musayyab' || isPrivate;
  const [name, setName] = useState(initial?.group ?? '');
  const [tourText, setTourText] = useState(initial?.tourText ?? '');
  const [time, setTime] = useState(initial?.time ? ampm(initial.time) : '');
  const [route, setRoute] = useState(initial?.route ?? '');
  const [timeBad, setTimeBad] = useState(false);

  const listed = listPrice(settings.prices, drv, prog, veh);
  const usesList = listed != null && !override;
  const priceNum = usesList ? listed : Number(String(price).replace(/[^\d]/g, '')) || null;
  const rateFixed = settings.nida[veh];
  const rate = rateFixed ?? (Number(nidaRate.replace(/[^\d]/g, '')) || 0);
  const codes = useMemo(() => [...new Set(job.tours.map((x) => x.code).filter(Boolean))], [job.tours]);
  const pickedPax = tours ? job.tours.filter((x) => tours.includes(x.code)).reduce((s, x) => s + x.pax, 0) : job.pax;
  const total = (priceNum ?? 0) * qty + (nida ? rate * qty : 0);

  const pickVehicle = (v: VehicleId) => {
    setVeh(v);
    if (!nidaTouched) setNida(defaultNida(job, v));
  };

  const submit = async () => {
    let clockTime: string | undefined;
    if (isPrivate && time.trim()) {
      const c = parseClock(time);
      if (!c) { setTimeBad(true); return; }
      clockTime = c;
    }
    setBusy(true);
    const ok = await actions.save({
      ...(initial ? { id: initial.id } : {}), ...extra,
      ...(isPrivate ? { group: name.trim() || undefined, tourText: tourText.trim() || undefined, time: clockTime, route: route.trim().toUpperCase() || undefined } : {}), job: initial?.job ?? job.key, date: initial?.date ?? job.date,
      vehicle: veh, qty, driver: drv, program: prog, price: usesList ? null : priceNum, nida,
      nidaRate: rateFixed != null ? null : (Number(nidaRate.replace(/[^\d]/g, '')) || null),
      tours: tours && tours.length < codes.length ? tours : undefined,
      pax: typedPax ? (Number(pax) || 0) : (initial?.pax ?? null), note: note.trim() || undefined,
    });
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
      <fieldset className="f-veh">
        <legend>{t.vehicle}</legend>
        <div className="chips" role="radiogroup">
          {VEHICLES.map((v) => (
            <label key={v.id} className={cx('chip', veh === v.id && 'on')}>
              <input type="radio" name={`veh-${job.key}-${initial?.id ?? 'new'}`} checked={veh === v.id} onChange={() => pickVehicle(v.id)} />
              <span>{lang === 'ar' ? v.ar : v.en}</span><small>{v.seats}</small>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="f-row">
        <label className="field f-qty">
          <span>{t.qty}</span>
          <span className="stepper">
            <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="−"><Icon name="minus" size={16} /></button>
            <input inputMode="numeric" value={qty} onChange={(e) => setQty(Math.max(1, Math.min(99, Number(e.target.value.replace(/\D/g, '')) || 1)))} />
            <button type="button" onClick={() => setQty((q) => Math.min(99, q + 1))} aria-label="+"><Icon name="plus" size={16} /></button>
          </span>
        </label>
        <label className="field f-drv">
          <span>{t.driver}</span>
          <select value={drv} onChange={(e) => setDrv(e.target.value as DriverId)} dir="rtl">
            {DRIVERS.map((d) => <option key={d.id} value={d.id}>{d.ar}{lang === 'en' ? ` · ${d.en}` : ''}</option>)}
          </select>
        </label>
        <label className="field f-prog">
          <span>{t.programLabel}</span>
          <select value={prog} onChange={(e) => setProg(e.target.value as ProgramId)}>
            {PROGRAMS.map((p) => <option key={p.id} value={p.id}>{lang === 'ar' ? p.ar : `${p.en} · ${p.ar}`}</option>)}
          </select>
        </label>
        {typedPax && (
          <label className="field f-pax">
            <span>{t.paxCount}</span>
            <input inputMode="numeric" value={pax} onChange={(e) => setPax(e.target.value.replace(/\D/g, ''))} required />
          </label>
        )}
      </div>

      <div className="f-row">
        <div className="field f-price">
          <span>{t.price}</span>
          {usesList ? (
            <span className="listed">
              <b>{fmt(listed!)}</b> <small>IQD · {t.listPrice}</small>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setOverride(true); setPrice(String(listed)); }}>{t.edit}</button>
            </span>
          ) : (
            <span className="price-in">
              <input inputMode="numeric" placeholder={t.typePrice} value={price ? fmt(Number(price.replace(/\D/g, '')) || 0) : ''}
                onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))} aria-label={t.price} />
              <small>IQD</small>
              {listed != null && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setOverride(false); setPrice(''); }}>{t.listPrice}</button>}
            </span>
          )}
        </div>
        <div className="field f-nida">
          <span>{t.nida}</span>
          <span className="nida">
            <label className={cx('switch', nida && 'on')}>
              <input type="checkbox" checked={nida} onChange={(e) => { setNida(e.target.checked); setNidaTouched(true); }} />
              <i aria-hidden="true" />
            </label>
            {nida && (rateFixed != null
              ? <small>{fmt(rateFixed)} × {qty}</small>
              : <input className="nida-rate" inputMode="numeric" placeholder={t.nidaPer} value={nidaRate ? fmt(Number(nidaRate) || 0) : ''}
                  onChange={(e) => setNidaRate(e.target.value.replace(/\D/g, ''))} aria-label={t.nidaPer} />)}
          </span>
        </div>
      </div>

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

      <div className="editor-foot">
        <span className="editor-total">
          {!typedPax && <small>{pickedPax} {t.pax} · </small>}
          {priceNum == null ? <em className="warn">{t.priceMissing}</em> : <><b>{fmt(total)}</b> <small>IQD</small></>}
        </span>
        <span className="editor-btns">
          {initial && (
            <button type="button" className="btn btn-danger btn-ghost" disabled={busy} onClick={async () => { setBusy(true); const ok = await actions.remove(initial.id); setBusy(false); if (ok) onDone(); }}>
              <Icon name="trash" size={16} /> {t.remove}
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={onDone} disabled={busy}>{t.cancel}</button>
          <button type="submit" className="btn btn-primary" disabled={busy || (typedPax && !Number(pax)) || (isPrivate && !name.trim()) || (tours != null && tours.length === 0)}>
            {busy ? t.saving : t.save}
          </button>
        </span>
      </div>
    </form>
  );
}

/* ---------------- a flight time that needs resolving ---------------- */

export function TimeFix({ job, actions, compact }: { job: Job; actions: Actions; compact?: boolean }) {
  const { t } = useT();
  const [val, setVal] = useState(job.timeTyped && job.flightTime ? ampm(job.flightTime) : '');
  const [bad, setBad] = useState(false);
  const [busy, setBusy] = useState(false);
  const when = job.flightDate ?? job.date;
  const set = async () => {
    const tm = parseClock(val);
    if (!tm) { setBad(true); return; }
    setBusy(true); await actions.setTime(job.key, tm); setBusy(false);
  };
  if (compact) {
    return (
      <div className="timefix compact">
        <Icon name="clock" size={15} /> {t.flightAt} {ampm(job.flightTime)} <small>({t.typedTime})</small>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => actions.setTime(job.key, null)}>{t.clearTime}</button>
      </div>
    );
  }
  return (
    <div className="timefix">
      <p>
        <Icon name="alert" size={16} /> {t.needsTimeHelp}
        {job.nkerpTimes && <> <span className="nk">{t.nkerpTimes}: {job.nkerpTimes.map(ampm).join(' · ')}</span></>}
      </p>
      <div className="timefix-act">
        <a className="btn" href={googleFlightUrl(job.flight ?? '', when)} target="_blank" rel="noreferrer">
          <Icon name="search" size={16} /> {t.searchGoogle} <span className="dim">{job.flight}</span>
        </a>
        <form onSubmit={(e) => { e.preventDefault(); void set(); }} className="timefix-in">
          <input value={val} onChange={(e) => { setVal(e.target.value); setBad(false); }} placeholder={t.timePh} aria-invalid={bad} aria-label={t.flightAt} />
          <button type="submit" className="btn btn-primary" disabled={busy || !val}>{t.setTime}</button>
        </form>
      </div>
    </div>
  );
}

