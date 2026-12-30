import { motion } from 'motion/react';
import { useState } from 'react';
import { followUp } from '../shared/followup.ts';
import type { BoardState } from '../shared/types.ts';
import { Tick } from './fx.tsx';
import { ICON, jobTitle, TONE } from './Job.tsx';
import { dName, dNameEn, useT, vName } from './i18n.ts';
import { Icon } from './icons.tsx';
import { clock, cx, span } from './util.ts';

type Row = ReturnType<typeof followUp>['rows'][number];
type Complete = (key: string, done: boolean, at: string) => Promise<boolean>;

export function FollowUp({ board, date, sel, select, complete }: { board: BoardState; date: string; sel: string | null; select: (key: string | null) => void; complete: Complete }) {
  const { t, lang } = useT();
  const ar = lang === 'ar';
  const { rows, next } = followUp(board, date);
  const done = rows.filter(r => r.done).length;
  return <motion.div className="follow-up">
    <div className="follow-list">
      <header>
        <h2>{ar ? t.tabs.airport : 'Arrivals & departures'}</h2>
        {!!rows.length && <strong role="status" className={done === rows.length ? 'ok' : ''}>
          {done === rows.length && <Icon name="check" />}
          <bdi>{done} / {rows.length}</bdi> {ar ? 'مكتمل' : 'done'}
        </strong>}
      </header>
      {!rows.length && <p className="lane-empty">{t.nothingSection}</p>}
      {!!rows.length && <i className="follow-bar" aria-hidden="true"><i style={{ transform: `scaleX(${done / rows.length})` }} /></i>}
      {rows.map(row => <Movement key={row.job.key + row.at} row={row} next={row === next} on={sel === row.job.key} now={board.now} select={select} complete={complete} />)}
    </div>
  </motion.div>;
}

function Movement({ row, next, on, now, select, complete }: { row: Row; next: boolean; on: boolean; now: number; select: (key: string | null) => void; complete: Complete }) {
  const { job, lines, done, time, past, overnight, at } = row;
  const { t, lang } = useT();
  const ar = lang === 'ar';
  const [busy, setBusy] = useState(false);
  const c = clock(time);
  const named = lines.length && lines.every(a=>a.tours?.length);
  const groups = named ? [...new Set(lines.map(a=>a.snap?.groups || a.tours!.join('/')))].join('/') : job.groups;
  const pax = named ? lines.reduce((n,a)=>n + (a.snap?.pax ?? a.pax ?? 0),0) : job.pax;
  const kind = job.type === 'arrival' ? t.arrival : t.departure;
  const action = done ? (ar ? 'تراجع' : 'Undo') : (ar ? 'تأكيد الإنجاز' : 'Mark done');
  const wait = at ? Math.round((Date.parse(at + ':00Z') - now) / 60000) - 180 : 0; // minutes, on Iraq's clock
  const open = () => select(on ? null : job.key);
  return <motion.article layout transition={{ type: 'spring', stiffness: 380, damping: 36 }} onClick={open}
    className={cx('follow-row', next && 'next', done && 'done', on && 'on', 'tone-' + TONE[job.type])}>
    <div className="follow-time">
      {next && <small>{ar ? 'التالي' : 'Next up'}{wait < 24 * 60 && <> · {ar ? 'بعد' : 'in'} {span(wait, t)}</>}</small>}
      {!done && past && <small className="earlier">{ar ? 'سابق' : 'Earlier'}</small>}
      {c ? <bdi dir="ltr">{c.hm} <small>{c.p}</small></bdi> : <small>{ar ? 'الوقت غير محدد' : 'Time TBD'}</small>}
      {overnight && <small>{ar ? 'بعد منتصف الليل' : 'After midnight'}</small>}
    </div>
    <div className="follow-flight">
      <b><Icon name={ICON[job.type]} size={17} /> {kind}</b>
      <button type="button" className="follow-open" onClick={e => { e.stopPropagation(); open(); }}>{jobTitle(job, t)}</button>
      <small>{groups} · {pax} {t.pax}</small>
    </div>
    <div className="follow-cars">
      {!lines.length && <span>{t.open}</span>}
      {lines.map(a => <div key={a.id}>
        <b>{a.qty > 1 && a.qty + ' × '}{vName(a.vehicle, lang)}</b>
        <span>{dName(a.driver)}{!ar && <> · {dNameEn(a.driver)}</>}</span>
      </div>)}
    </div>
    <button type="button" className="follow-done" aria-pressed={done} disabled={busy} title={action}
      aria-label={action + ' · ' + kind + ' · ' + jobTitle(job, t) + ' · ' + (time || job.groups)}
      onClick={async e => {
        e.stopPropagation();
        setBusy(true);
        await complete(job.key, !done, at);
        setBusy(false);
      }}>
      {done ? <Tick /> : <Icon name="check" size={24} />}
    </button>
  </motion.article>;
}
