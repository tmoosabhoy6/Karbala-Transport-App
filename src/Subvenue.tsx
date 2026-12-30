import { reviewKey } from '../shared/booking.ts';
import { useState } from 'react';
import { listPrice, type DriverId, DRIVERS } from '../shared/catalog.ts';
import { carried } from '../shared/barnamaj.ts';
import { openTours, seats } from '../shared/daily.ts';
import { canMuraja, COASTERS, groupKey, mixedStops, refreshDraft, suggest, sum, type Load, type Part, type Ride } from '../shared/subvenue.ts';
import type { Allocation, BoardState, Job } from '../shared/types.ts';
import { useT, vName } from './i18n.ts';
import { Icon } from './icons.tsx';
import type { Actions } from './Job.tsx';
import { cx, fmt, store } from './util.ts';

function savedPlan(key: string): Ride[] | undefined {
  try {
    const rides: Ride[] = JSON.parse(store.get(key) ?? 'null');
    if (Array.isArray(rides) && rides.every(r => (r.vehicle === 'bus' || r.vehicle === 'coaster')
      && typeof r.faiz === 'boolean' && r.faiz === (r.driver === 'faiz') && (!r.faiz || r.vehicle === 'coaster')
      && (r.muraja == null || typeof r.muraja === 'boolean') && DRIVERS.some(d => d.id === r.driver) && Array.isArray(r.tours)
      && r.tours.every(p => typeof p.code === 'string' && Number.isSafeInteger(p.pax) && p.pax > 0))) return rides;
  } catch { /* Ignore damaged local drafts. */ }
}

/** Karbala → Najaf: every tour in a vehicle, the four Faiz coasters first, ready to change and book in one go. */
export function SubvenuePlan({ job, b, actions, onEdit }: { job: Job; b: BoardState; actions: Actions; onEdit: () => void }) {
  const { lang } = useT();
  const mine = b.allocations.filter(a => a.job === job.key);
  const open = openTours(job, mine);
  if (!open) return <p className="lane-help">{lang === 'ar'
    ? 'بعض السيارات محجوزة بدون أرقام رحلات. ألغِها لتوزيع المجموعات على السيارات هنا.'
    : 'Some vehicles here are booked without tour IDs. Cancel them to plan which tour rides in which vehicle.'}</p>;
  const faiz = mine.filter(a => a.driver === 'faiz' && a.vehicle === 'coaster').reduce((n, a) => n + a.qty, 0);
  const coasters = Math.max(0, COASTERS - faiz);
  const tours = open.map(({ code, group, pax }) => ({ code, group, pax }));
  const booked = new Map<string, Load['vehicle']>();
  for (const a of mine) {
    if (!['bus55', 'bus', 'coaster', 'coaster28'].includes(a.vehicle)) continue;
    for (const x of job.tours) if (a.tours?.includes(x.code)) booked.set(groupKey(x.group), a.vehicle.startsWith('bus') ? 'bus' : 'coaster');
  }
  tours.sort((a, b) => a.code.localeCompare(b.code));
  return <>
    {mine.length > 0 && <Booked job={job} mine={mine} onEdit={onEdit} />}
    {open.length > 0 && <Planner key={job.key} tours={tours} booked={booked} job={job} b={b} actions={actions} coasters={coasters} partly={mine.length > 0} />}
  </>;
}

export function Muraja({ on, change }: { on: boolean; change: (on: boolean) => void }) {
  const ar = useT().lang === 'ar';
  return <label className="muraja"><input type="checkbox" role="switch" checked={on} onChange={e => change(e.target.checked)} />
    {ar ? 'مرجع' : 'Muraja · مرجع'} · {ar ? on ? 'نعم' : 'لا' : on ? 'Yes' : 'No'}</label>;
}

function Booked({ job, mine, onEdit }: { job: Job; mine: Allocation[]; onEdit: () => void }) {
  const { t, lang } = useT();
  return <section className="plan">
    <header><div><h3>{t.booked}</h3></div><button type="button" className="btn btn-sm" onClick={onEdit}>{t.edit}</button></header>
    <div className="plan-grid">{mine.map(a => {
      const tours = job.tours.filter(x => a.tours!.includes(x.code)), load = carried(a, tours), room = seats(job, a.vehicle) * a.qty;
      return <article key={a.id} className={cx('ride', a.driver === 'faiz' && 'faiz', load > room && 'over')}>
        <div className="ride-head"><Icon name="check" size={16} /><b>{a.qty > 1 && `${a.qty} × `}{vName(a.vehicle, lang)}</b><span className={cx(load > room && 'warn')}><strong>{load}</strong> / {room}</span></div>
        <small className="dim">{DRIVERS.find(d => d.id === a.driver)?.[lang]}{a.program === 'najafCityReturn' && ' · مرجع'}</small>
        <ul>{tours.map(x => <li key={x.code}><span>{x.group}</span><small dir="ltr">{x.code}</small><b>{carried(a, [x])}{a.split?.[x.code] != null && <small> / {x.pax}</small>}</b></li>)}</ul>
      </article>;
    })}</div>
  </section>;
}

function Planner({ tours, booked, job, b, actions, coasters, partly }: {
  tours: Part[]; booked: Map<string, Load['vehicle']>; job: Job; b: BoardState; actions: Actions; coasters: number; partly: boolean;
}) {
  const { t, lang } = useT();
  const say = (en: string, ar: string) => lang === 'ar' ? ar : en;
  const draftKey = 'split:' + job.key;
  const [edited, setDraft] = useState(() => savedPlan(draftKey));
  const [picked, setPicked] = useState<{ from: number; codes: string[] }>();
  const [busy, setBusy] = useState(false);
  const plan = edited ? refreshDraft(edited, tours, coasters, booked) : suggest(tours, coasters, booked);
  const mixed = mixedStops(plan, booked);
  const setEdited = (next?: Ride[]) => {
    setDraft(next);
    store.set(draftKey, JSON.stringify(next ?? null));
  };
  const used = plan.filter(v => v.tours.length);
  const people = sum(tours);
  const over = used.some(v => sum(v.tours) > seats(job, v.vehicle));
  const unavailable = used.filter(v => v.faiz).length > coasters;
  const nFaiz = plan.filter(v => v.faiz).length;

  const change = (next: Ride[]) => { setEdited(next); setPicked(undefined); };
  const add = (vehicle: Load['vehicle']) => {
    const faiz = vehicle === 'coaster' && nFaiz < coasters;
    const next: Ride = { vehicle, faiz, driver: faiz ? 'faiz' : 'ammar', tours: [] };
    // keep what is picked: a new vehicle is usually added to move it there
    setEdited(faiz ? [...plan.slice(0, nFaiz), next, ...plan.slice(nFaiz)] : [...plan, next]);
    if (faiz && picked && picked.from >= nFaiz) setPicked({ ...picked, from: picked.from + 1 });
  };
  const pick = (from: number, code: string) => {
    const codes = picked?.from === from ? picked.codes : [];
    const next = codes.includes(code) ? codes.filter(c => c !== code) : [...codes, code];
    if (!edited && next.length) setEdited(plan);
    setPicked(next.length ? { from, codes: next } : undefined);
  };
  const moving = picked ? plan[picked.from].tours.filter(x => picked.codes.includes(x.code)) : [];
  const moveTo = (to: number) => change(plan.map((v, i) => {
    if (i === picked!.from) return { ...v, tours: v.tours.filter(x => !moving.includes(x)) };
    if (i !== to) return v;
    // the two parts of a divided tour become one again
    const joined = v.tours.map(x => ({ ...x, pax: x.pax + sum(moving.filter(m => m.code === x.code)) }));
    return { ...v, tours: [...joined, ...moving.filter(m => !v.tours.some(x => x.code === m.code))] };
  }));
  const book = async () => {
    const lines = used.map((v): Partial<Allocation> => {
      const split = Object.fromEntries(v.tours.filter(x => x.pax !== job.tours.filter(y => y.code === x.code).reduce((n, y) => n + y.pax, 0)).map(x => [x.code, x.pax]));
      return { job: job.key, date: job.date, vehicle: v.vehicle, qty: 1, driver: v.driver, program: v.muraja && canMuraja(v.driver,v.vehicle) ? 'najafCityReturn' : job.program, price: null, nida: false,
        tours: v.tours.map(x => x.code), ...Object.keys(split).length ? { split } : {}, pax: null, autoLoad: false };
    });
    setBusy(true);
    if (await actions.save(lines, { [job.key]: reviewKey(job,b.allocations,b.settings) })) setEdited();
    setBusy(false);
  };

  let faizNo = COASTERS - coasters;
  const count = { bus: 0, coaster: 0 };
  return <section className="plan" aria-label={say('Vehicle plan', 'توزيع السيارات')}>
    <header>
      <div>
        <h3>{say('Who rides where', 'توزيع المجموعات على السيارات')}</h3>
        <p>{picked
          ? say('Now choose the vehicle to move them to.', 'اختر الآن السيارة لنقلهم إليها.')
          : say(`${partly ? 'Tours without a vehicle. ' : ''}Tap a tour to move it to another vehicle.`, `${partly ? 'المجموعات التي بلا سيارة. ' : ''}اضغط على مجموعة لنقلها إلى سيارة أخرى.`)}</p>
      </div>
      {picked && <button type="button" className="btn btn-sm" onClick={() => setPicked(undefined)}>{t.cancel}</button>}
      {edited && !picked && <button type="button" className="btn btn-sm" onClick={() => setEdited()}><Icon name="sync" size={14} /> {say('Suggest again', 'إعادة الاقتراح')}</button>}
    </header>
    <div className="plan-grid">
      {plan.map((v, i) => {
        const load = sum(v.tours), room = seats(job, v.vehicle), full = load > room;
        const name = v.faiz ? `${say('Faiz coaster', 'كوستر الفيض')} ${++faizNo}` : `${vName(v.vehicle, lang)} ${++count[v.vehicle]}`;
        const fare = v.faiz ? null : listPrice(b.settings.prices, v.driver, v.muraja ? 'najafCityReturn' : job.program, v.vehicle, job.date);
        const target = picked && picked.from !== i;
        return <article key={i} className={cx('ride', v.faiz && 'faiz', full && 'over', target && 'target')}>
          <div className="ride-head">
            <Icon name="bus" size={17} /><b>{name}</b>
            <span className={cx(full && 'warn')}><strong>{load}</strong> / {room}</span>
            {!load && !picked && <button type="button" className="btn btn-sm btn-ghost icon-btn" aria-label={`${t.remove} ${name}`} onClick={() => change(plan.filter((_, k) => k !== i))}><Icon name="x" size={15} /></button>}
          </div>
          <span className="ride-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, load / room * 100)}%` }} /></span>
          <div className="ride-tours">
            {v.tours.map(x => {
              const whole = tours.find(y => y.code === x.code)!.pax, on = picked?.from === i && picked.codes.includes(x.code);
              return <button type="button" key={x.code} aria-pressed={on} className={cx(on && 'on')} disabled={busy} onClick={() => target ? moveTo(i) : pick(i, x.code)}>
                <span>{x.group}</span><small dir="ltr">{x.code}</small><b>{x.pax}{x.pax !== whole && <small> / {whole}</small>}</b>
              </button>;
            })}
            {!load && <small className="dim">{say('Empty', 'فارغة')}</small>}
          </div>
          {target && <button type="button" className="btn btn-primary btn-sm" onClick={() => moveTo(i)}>{say('Move here', 'انقل إلى هنا')} · {load + sum(moving)} / {room}</button>}
          {!v.faiz && !target && <label className="ride-driver">
            <select aria-label={`${t.driver} ${name}`} value={v.driver} onChange={e => setEdited(plan.map((x, k) => k === i ? { ...x, driver: e.target.value as DriverId, muraja: false } : x))}>
              {DRIVERS.filter(d => d.id !== 'faiz').map(d => <option key={d.id} value={d.id}>{d[lang]}</option>)}
            </select>
            <small className={cx(fare == null && 'warn')}>{fare == null ? t.priceMissing : `${fmt(fare)} IQD`}</small>
          </label>}
          {!target && canMuraja(v.driver, v.vehicle) && <Muraja on={!!v.muraja} change={muraja => setEdited(plan.map((x, k) => k === i ? { ...x, muraja } : x))} />}
        </article>;
      })}
    </div>
    <div className="plan-add">
      <button type="button" className="btn btn-sm" onClick={() => add('coaster')}><Icon name="plus" size={14} /> {nFaiz < coasters ? say('Faiz coaster', 'كوستر الفيض') : say('Hired coaster', 'كوستر مستأجر')}</button>
      <button type="button" className="btn btn-sm" onClick={() => add('bus')}><Icon name="plus" size={14} /> {say('Bus', 'باص')}</button>
    </div>
    {unavailable && <p className="notice warn" role="alert">{say(`Only ${coasters} Faiz coasters remain. Move the extra tours or suggest again.`, `بقي ${coasters} من كوسترات الفيض. انقل المجموعات الزائدة أو أعد الاقتراح.`)}</p>}
    {!!mixed.length && <p className="notice warn" role="alert">{say('Groups at both stops', 'مجموعات في الموقفين')} · {mixed.join(', ')}</p>}
    <footer>
      <span className={cx(over && 'warn')}>{over
        ? say('A vehicle has more people than seats.', 'سيارة فيها ركاب أكثر من المقاعد.')
        : <><b>{people}</b> {t.pax} · {used.filter(v => v.faiz).length} {say('Faiz coasters', 'كوستر الفيض')} · {used.filter(v => !v.faiz).length} {say('hired', 'مستأجرة')}</>}</span>
      <button type="button" className="btn btn-primary" disabled={busy || !!picked} onClick={book}>
        <Icon name="check" size={16} /> {busy ? t.saving : say(`Book ${used.length} vehicle${used.length === 1 ? '' : 's'}`, `حجز ${used.length} سيارات`)}</button>
    </footer>
  </section>;
}
