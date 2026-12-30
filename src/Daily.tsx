import { FlightAlerts } from './Job.tsx';
import { InlineField } from './InlineField.tsx';
import { returnTag } from '../shared/accounts.ts';
import { airportPlan } from '../shared/airport.ts';
import { useState } from 'react';
import { ampm } from '../shared/barnamaj.ts';
import { jobTime, remainingSeats, canJoin, movementTime, type DailyFields } from '../shared/daily.ts';
import type { BoardState, Job } from '../shared/types.ts';
import { useT, vName } from './i18n.ts';
import { Icon } from './icons.tsx';
import { cx, dayMonth, flightDay, weekday } from './util.ts';
import { Signatures } from './Signatures.tsx';
import { NEW_FLIGHT } from './Board.tsx';
import { DispatchBreakdown, DispatchTotal } from './Movement.tsx';

type Save = (key: string, fields: DailyFields) => Promise<boolean>;

export function Daily({ board, date, sel, select, save }: {
  board: BoardState; date: string; sel: string | null; select: (key: string | null) => void; save: Save;
}) {
  const { t, lang } = useT();
  const ar = lang === 'ar';
  const [keys,setKeys] = useState<string[]>([]);
  const [busy,setBusy] = useState(false);
  const plan = airportPlan(board.jobs,board.allocations);
  const jobs = board.jobs.filter(j => j.section === 'airport' && j.date === date);
  const selected = jobs.filter(j => keys.includes(j.key)).sort((a,b)=>movementTime(a)-movementTime(b));
  const first = selected[0];
  async function combine(job: Job, joined: string[]) {
    setBusy(true);
    if (await save(job.key, {joined})) { setKeys([]); select(null); }
    setBusy(false);
  }
  return <div className="daily">
    <div className="sheet-tools no-print">
      <strong>{ar ? 'البرنامج اليومي' : 'Daily Barnamaj'}</strong>
      <span>{ar ? 'تُدمج المغادرات لنفس المطار خلال ٣٠ دقيقة حسب الموعد الأبكر. لكل رحلة وصول نقل مستقل. وقت السيارة المكتوب يظهر في طلب واتساب.' :
        'Departures to the same airport within 30 min leave together at the earliest time. Each arrival travels separately. A typed pickup time goes on the WhatsApp order.'}</span>
      {keys.length > 0 && <button className="btn btn-primary" disabled={busy || !first || selected.length < 2}
        onClick={() => first && combine(first,selected.slice(1).map(j=>j.key))}>{selected.length < 2 ? (ar ? 'اختر رحلة أخرى' : 'Tick another to combine') : `${ar ? 'دمج' : 'Combine'} ${selected.length}`}</button>}
      {keys.length > 0 && <button className="btn" onClick={()=>setKeys([])}>{t.cancel}</button>}
      <button className="btn" onClick={()=>window.print()}><Icon name="print" size={16} /> {t.print}</button>
    </div>
    {(['arrival','departure'] as const).map(kind => {
      const dep = kind === 'departure';
      const rows = jobs.filter(j=>j.type === kind);
      const total = board.nkerp?.[date]?.[kind];
      const headers = ['Tour ID','GROUP','PAX','ROUTE','FLIGHT','VEHICLE','TIME','PICKUP TIME','QTY','ACCOMMODATION',dep ? 'OUT TIMING' : 'TAGS'];
      return <section key={kind} dir="ltr">
        <h2><bdi lang="ar">{dep ? 'مغادرة' : 'استلام'}</bdi> <bdi>{date.split('-').reverse().join('/')}</bdi> · <DispatchTotal total={total} jobs={rows} /></h2>
        <DispatchBreakdown total={total} />
        <div className="grid-scroll">
          <table className="daily-grid">
            <thead><tr><th className="no-print"/>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {rows.map(j=>{
                const lines = board.allocations.filter(a=>a.job === j.key);
                const suggested = plan.defaults.get(j.key) ?? [];
                // مرجع is written on the departure; an arrival names the vehicle that can collect it only until it has its own
                const returns = plan.pairs.filter(p => dep ? p.out.job.key === j.key : p.back.job.key === j.key && !p.back.booking);
                const active = keys.includes(j.key);
                const open = () => select(sel === j.key ? null : j.key);
                const cell = (field: 'accommodation'|'pickup'|'tags', label: string) =>
                  <td data-l={label} onClick={e=>e.stopPropagation()}>
                    <InlineField className="no-print" aria-label={label + ' ' + j.codes}
                      type={field === 'pickup' ? 'time' : 'text'} dir="auto" maxLength={500}
                      value={j.daily?.[field] ?? ''} save={value => save(j.key, { [field]: value })} />
                    <span className="print-only">{j.daily?.[field]}</span>
                    {dep && field === 'accommodation' && returns.map((pair,i)=>{
                      const confirmed = pair.out.booking && pair.back.booking;
                      return <div key={i} lang="ar" dir="rtl" className={confirmed ? 'return-tag' : 'return-tag no-print'}>
                        {!confirmed && <strong>مقترح · </strong>}{returnTag(pair)}
                      </div>;
                    })}
                  </td>;
                return <tr key={j.key} className={cx((sel === j.key || active) && 'chosen', j.cancelled && 'cancelled')} onClick={open}>
                  <td className="no-print" onClick={e=>e.stopPropagation()}>
                    {!dep || j.cancelled ? null : j.daily?.joined?.length ? <button className="btn btn-sm" disabled={busy || !!lines.length} onClick={()=>combine(j,[])}>{ar?'فصل':'Split'}</button> :
                    <input type="checkbox" aria-label={j.codes} disabled={busy || !!lines.length || j.needsTime || (!active && selected.some(other=>!canJoin(other,j)))}
                      checked={active} onChange={()=>setKeys(active ? keys.filter(k=>k!==j.key) : [...keys,j.key])}/>}
                  </td>
                  <td data-l="Tour ID">{j.codes}</td><td className="d-grp">{j.groups}</td><td className="d-pax"><b>{j.pax}</b></td><td data-l="Route">{j.port}</td><td className="d-fl">{j.flight}</td>
                  <td className="d-veh"><button className="vehicle-cell" onClick={e=>{e.stopPropagation();open();}}>
                    {j.cancelled ? <b className="warn">{t.cancelled}</b> : lines.length ? lines.map(a=><span className="daily-car" key={a.id}>{a.driver==='faiz'?'FZ ':''}{vName(a.vehicle,lang)}
                      {a.tours?.length ? ' · '+a.tours.join('/') : ''}{dep && lines.some(l=>l.time) ? ' · '+ampm(a.time || jobTime(j)) : ''}</span>) : <span className="no-print">{suggested.length ? <>
                      <small>{ar?'مقترح':'Suggested'} </small>{suggested.map(l=>l.qty+' × '+vName(l.vehicle,lang)).join(', ')}
                    </> : '+ '+t.vehicle}</span>}
                    {returns.map((p,i)=><small key={i} className={p.out.booking && p.back.booking ? '' : 'no-print'}>
                      <br/>{p.out.booking && p.back.booking ? '' : ar?'مقترح ':'Suggested '}مرجع · {dep ? <>{p.back.job.flight} · {weekday(p.back.job.date,lang)} {dayMonth(p.back.job.date,lang)}</> :
                        <>{vName(p.vehicle,lang)} · {ar?'تغادر كربلاء':'leaves Karbala'} {weekday(p.out.job.date,lang)} {dayMonth(p.out.job.date,lang)} {ampm(p.out.time)} · {p.out.job.flight}</>}
                    </small>)}
                    {!!lines.length && remainingSeats(j,lines)>0 && <small className="warn"> +{remainingSeats(j,lines)} {ar?'مقعد':'seats'}</small>}</button></td>
                  <td data-l="Time">{j.needsTime ? t.needsTime : (j.flightTimes ?? [j.flightTime]).map(ampm).join(' / ')}
                    {flightDay(j,lang) && <small><br/>{flightDay(j,lang)}</small>}<FlightAlerts job={j} /></td>
                  {cell('pickup','Pickup')}
                  <td data-l="Qty">{lines.map(a=>a.qty).join(', ')}</td>
                  {cell('accommodation','Accommodation')}
                  {dep ? <td data-l="Out timing">{lines.length ? [...new Set(lines.map(l=>ampm(l.time || jobTime(j))))].join(' / ') : ampm(jobTime(j))}</td> : cell('tags','Tags')}
                </tr>;
              })}
              {!rows.length && <tr><td colSpan={headers.length+1}>{total ? t.nothingDay : t.loading}</td></tr>}
            </tbody>
          </table>
        </div>
        <button type="button" className="btn btn-add no-print" onClick={() => select(NEW_FLIGHT[kind])}><Icon name="plus" size={16} /> {t.addFlight[kind]}</button>
      </section>;
    })}
    <Signatures/>
  </div>;
}
