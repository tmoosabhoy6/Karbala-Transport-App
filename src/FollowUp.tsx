import { useState } from 'react';
import { followUp } from '../shared/followup.ts';
import type { BoardState } from '../shared/types.ts';
import { ICON, jobTitle, TONE } from './Job.tsx';
import { dName, dNameEn, useT, vName } from './i18n.ts';
import { Icon } from './icons.tsx';
import { clock, cx } from './util.ts';

type Row = ReturnType<typeof followUp>['rows'][number];
type Complete = (key: string, done: boolean) => Promise<boolean>;

export function FollowUp({ board, date, complete }: { board: BoardState; date: string; complete: Complete }) {
  const { t, lang } = useT();
  const ar = lang === 'ar';
  const { rows, next } = followUp(board, date);
  const done = rows.filter(r => r.done).length;
  return <main className="follow-up">
    <div className="follow-list">
      <header>
        <h2>{ar ? t.tabs.airport : 'Arrivals & departures'}</h2>
        {!!rows.length && <strong role="status" className={done === rows.length ? 'ok' : ''}>
          {done === rows.length && <Icon name="check" />}
          <bdi>{done} / {rows.length}</bdi> {ar ? 'مكتمل' : 'done'}
        </strong>}
      </header>
      {!rows.length && <p className="lane-empty">{t.nothingSection}</p>}
      {rows.map(row => <Movement key={row.job.key} row={row} next={row === next} complete={complete} />)}
    </div>
  </main>;
}

function Movement({ row, next, complete }: { row: Row; next: boolean; complete: Complete }) {
  const { job, lines, done, time, past, overnight } = row;
  const { t, lang } = useT();
  const ar = lang === 'ar';
  const [busy, setBusy] = useState(false);
  const c = clock(time);
  const kind = job.type === 'arrival' ? t.arrival : t.departure;
  const action = done ? (ar ? 'تراجع' : 'Undo') : (ar ? 'تأكيد الإنجاز' : 'Mark done');
  return <article className={cx('follow-row', next && 'next', done && 'done', 'tone-' + TONE[job.type])}>
    <div className="follow-time">
      {next && <small>{ar ? 'التالي' : 'Next up'}</small>}
      {!done && past && <small className="earlier">{ar ? 'سابق' : 'Earlier'}</small>}
      {c ? <bdi dir="ltr">{c.hm} <small>{c.p}</small></bdi> : <small>{ar ? 'الوقت غير محدد' : 'Time TBD'}</small>}
      {overnight && <small>{ar ? 'بعد منتصف الليل' : 'After midnight'}</small>}
    </div>
    <div className="follow-flight">
      <b><Icon name={ICON[job.type]} size={17} /> {kind}</b>
      <span>{jobTitle(job, t)}</span>
      <small>{job.groups} · {job.pax} {t.pax}</small>
    </div>
    <div className="follow-cars">
      {!lines.length && <span>{t.open}</span>}
      {lines.map(a => <div key={a.id}>
        <b>{a.qty > 1 && a.qty + ' × '}{vName(a.vehicle, lang)}</b>
        <span>{dName(a.driver)}{!ar && <> · {dNameEn(a.driver)}</>}</span>
      </div>)}
    </div>
    <button type="button" aria-pressed={done} disabled={busy} title={action}
      aria-label={action + ' · ' + kind + ' · ' + jobTitle(job, t) + ' · ' + (time || job.groups)}
      onClick={async () => {
        setBusy(true);
        await complete(job.key, !done);
        setBusy(false);
      }}>
      <Icon name="check" size={24} />
    </button>
  </article>;
}
