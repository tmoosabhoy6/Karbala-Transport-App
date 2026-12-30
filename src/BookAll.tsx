import { useState } from 'react';
import { ampm } from '../shared/barnamaj.ts';
import { suggestions } from '../shared/booking.ts';
import { jobTime } from '../shared/daily.ts';
import type { BoardState, Job } from '../shared/types.ts';
import { useT, vName } from './i18n.ts';
import type { Actions } from './Job.tsx';
import { Sheet } from './Panels.tsx';
import { dayMonth, fmt } from './util.ts';

export function BookAll({ board, date, save, close, open }: {
  board: BoardState; date: string; save: Actions['save']; close: () => void; open: (j: Job) => void;
}) {
  const { t, lang } = useT(), ar = lang === 'ar';
  const rows = suggestions(board,date);
  // A sync can remove a selection, never add an unseen flight to the order.
  const [picked, setPicked] = useState(() => new Map(rows.filter(r=>!r.reason).map(r=>[r.job.key,r.review])));
  const [busy,setBusy] = useState(false);
  const selected = rows.filter(r => !r.reason && picked.get(r.job.key) === r.review);
  const lines = selected.flatMap(r=>r.lines);
  const reasons: Record<string, string> = ar ? { partial: 'حجز جزئي', check: 'تحقق من الرحلة', past: 'مرّ الموعد', return: 'راجع المرجع', price: t.priceMissing }
    : { partial: 'Partly booked', check: 'Check flight or pickup', past: 'Pickup has passed', return: 'Review possible return', price: t.priceMissing };
  async function book() {
    setBusy(true);
    if (await save(lines, Object.fromEntries(selected.map(r => [r.job.key,r.review])))) close();
    setBusy(false);
  }
  return <Sheet title={(ar ? 'حجز الكل' : 'Book all') + ' · ' + dayMonth(date,lang)} onClose={close}>
    <p className="help">{ar ? 'مركبات المطار المقترحة مع حجي عمار. ذهاب فقط، يشمل النداء عند الحاجة. لن تُرسل رسالة.' :
      'Suggested airport vehicles with Haji Ammar. One way, including applicable Nida. No message is sent.'}</p>
    {!rows.length && <p>{ar ? 'لا توجد رحلات مفتوحة.' : 'No open airport trips.'}</p>}
    {picked.size !== selected.length && <div className="notice warn" role="status">{ar ? 'تغيّر الجدول.' : 'The board changed.'}
      <button className="btn btn-sm" onClick={()=>setPicked(new Map(selected.map(r=>[r.job.key,r.review])))}>{ar?'مراجعة':'Review selection'}</button></div>}
    {rows.map(r => <div className="book-row" key={r.job.key}>
      <label><input type="checkbox" disabled={busy || !!r.reason} checked={selected.includes(r)} onChange={e=>{
        const next = new Map(picked);
        if (e.target.checked) next.set(r.job.key,r.review); else next.delete(r.job.key);
        setPicked(next);
      }} />
        <span><strong><bdi>{r.job.flight}</bdi> · {ampm(jobTime(r.job))} · {r.job.pax} {t.pax}</strong>
          <small>{r.job.type === 'departure' ? t.departure : t.arrival} · {r.job.route} · {r.job.groups}</small>
          {r.reason ? <small className="warn">{reasons[r.reason]}</small> :
            <b>{r.lines.map(l=>l.qty+' × '+vName(l.vehicle,lang)).join(' + ')} · {fmt(r.amount)} IQD</b>}</span></label>
      <button className="btn btn-sm" disabled={busy} onClick={()=>open(r.job)}>{ar?'عرض':'Open'}</button>
    </div>)}
    <div className="sheet-foot">
      <strong>{lines.reduce((n,l)=>n+l.qty,0)} {ar?'مركبة':'vehicles'} · {fmt(selected.reduce((n,r)=>n+r.amount,0))} IQD</strong>
      <button className="btn btn-primary" disabled={busy || !lines.length || selected.length !== picked.size} onClick={book}>
        {ar?'تأكيد حجز':'Confirm booking'} · {selected.length}</button>
    </div>
  </Sheet>;
}
