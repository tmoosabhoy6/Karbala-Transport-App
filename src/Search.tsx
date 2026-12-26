import { useEffect, useMemo, useRef, useState } from 'react';
import { ampm } from '../shared/barnamaj.ts';
import { jobTime } from '../shared/daily.ts';
import { findJobs } from '../shared/search.ts';
import type { BoardState, Job } from '../shared/types.ts';
import { isOpen } from './Board.tsx';
import { useT } from './i18n.ts';
import { Icon } from './icons.tsx';
import { ICON, jobTitle, TONE } from './Job.tsx';
import { cx, dayMonth, relDay, weekday } from './util.ts';

const MOST = 40;

/** Any tour, flight, group or leader on any day of the board, by keyboard. */
export function Search({ board, onPick, onClose }: { board: BoardState; onPick: (j: Job) => void; onClose: () => void }) {
  const { t, lang } = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  useEffect(() => { ref.current?.showModal(); }, []);
  const all = useMemo(() => findJobs(board.jobs, q, board.today, j =>
    `${jobTitle(j, t)} ${j.type === 'arrival' ? t.arrival : j.type === 'departure' ? t.departure : t.section[j.section]} ${weekday(j.date, lang, 'long')} ${dayMonth(j.date, lang, 'long')} ${relDay(j.date, board.today, t) ?? ''}`), [board, q, lang, t]);
  const rows = all.slice(0, MOST), on = Math.min(at, rows.length - 1);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  useEffect(() => { ref.current?.querySelector('.find-row.on')?.scrollIntoView({ block: 'nearest' }); }, [on]);
  return <dialog ref={ref} className="find" aria-label={t.search} onClose={onClose} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="find-in">
      <Icon name="search" size={20} />
      <input autoFocus value={q} placeholder={t.searchPh} aria-label={t.search} role="combobox" aria-expanded={rows.length > 0} aria-controls="found" autoComplete="off" spellCheck={false}
        aria-activedescendant={rows[on] && `found-${on}`} onChange={e => { setQ(e.target.value); setAt(0); }}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(0, Math.min(rows.length - 1, on + (e.key === 'ArrowDown' ? 1 : -1)))); }
          if (e.key === 'Enter' && rows[on]) { e.preventDefault(); onPick(rows[on]); }
        }} />
      <button type="button" className="btn btn-ghost icon-btn" onClick={onClose} aria-label={t.close}><Icon name="x" /></button>
    </div>
    {q.trim() ? <div className="find-list" id="found" role="listbox" aria-label={t.search}>
      {rows.map((j, i) => {
        // name the tour that was asked for, not only the flight it is on
        const hit = j.tours.filter(x => words.some(w => w.length > 2 && `${x.code} ${x.leader} ${x.group}`.toLowerCase().includes(w))).slice(0, 3);
        const open = isOpen(j, board);
        return <div key={j.key} id={`found-${i}`} role="option" aria-selected={i === on} className={cx('find-row', `tone-${TONE[j.type]}`, i === on && 'on')}
          style={{ ['--i' as string]: Math.min(i, 8) }} onPointerMove={() => { if (i !== on) setAt(i); }} onClick={() => onPick(j)}>
          <span className="lane-mark"><Icon name={ICON[j.type]} size={16} /></span>
          <span className="find-main"><b>{jobTitle(j, t)}</b>
            <small>{hit.length ? hit.map(x => [x.code, x.group, x.leader].filter(Boolean).join(' · ')).join(', ') : j.groups}</small></span>
          <span className="find-when"><b>{relDay(j.date, board.today, t) ?? `${weekday(j.date, lang)} ${dayMonth(j.date, lang)}`}</b><small>{ampm(jobTime(j)) || '—'} · {j.pax} {t.pax}</small></span>
          <span className={cx('find-state', !j.cancelled && !open && 'ok')} title={j.cancelled ? t.cancelled : open ? t.open : t.booked}>{j.cancelled ? <Icon name="x" size={15} /> : open ? <i /> : <Icon name="check" size={15} />}</span>
        </div>;
      })}
      {!rows.length && <p className="find-none">{t.searchNone}</p>}
      {all.length > MOST && <p className="find-none">+{all.length - MOST}</p>}
    </div> : <p className="find-none">{t.searchHelp}</p>}
  </dialog>;
}
