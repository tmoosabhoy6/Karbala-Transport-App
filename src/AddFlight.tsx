import { useEffect, useState } from 'react';
import type { BoardState, DeskFlight, Port } from '../shared/types.ts';
import { api, type FoundTour } from './api.ts';
import { useT } from './i18n.ts';
import { Icon } from './icons.tsx';
import type { Actions } from './Job.tsx';
import { dayMonth } from './util.ts';

const squash = (flight: string) => flight.replace(/\s/g, '').toUpperCase();

/** A last-minute flight: its number, day and time, and the tour IDs that take it. */
export function AddFlight({ type, b, date: day, actions, onClose }: { type: DeskFlight['type']; b: BoardState; date: string; actions: Actions; onClose: () => void }) {
  const { t, lang } = useT();
  const transfer = type === 'transfer';
  const [date, setDate] = useState(day);
  const [flight, setFlight] = useState(transfer ? 'NA' : '');
  const [time, setTime] = useState('');
  const [port, setPort] = useState<Port | ''>(transfer ? 'OT' : '');
  const [text, setText] = useState('');
  const [found, setFound] = useState<Record<string, FoundTour[]>>({}); // by tour ID, once looked up
  const [picked, setPicked] = useState<Record<string, string>>({}); // typed pax by row, '' = not on this flight
  const [groups, setGroups] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // the same flight on the nearest day fills in the time and airport until they are typed
  const away = (d: string) => Math.abs(Date.parse(d) - Date.parse(date));
  const known = b.jobs.filter((j) => j.type === type).flatMap((j) => j.tours).filter((r) => squash(r.flight) === squash(flight)).sort((x, y) => away(x.date) - away(y.date))[0];
  const at = time || known?.time || '', airport = port || known?.port || '';

  const codes = [...new Set(text.replace(/NKERP\/TOUR\/\d{4}\//gi,'').split(/[^\w]+/).filter(Boolean))];
  const asked = codes.join(',');
  useEffect(() => {
    if (!asked) return;
    let live = true;
    const h = setTimeout(() => api.tours(asked.split(',')).then(({ rows }) => {
      if (!live) return;
      setError('');
      setFound(Object.fromEntries(asked.split(',').map((c) => [c, rows.filter((r) => r.code === c)])));
    }, (e) => { if (live) setError((e as Error).message); }), 350);
    return () => { live = false; clearTimeout(h); };
  }, [asked]);

  const lines = codes.filter((c) => found[c]).flatMap((code): { id: string; code: string; row?: FoundTour; pax: string; group: string }[] => {
    const rows = found[code].filter(r => r.type === type && (!transfer || r.from === 'KARBALA'));
    if (!rows.length) return [{ id: code, code, row: undefined, pax: picked[code] ?? '', group: groups[code] ?? found[code][0]?.group ?? '' }];
    return rows.map((row) => {
      const id = `${code}|${row.date}|${row.flight}|${row.pax}`;
      return { id, code, row, pax: picked[id] ?? (rows.length === 1 ? String(row.pax) : ''), group: '' };
    });
  });
  const on = lines.filter((l) => Number(l.pax) > 0);
  const ready = !!flight.trim() && !!at && (transfer || airport === 'BA' || airport === 'NA') && codes.length > 0
    && codes.every((c) => on.some((l) => l.code === c)) && on.every((l) => l.row ? Number(l.pax) <= l.row.pax : l.group.trim());
  const save = async () => {
    setBusy(true);
    const f: DeskFlight = { type, date, time: at, flight: flight.trim(), port: airport as Port,
      tours: on.map(({ code, row, pax, group }) => ({ code, pax: Number(pax), was: row ? { date: row.date, flight: row.flight, pax: row.pax } : null, ...(row ? {} : { group: group.trim() }) })) };
    await actions.addFlight(f); // opens the flight when it is saved
    setBusy(false);
  };

  return <form className={`detail tone-${transfer ? 'sub' : type === 'arrival' ? 'arr' : 'dep'}`} onSubmit={(e) => { e.preventDefault(); if (ready && !busy) void save(); }}>
    <div className="detail-head">
      <span className="detail-mark"><Icon name={transfer ? 'swap' : type === 'arrival' ? 'land' : 'takeoff'} size={22} /></span>
      <div className="detail-title"><h2>{transfer ? t.kn : t.addFlight[type]}</h2><small>{transfer ? (lang === 'ar' ? 'إضافة أو نقل مجموعة إلى هذا اليوم' : 'Add or move a tour to this day') : t.addFlightHelp}</small></div>
      <button type="button" className="btn btn-ghost icon-btn" onClick={onClose} aria-label={t.close}><Icon name="x" /></button>
    </div>
    <div className="add-flight">
      <div className="f-row">
        {!transfer && <label className="field"><span>{t.flight}</span><input dir="ltr" value={flight} maxLength={16} placeholder="QR 444" onChange={(e) => setFlight(e.target.value)} /></label>}
        <label className="field"><span>{transfer ? t.kn : t.flightDate}</span><input type="date" required value={date} min={b.from} max={b.to} onChange={(e) => { if (e.target.value) setDate(e.target.value); }} /></label>
      </div>
      <div className="f-row">
        <label className="field"><span>{transfer ? t.leaves : type === 'arrival' ? t.lands : t.flightAt} · {t.time}</span><input type="time" value={at} onChange={(e) => setTime(e.target.value)} /></label>
        {!transfer && <label className="field"><span>{t.airport}</span><select value={airport} onChange={(e) => setPort(e.target.value as Port)}>
          <option value="" disabled /><option value="BA">{t.ports.BA}</option><option value="NA">{t.ports.NA}</option></select></label>}
      </div>
      <label className="field"><span>{t.tourIds}</span><input dir="ltr" value={text} placeholder={t.tourIdsPh} onChange={(e) => setText(e.target.value)} /></label>
      {error && <p className="detail-note warn" role="alert">{error}</p>}
      {codes.some((c) => (found[c]?.filter((r) => r.type === type).length ?? 0) > 1) && <p className="help">{t.pickRow}</p>}
      {lines.map((l) => {
        const set = (pax: string) => setPicked((p) => ({ ...p, [l.id]: pax }));
        return <div className="add-tour" key={l.id}>
          {l.row
            ? <label><input type="checkbox" checked={Number(l.pax) > 0} onChange={(e) => set(e.target.checked ? String(l.row!.pax) : '')} />
              <span><b>{l.code}</b> {l.row.group}<small>{t.wasOn(transfer ? t.kn : l.row.flight, dayMonth(l.row.date, lang))} · {l.row.pax} {t.pax}</small></span></label>
            : <label className="field"><span><b>{l.code}</b> · {t.newTour}</span><input value={l.group} maxLength={60} placeholder={t.group} onChange={(e) => setGroups((g) => ({ ...g, [l.code]: e.target.value }))} /></label>}
          <label className="field"><span>{t.pax}</span><input inputMode="numeric" value={l.pax} aria-label={`${t.pax} ${l.code}`} onChange={(e) => set(e.target.value.replace(/\D/g, ''))} /></label>
        </div>;
      })}
      <button type="submit" className="btn btn-primary" disabled={!ready || busy}>{busy ? t.saving : t.save}</button>
    </div>
  </form>;
}
