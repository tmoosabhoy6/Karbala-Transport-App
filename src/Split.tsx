import { useState } from 'react';
import { AMIR_AR } from '../shared/accounts.ts';
import { oddTime } from '../shared/airport.ts';
import { ampm, lineView } from '../shared/barnamaj.ts';
import { reviewKey, splitTours, suggested } from '../shared/booking.ts';
import { airportVehicle, VEHICLES, type VehicleId } from '../shared/catalog.ts';
import { jobTime, seats } from '../shared/daily.ts';
import type { Allocation, Job, Settings } from '../shared/types.ts';
import type { Actions } from './Job.tsx';
import { useT } from './i18n.ts';
import { fmt } from './util.ts';

export function Split({ job, lines, settings, save, close }: {
  job: Job; lines: Allocation[]; settings: Settings; save: Actions['save']; close: () => void;
}) {
  const { t, lang } = useT(), ar = lang === 'ar';
  const [busy,setBusy] = useState(false);
  const [before] = useState(()=>reviewKey(job,lines,settings));
  const stale = before !== reviewKey(job,lines,settings);
  const old = lines.length === 2 ? lines : [undefined, lines[0]];
  const [picked,setPicked] = useState<Record<string,number>>(()=>Object.fromEntries(job.tours.map(t=>
    [t.code, old[0]?.tours?.includes(t.code) ? old[0].split?.[t.code] ?? t.pax : 0])));
  const [choices, setChoices] = useState(()=>old.map(a=>({
    vehicle: a?.vehicle, time: a?.time ?? '', amir: !!a?.amir, amirRate: a?.amirRate ?? null, note: a?.note ?? '',
  })));
  function change(i: number, patch: Partial<typeof choices[number]>) {
    setChoices(choices.map((v,k)=> k === i ? {...v,...patch} : v));
  }
  const parts = splitTours(job,picked);
  const batch = parts?.map(({tours,split,count},i) => {
    const opt = choices[i], prev = old[i];
    const vehicle = opt.vehicle ?? airportVehicle(count);
    const line = suggested(job,vehicle,Math.ceil(count/seats(job,vehicle)));
    if (prev?.vehicle === vehicle) line.nida = prev.nida;
    return { ...line, ...opt, vehicle, id: prev?.id ?? '', createdAt: prev?.createdAt ?? 0, autoLoad: false, tours, split, pax: null };
  }) ?? [];
  const views = batch.map(a=>lineView(a,job,settings));
  const total = views.reduce((n,v)=>n+v.amount+v.nidaAmount,0);
  const usd = views.reduce((n,v)=>n+v.amirAmount,0);
  async function submit() {
    if (!parts || stale || busy) return;
    setBusy(true);
    if (await save(batch,{[job.key]:before})) close();
    setBusy(false);
  }
  return <form className="editor split-form" onSubmit={e=>{e.preventDefault(); void submit();}}>
    <b>{ar?'اختر ركاب السيارة المنفصلة':'Who needs a separate vehicle?'}</b>
    <small>{ar?'اختر رقم الجولة أو جزءاً من الركاب. يبقى الآخرون معاً.':'Tick a whole tour or enter a smaller number. Everyone else stays together.'}</small>
    {job.tours.map(tr=><div className="split-tour" key={tr.code}>
      <label><input type="checkbox" checked={!!picked[tr.code]} onChange={e=>setPicked({...picked,[tr.code]:e.target.checked ? tr.pax : 0})} />
        <bdi>{tr.code} · {tr.group}</bdi></label>
      <input type="number" min={0} max={tr.pax} aria-label={t.pax+' '+tr.code} value={picked[tr.code] || ''} placeholder="0"
        onChange={e=>setPicked({...picked,[tr.code]:Number(e.target.value)})} /> / {tr.pax}
    </div>)}
    {!parts && <small>{ar?'يجب أن يكون في كل سيارة راكب واحد على الأقل.':'Leave at least one person in each vehicle.'}</small>}
    {batch.map((a,i)=>{
      const v = views[i], odd = oddTime(job,a);
      const title = i ? ar?'الباقون':'Everyone else' : ar?'سيارة منفصلة':'Separate vehicle';
      return <fieldset className="vehicle-choice" key={i}>
        <legend>{title} · {v.pax} {t.pax}</legend>
        <small>{v.groups} · {v.codes}</small>
        <div className="f-row">
          <label className="field"><span>{a.qty} × {t.vehicle}</span>
            <select value={a.vehicle} onChange={e=>change(i,{vehicle:e.target.value as VehicleId,amirRate:null})}>
              {VEHICLES.map(x=><option key={x.id} value={x.id}>{x[lang]} · {seats(job,x.id)}</option>)}
            </select>
          </label>
          {job.type === 'departure' && <label className="field"><span>{t.leaves}</span>
            <input type="time" required value={a.time || jobTime(job)} aria-label={t.leaves+' '+title} onChange={e=>change(i,{time:e.target.value})} />
          </label>}
        </div>
        <label><input type="checkbox" checked={a.amir} onChange={e=>change(i,{amir:e.target.checked})} /> {AMIR_AR}</label>
        {a.amir && settings.amir[a.vehicle] == null && <label className="field"><span>{t.amirPer}</span>
          <input type="number" min="0" required value={a.amirRate ?? ''} onChange={e=>change(i,{amirRate:e.target.value ? Number(e.target.value) : null})} /></label>}
        <small>{v.price == null ? t.priceMissing : fmt(v.amount+v.nidaAmount)+' IQD'}{a.nida && ' · '+t.nida}{v.amirAmount > 0 && ' + $'+v.amirAmount}</small>
        {odd && <small className="warn">{t.oddTime(ampm(v.time),ampm(job.flightTime),odd === 'early')} {t.oddHelp}</small>}
        {(odd || a.note) && <label className="field"><span>{t.note}</span><input maxLength={140} value={a.note} onChange={e=>change(i,{note:e.target.value})} /></label>}
      </fieldset>;
    })}
    {stale && <strong className="warn">{ar?'تغيّر الحجز. أعد فتحه.':'Booking changed. Reopen the split.'}</strong>}
    {parts && <small>{ar?'حجي عمار · ذهاب فقط':'Haji Ammar · One way'} · {views.some(v=>v.price==null) ? t.priceMissing : fmt(total)+' IQD'} {usd > 0 && '+ $'+usd}</small>}
    <div className="editor-btns">
      <button className="btn" type="button" disabled={busy} onClick={close}>{t.cancel}</button>
      <button className="btn btn-primary" disabled={busy || stale || !parts || batch.some(a=>oddTime(job,a))}>{ar?'حفظ المجموعتين':'Save both groups'}</button>
    </div>
  </form>;
}
