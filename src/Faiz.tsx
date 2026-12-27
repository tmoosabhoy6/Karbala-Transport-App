import { useEffect, useState } from 'react';
import { lineView } from '../shared/barnamaj.ts';
import { vehicle } from '../shared/catalog.ts';
import { costs, costKeys, faizCells, faizHeaders, faizTotal, type Faiz } from '../shared/faiz.ts';
import type { Allocation, BoardState } from '../shared/types.ts';
import { addDays } from '../shared/barnamaj.ts';
import { api, type RangeData } from './api.ts';
import { useT } from './i18n.ts';
import { Ticker } from './fx.tsx';
import { Icon } from './icons.tsx';
import type { Actions } from './Job.tsx';
import { Band } from './Panels.tsx';
import { Signatures } from './Signatures.tsx';
import { fmt } from './util.ts';

export function FaizLedger({board, actions}: {board: BoardState; actions: Actions}) {
  const {t,lang} = useT();
  const ar = lang === 'ar';
  const [from,setFrom] = useState(() => addDays(board.today, -6)); // the same week as Accounts
  const [to,setTo] = useState(board.today);
  const [data,setData] = useState<RangeData>();
  const [error,setError] = useState('');
  const [edit,setEdit] = useState<Partial<Allocation>>();
  useEffect(()=>{
    let current = true;
    if (from && to && from <= to) api.range(from,to).then(d=>{
      if (current) { setData(d); setError(''); }
    }).catch(e=>{ if(current) setError(e.message); });
    return ()=>{current=false;};
  },[from,to,board.allocations,board.jobs]);
  const rows = data?.from === from && data.to === to ? data.allocations.filter(a=>a.driver==='faiz').sort((a,b)=>a.date.localeCompare(b.date)) : [];
  const total = rows.reduce((sum,a)=>sum+faizTotal(a.faiz),0);
  const cells = (a:Allocation) => faizCells(a,lineView(a,data?.jobs.find(j=>j.key===a.job),board.settings),vehicle(a.vehicle).sheet);
  return <div className="faiz-page">
    <header className="hero acc-hero">
      <div className="hero-top">
        <div className="hero-date"><h1>{t.tabs.faiz}</h1></div>
        <dl className="hero-stats">
          <div><dt>{t.rows}</dt><dd><Ticker value={rows.length} /></dd></div>
          <div className="iqd"><dt>{t.grandTotal}</dt><dd><Ticker value={total} /></dd></div>
        </dl>
        <div className="acc-tools">
          <label className="field"><span>{t.from}</span><input type="date" value={from} max={to} onChange={e=>setFrom(e.target.value)} /></label>
          <label className="field"><span>{t.to}</span><input type="date" value={to} min={from} onChange={e=>setTo(e.target.value)} /></label>
          <button className="btn btn-light" onClick={()=>setEdit({date:board.today,job:'faiz|new',driver:'faiz'})}><Icon name="plus" size={17} /> {ar?'مصروف':'Add expense'}</button>
          <button className="btn btn-line" disabled={!rows.length || !!error} onClick={()=>window.print()}><Icon name="print" size={17} /> {t.print}</button>
        </div>
      </div>
      <Band dark height={18} drift className="hero-band" />
    </header>
    <div className="faiz-body">
    <h2 className="print-only">{t.tabs.faiz} · {from} — {to} · {fmt(total)} IQD</h2>
    {error && <p className="notice bad">{error}</p>}
    {edit && <ExpenseForm key={edit.id ?? 'new'} line={edit} actions={actions} close={()=>setEdit(undefined)}
      saved={date=>{if(date<from || date>to){setFrom(date);setTo(date);} setEdit(undefined);}} />}
    {!rows.length && !error ? <div className="acc-empty no-print"><div><Icon name="bus" size={64} className="empty-draw" /><h2>{data ? ar ? 'لا توجد مصاريف في هذه التواريخ.' : 'No Faiz vehicles in these dates.' : t.loading}</h2>
      <p>{ar ? 'احجز سيارة باسم «سيارات الفيض» لتظهر هنا، أو أضف مصروفاً مستقلاً.' : 'Book a vehicle with Faiz vehicles as its driver and it appears here, or add an expense on its own.'}</p></div></div> :
    <div className="grid-scroll">
      <table className="daily-grid faiz-grid" dir="ltr">
        <thead><tr><th className="no-print"/>{faizHeaders.map(h=><th key={h}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map(a=><tr key={a.id} onClick={()=>setEdit(a)}>
            <td className="no-print"><button className="btn btn-sm">{t.edit}</button></td>
            {cells(a).map((v,i)=><td key={i}>{typeof v==='number'?fmt(v):v}</td>)}
          </tr>)}
        </tbody>
        <tfoot><tr><td className="no-print"/><td colSpan={6}>{t.grandTotal}</td>
          {faizHeaders.slice(6).map((h,i)=><td key={h}>{i===13 ? fmt(total) : i<=10 || i===12 ?
            fmt(rows.reduce((sum,a)=>sum+(a.faiz?.expenses?.[costKeys[i===12?11:i]] ?? 0),0)) : ''}</td>)}
        </tr></tfoot>
      </table>
    </div>}
    <Signatures/>
    </div>
  </div>;
}

function ExpenseForm({line,actions,close,saved}: {
  line:Partial<Allocation>; actions:Actions; close:()=>void; saved:(date:string)=>void;
}) {
  const {t,lang} = useT();
  const ar = lang==='ar';
  const [busy,setBusy] = useState(false);
  const [f,set] = useState<Faiz>(line.faiz ?? {});
  const standalone = line.job!.startsWith('faiz|');
  return <form className="editor no-print" onSubmit={async e=>{
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const date = String(form.get('date') || line.date);
    setBusy(true);
    const ok = await actions.save([{id:line.id,job:line.job,date,driver:'faiz',faiz:f,
      ...(standalone ? {group:String(form.get('group')),route:String(form.get('route')),tourText:String(form.get('codes'))} : {})}]);
    setBusy(false);
    if (ok) saved(date);
  }}>
    <strong>{standalone ? t.tabs.faiz : [line.date,line.snap?.groups,line.snap?.codes,line.snap?.route,vehicle(line.vehicle!).sheet].join(' · ')}</strong>
    <div className="expense-fields">
      {standalone && <>
        <label className="field">{ar?'التاريخ':'Date'}<input name="date"  type="date" required defaultValue={line.date}/></label>
        <label className="field">{t.group}<input name="group" required defaultValue={line.group}/></label>
        <label className="field">{t.route}<input name="route" defaultValue={line.route}/></label>
        <label className="field">{t.tourIds}<input name="codes" defaultValue={line.tourText}/></label>
      </>}
      {(['department','driver','car','remarks'] as const).map((k,i)=><label className="field" key={k}>
        {(ar?['القسم','اسم السائق','رقم / اسم السيارة','ملاحظات']:['Department','Driver name','Vehicle no. / name','Remarks'])[i]}
        <input required={standalone && k==='car'} value={f[k] ?? ''} onChange={e=>set({...f,[k]:e.target.value})}/>
      </label>)}
      {costKeys.map(k=><label className="field" key={k}>{costs[k][ar?1:0]}
        <input type="number" min="0" placeholder="IQD" value={f.expenses?.[k] ?? ''}
          onChange={e=>set({...f,expenses:{...f.expenses,[k]:e.target.value ? Number(e.target.value) : undefined}})}/>
      </label>)}
      {(['credit','balance'] as const).map(k=><label className="field" key={k}>
        {ar ? (k==='credit'?'دائن':'الرصيد') : k}
        <input type="number" value={f[k] ?? ''} onChange={e=>set({...f,[k]:e.target.value ? Number(e.target.value) : undefined})}/>
      </label>)}
    </div>
    <div className="sheet-tools">
      <b>{t.grandTotal} · {fmt(faizTotal(f))} IQD</b>
      {line.id && <button type="button" className="btn btn-danger" disabled={busy} onClick={async()=>{
        if(!standalone && !confirm(ar?'هذا السطر حجز سيارة. حذفه يلغي الحجز أيضاً. هل تريد الحذف؟':'This line is a vehicle booking. Removing it also cancels the booking. Remove it?')) return;
        if(await actions.remove(line.id!)) close();
      }}>{t.remove}</button>}
      <button type="button" className="btn" onClick={close}>{t.cancel}</button>
      <button className="btn btn-primary" disabled={busy}>{t.save}</button>
    </div>
  </form>;
}
