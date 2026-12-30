import { jobTime } from '../shared/daily.ts';
import { useEffect, useState } from 'react';
import { ampm, isNoFlight, tourCode } from '../shared/barnamaj.ts';
import { tourProgram, type FoundTour, type Step, type ZiyaratRow } from '../shared/program.ts';
import type { BoardState, Job } from '../shared/types.ts';
import { api } from './api.ts';
import { dName, dNameEn, useT, vName } from './i18n.ts';
import { Icon } from './icons.tsx';
import { ICON, TONE } from './Job.tsx';
import { Band } from './Panels.tsx';
import { cx, dayMonth, relDay, weekday } from './util.ts';

/** One tour's whole stay in Karbala, by its tour ID. */
export function Program({ board, code, show, open }: { board: BoardState; code: string; show: (code: string | null) => void; open: (j: Job) => void }) {
  const { t, lang } = useT();
  const [found, setFound] = useState<{ rows: FoundTour[]; ziyarat?: ZiyaratRow[] }>();
  const [error, setError] = useState('');
  useEffect(() => { // again after every sync, so an open program stays right
    if (!code) return;
    let live = true;
    api.tours([code]).then(r => { if (live) { setFound(r); setError(''); } }, (e: Error) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [code, board.sync.nkerpOk]);
  const steps = found && tourProgram(code, found.rows, found.ziyarat ?? [], board);
  return <div className="faiz-page program">
    <header className="hero acc-hero">
      <div className="hero-top">
        <div className="hero-date"><h1>{t.tabs.program}</h1></div>
        <form className="acc-tools" role="search" onSubmit={e => {
          e.preventDefault();
          show(tourCode(String(new FormData(e.currentTarget).get('code'))) || null);
        }}>
          <label className="field"><span>{t.tourId}</span>
            <input name="code" defaultValue={code} autoFocus={!code} dir="ltr" inputMode="numeric" enterKeyHint="search" autoComplete="off" placeholder="3879" maxLength={40} /></label>
          <button className="btn btn-light"><Icon name="search" size={17} /> {t.show}</button>
        </form>
      </div>
      <Band dark height={18} drift className="hero-band" />
    </header>
    <div className="faiz-body" aria-live="polite">
      {error && <p className="notice bad"><Icon name="alert" /> {error}</p>}
      {!code ? <p className="lane-empty">{t.programHelp}</p>
        : !steps ? !error && <p className="lane-empty">{t.loading}</p>
        : !steps.length ? <p className="lane-empty">{t.programNone(code)}</p>
        : <div className="follow-list">
          <header><h2><bdi>{code}</bdi> · {steps[0].group}{steps[0].leader && <small>{steps[0].leader}</small>}</h2><strong>{Math.max(...steps.map(s => s.pax))} {t.pax}</strong></header>
          {steps.map((s, i) => <Row key={i} s={s} board={board} open={open} />)}
        </div>}
      {code && <p className="program-note">{t.programTo(`${weekday(board.to, lang)} ${dayMonth(board.to, lang)}`)}</p>}
    </div>
  </div>;
}

function Row({ s, board, open }: { s: Step; board: BoardState; open: (j: Job) => void }) {
  const { t, lang } = useT();
  const day = (d: string) => `${weekday(d, lang)} ${dayMonth(d, lang)}`;
  const { job } = s;
  return <article className={cx('follow-row', `tone-${TONE[s.type]}`, s.date < board.today && 'done', s.cancelled && 'cancelled')} onClick={job && (() => open(job))}>
    <div className="follow-time">
      <span>{dayMonth(s.date, lang)}</span>
      <small>{relDay(s.date, board.today, t) ?? weekday(s.date, lang)}{s.time && <> · <bdi dir="ltr">{ampm(s.time)}</bdi></>}</small>
    </div>
    <div className="follow-flight">
      <b><Icon name={ICON[s.type]} size={17} /> {t[s.type]}</b>
      {s.port && <span><bdi>{isNoFlight(s.flight!) ? t.noFlight : s.flight}</bdi> · {t.ports[s.port]}</span>}
      {s.leaves && s.lines.length <= 1 && <small>{t.leaves} {s.leaves.date !== s.date && day(s.leaves.date)} <bdi dir="ltr">{ampm(s.leaves.time)}</bdi></small>}
      <small>{s.pax} {t.pax}{!s.transport && ` · ${t.noTransport}`}{job?.needsTime && ` · ${t.needsTime}`}</small>
    </div>
    <div className="follow-cars">
      {s.cancelled ? <span>{t.cancelled}</span> : job && !s.lines.length && job.date >= board.today && <span>{t.open}</span>}
      {s.lines.map(a => <div key={a.id}>
        <b>{a.qty > 1 && `${a.qty} × `}{vName(a.vehicle, lang)}{s.leaves && s.lines.length > 1 && job && ' · '+ampm(a.time || jobTime(job))}</b>
        <span>{dName(a.driver)}{lang === 'en' && ` · ${dNameEn(a.driver)}`}</span>
      </div>)}
    </div>
    {job && <button type="button" className="btn btn-ghost icon-btn" title={t.dayView} aria-label={`${t.dayView} · ${t[s.type]} · ${day(s.date)}`}><Icon name="right" className="flip-x" /></button>}
  </article>;
}
