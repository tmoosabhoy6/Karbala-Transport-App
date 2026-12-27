import { useState } from 'react';
import { bookedPages, COASTERS, DRIVERS, isBus, isCoaster, loadVehicles, OVER, paxOf, pdfName, plain, readList, seatsOf, type Line, type Page } from '../shared/najaf.ts';
import { mixedStops } from '../shared/subvenue.ts';
import type { BoardState } from '../shared/types.ts';
import { useT } from './i18n.ts';
import { Icon } from './icons.tsx';
import { najafPdf } from './najafPdf.ts';
import { cx, store } from './util.ts';

const COASTER_DRIVERS = ['فراس', 'ابراهيم', 'عباس', 'ثمين', 'وسام', 'ابو ابراهيم', 'شاكر', 'فراس عباس', 'رائد'];

/** The pasted list (or the day whose bookings filled the pages) and the pages as edited, kept on this device so leaving the tab or the page loses nothing. */
interface Work { text: string; booked?: string; buses?: number; pages: Page[]; picks: Record<string, string>; drivers: string[] }
const saved = (): Work => {
  const empty = { text: '', pages: [], picks: {}, drivers: DRIVERS };
  try { return { ...empty, ...JSON.parse(store.get('najaf') ?? '{}') }; } catch { return empty; }
};

/** Pax Grouper for the Karbala → Najaf sub-venue: the WhatsApp list or the day's bookings in, one editable page per bus or coaster out. */
export function Najaf({ board, date, flash }: { board: BoardState; date: string; flash: (text: string, bad?: boolean) => void }) {
  const { t, lang } = useT();
  const say = (en: string, ar: string) => lang === 'ar' ? ar : en;
  const [work, setWork] = useState(saved);
  const [held, setHeld] = useState<{ line: Line; page: number; at: number; cut: boolean }>();
  const [busy, setBusy] = useState(false);
  const { text, pages, picks, drivers } = work;
  const list = readList(text, board.jobs, date, picks);
  const day = work.booked ?? list.day;
  const transfer = (d: string) => board.jobs.find(j => j.type === 'kn' && j.date === d);
  const job = transfer(date), hasBookings = Boolean(job && board.allocations.some(a => a.job === job.key));

  const keep = (next: Work) => { setWork(next); setHeld(undefined); store.set('najaf', JSON.stringify(next)); };
  const split = (change: Partial<Work>) => {
    const next = { ...work, booked: undefined, ...change };
    keep({ ...next, pages: loadVehicles(readList(next.text, board.jobs, date, next.picks).groups, next.buses, drivers) });
  };
  const setPages = (next: Page[]) => keep({ ...work, pages: next });
  const setPage = (i: number, patch: Partial<Page>) => setPages(pages.map((p, k) => k === i ? { ...p, ...patch } : p));
  const setLine = (i: number, at: number, patch: Partial<Line>) => setPage(i, { lines: pages[i].lines.map((l, k) => k === at ? { ...l, ...patch } : l) });
  const setDriver = (i: number, driver: string) => { // a coaster keeps its driver on the next list
    const n = Number(pages[i].label.match(/(?:COASTER|كوستر)\D*([1-9])$/i)?.[1]);
    keep({ ...work, pages: pages.map((p, k) => k === i ? { ...p, driver } : p), drivers: n ? Object.assign([...drivers], { [n - 1]: driver }) : drivers });
  };
  const addPage = () => {
    const coasters = pages.filter(isCoaster).length;
    setPages([...pages, { title: pages[0].title, lines: [], ...coasters < COASTERS ? { label: `#COASTER-${coasters + 1}`, driver: drivers[coasters] ?? '' } : { label: `#BUS-${pages.filter(isBus).length + 1}`, driver: '' } }]);
  };
  const paste = (to: number) => {
    if (!held) return;
    const { line } = held;
    setPages(pages.map((p, i) => {
      let lines = held.cut && i === held.page ? p.lines.filter((_, k) => k !== held.at) : p.lines;
      if (i === to) {
        const same = lines.findIndex(l => l.name === line.name);
        lines = same < 0 ? [...lines, line] : lines.map((l, k) => k !== same ? l : { ...l, pax: String((Number(l.pax) || 0) + (Number(line.pax) || 0)),
          codes: [...new Set([...l.codes.split('/'), ...line.codes.split('/')])].filter(Boolean).join('/') });
      }
      return { ...p, lines };
    }));
  };
  const copy = async (p: Page) => {
    try { await navigator.clipboard.writeText([p.label, ...p.lines.map(l => `${l.name} ${l.pax} PAX`), p.driver].filter(Boolean).join('\n')); flash(t.copied); }
    catch { flash(say('Could not copy', 'تعذّر النسخ'), true); }
  };
  const download = async () => {
    setBusy(true);
    try {
      const a = document.createElement('a'), url = URL.createObjectURL(await najafPdf(pages));
      a.href = url; a.download = pdfName(day); a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch { flash(say('Could not make the PDF', 'تعذّر إنشاء الملف'), true); }
    finally { setBusy(false); }
  };

  const onPages = pages.reduce((n, p) => n + paxOf(p), 0);
  const nCoasters = pages.filter(isCoaster).length, nBuses = pages.filter(isBus).length;
  const minimum = loadVehicles(list.groups).filter(p => !isCoaster(p)).length;
  const maximum = Math.ceil(list.pax / (seatsOf('BUS') + OVER));
  const mixed = mixedStops(pages.filter(p => isBus(p) || isCoaster(p)).map(p => ({
    vehicle: isCoaster(p) ? 'coaster' : 'bus', tours: p.lines.map(l => ({ group: l.name })),
  })));
  const moreBuses = () => {
    // A single large group may need two buses to move off the coasters.
    for (let buses = nBuses + 1; buses <= maximum; buses++) {
      const next = loadVehicles(list.groups, buses, drivers);
      if (next.filter(p => !isCoaster(p)).length > nBuses) { keep({ ...work, buses, pages: next }); break; }
    }
  };
  const dm = `${day.slice(8)}/${day.slice(5, 7)}`;
  const expected = work.booked ? transfer(work.booked)?.pax ?? onPages : list.pax;
  const options = [...new Set([...list.missing.map(m => m.group), ...Object.values(picks)])];

  return <>
    <div className="sheet-tools">
      <strong>{say('Najaf PDF', 'ملف نزول نجف')}</strong>
      <span>{say('Take the vehicles booked for this day, or paste the نزول نجف list. Each group boards at one stop, even when it needs several vehicles.',
        'خذ السيارات المحجوزة لهذا اليوم أو الصق قائمة نزول نجف. تصعد كل مجموعة من موقف واحد حتى لو احتاجت إلى عدة سيارات.')}</span>
      <button className="btn" disabled={!hasBookings} title={hasBookings ? undefined : say('No vehicles are booked for this day', 'لا توجد سيارات محجوزة لهذا اليوم')}
        onClick={() => keep({ ...work, text: '', buses: undefined, booked: date, pages: bookedPages(job!, board.allocations, drivers) })}><Icon name="bus" size={16} /> {say('From bookings', 'من الحجوزات')}</button>
      <button className="btn btn-primary" disabled={!pages.length || busy} onClick={download}><Icon name="print" size={16} /> {say('Download PDF', 'تنزيل PDF')}</button>
    </div>
    <div className="njf">
      <div className="njf-in">
        <label className="field"><span>{say('List', 'القائمة')}</span>
          <textarea dir="auto" rows={12} value={text} spellCheck={false} placeholder={'نزول نجف ٢٥/١٢\n٢•مومباي: ٦١ نفر'} onChange={e => split({ text: e.target.value, buses: undefined })} />
        </label>
        <div className="njf-row">
          <span>{say('Buses', 'الباصات')}</span>
          <button className="btn btn-sm icon-btn" aria-label={say('One bus less', 'باص أقل')} disabled={!list.pax || nBuses <= minimum} onClick={() => split({ buses: nBuses - 1 })}><Icon name="minus" size={14} /></button>
          <b>{nBuses}</b>
          <button className="btn btn-sm icon-btn" aria-label={say('One bus more', 'باص إضافي')} disabled={nBuses >= maximum} onClick={moreBuses}><Icon name="plus" size={14} /></button>
          <span>{say('coasters', 'كوستر')} <b>{nCoasters}</b></span>
          <button className="btn btn-sm" disabled={!list.pax} onClick={() => split({ buses: undefined })}><Icon name="sync" size={14} /> {say('Split again', 'إعادة التوزيع')}</button>
          <button className="btn btn-sm btn-danger" disabled={!text && !pages.length} onClick={() => split({ text: '', buses: undefined })}><Icon name="trash" size={14} /> {say('Clear', 'مسح')}</button>
        </div>
        {list.groups.length > 0 && <>
          <div className="grid-scroll"><table className="daily-grid">
            <thead><tr><th>{dm}</th><th>{t.pax}</th><th>NKERP</th><th>{say('Tour IDs', 'أرقام الرحلات')}</th></tr></thead>
            <tbody>{list.groups.map(g => <tr key={g.group ?? g.name}>
              <td><bdi>{g.name}</bdi>{g.group ? <div className="dim">{g.group}</div> :
                <select aria-label={`${say('Group for', 'المجموعة')} ${g.name}`} value="" onChange={e => split({ picks: { ...picks, [plain(g.name)]: e.target.value } })}>
                  <option value="">{say('Which group?', 'أي مجموعة؟')}</option>{options.map(o => <option key={o}>{o}</option>)}
                </select>}</td>
              <td>{g.pax}</td>
              <td className={cx(g.nkerp !== g.pax && 'warn')}>{g.nkerp || '—'}</td>
              <td>{g.tours.map(x => x.code).join(' / ')}</td>
            </tr>)}</tbody>
            <tfoot><tr><td>{t.total}</td><td>{list.pax}</td><td /><td /></tr></tfoot>
          </table></div>
          {!list.listed && <div className="notice warn" role="status"><Icon name="alert" /> {say(`The app has no Najaf transfers for ${dm}, so there are no tour IDs to match.`, `لا توجد رحلات نجف في التطبيق ليوم ${dm}، لذلك لا توجد أرقام رحلات للمطابقة.`)}</div>}
          {list.missing.length > 0 && <div className="notice warn" role="status"><Icon name="alert" /><div>
            {say('In NKERP for this day but not in the list:', 'في NKERP لهذا اليوم وليست في القائمة:')}
            {list.missing.map(m => <div key={m.group}><bdi>{m.group} {m.pax} ({m.tours.map(x => x.code).join(' / ')})</bdi>{' '}
              <button className="btn btn-sm btn-ghost" onClick={() => split({ text: `${text.trimEnd()}\n${m.group}: ${m.pax}` })}><Icon name="plus" size={14} /> {say('Add', 'إضافة')}</button></div>)}
          </div></div>}
        </>}
      </div>

      <div className="njf-pages">
        {!!mixed.length && <div className="notice warn" role="alert">{say('Groups at both stops', 'مجموعات في الموقفين')} · {mixed.join(', ')}</div>}
        {work.booked && <div className="dim">{say(`Vehicles booked for ${dm}`, `السيارات المحجوزة ليوم ${dm}`)}</div>}
        {pages.length > 0 && expected !== onPages && <div className="notice bad" role="alert"><Icon name="alert" /> {work.booked
          ? say(`The pages carry ${onPages} pax, NKERP has ${expected} for ${dm}.`, `الصفحات فيها ${onPages} نفر وفي NKERP ${expected} ليوم ${dm}.`)
          : say(`The pages carry ${onPages} pax, the list has ${expected}.`, `الصفحات فيها ${onPages} نفر والقائمة ${expected}.`)}</div>}
        {held && <div className="notice" role="status"><Icon name={held.cut ? 'swap' : 'copy'} /> <bdi>{held.line.name} {held.line.pax}</bdi> {say('Choose the page to paste it on.', 'اختر الصفحة للصقها.')}
          <button className="btn btn-sm" onClick={() => setHeld(undefined)}>{t.cancel}</button></div>}
        {pages.map((p, i) => {
          const pax = paxOf(p), seats = seatsOf(p.label);
          return <section key={i}>
            <div className="njf-row">
              <b className={cx(pax > seats + OVER && 'warn')}>{pax} / {seats} {t.pax}</b>
              {held && <button className="btn btn-sm btn-primary" onClick={() => paste(i)}>{say('Paste here', 'الصق هنا')}</button>}
              <button className="btn btn-sm btn-ghost" onClick={() => copy(p)}><Icon name="copy" size={14} /> {say('Copy text', 'نسخ النص')}</button>
              {!p.lines.length && <button className="btn btn-sm btn-danger" onClick={() => setPages(pages.filter((_, k) => k !== i))}><Icon name="trash" size={14} /> {say('Delete page', 'حذف الصفحة')}</button>}
            </div>
            <div className="njf-page" dir="ltr">
              <input className="njf-title" aria-label={say('Title', 'العنوان')} value={p.title} onChange={e => setPage(i, { title: e.target.value })} />
              <div className="njf-lines">{p.lines.map((l, at) => <div className="njf-line" key={at}>
                <input aria-label={say('Group', 'المجموعة')} value={l.name} onChange={e => setLine(i, at, { name: e.target.value })} />
                <input className="njf-n" aria-label={say('Pax', 'العدد')} inputMode="numeric" value={l.pax} onChange={e => setLine(i, at, { pax: e.target.value })} />
                <span>PAX</span>
                <span className="njf-act">
                  <button title={say('Move', 'نقل')} aria-label={`${say('Move', 'نقل')} ${l.name}`} onClick={() => setHeld({ line: l, page: i, at, cut: true })}><Icon name="swap" size={16} /></button>
                  <button title={say('Copy', 'نسخ')} aria-label={`${say('Copy', 'نسخ')} ${l.name}`} onClick={() => setHeld({ line: l, page: i, at, cut: false })}><Icon name="copy" size={16} /></button>
                  <button title={say('Delete', 'حذف')} aria-label={`${say('Delete', 'حذف')} ${l.name}`} onClick={() => setPage(i, { lines: p.lines.filter((_, k) => k !== at) })}><Icon name="trash" size={16} /></button>
                </span>
                {l.codes && <small>{l.codes.replaceAll('/', ' / ')}</small>}
              </div>)}</div>
              <input className="njf-label" aria-label={say('Vehicle', 'السيارة')} value={p.label} onChange={e => setPage(i, { label: e.target.value })} />
              {isCoaster(p) ? (
                <select className="njf-driver" dir="rtl" aria-label={t.driver + ' ' + p.label} value={p.driver} onChange={e => setDriver(i, e.target.value)}>
                  <option value="">{t.driver}…</option>
                  {p.driver && !COASTER_DRIVERS.includes(p.driver) && <option value={p.driver}>{p.driver}</option>}
                  {COASTER_DRIVERS.map(name => <option key={name}>{name}</option>)}
                </select>
              ) : <input className="njf-driver" dir="auto" aria-label={t.driver} placeholder={`${t.driver}…`} value={p.driver} onChange={e => setDriver(i, e.target.value)} />}
            </div>
          </section>;
        })}
        {pages.length > 0 && <button className="btn btn-add" onClick={addPage}>
          <Icon name="plus" size={16} /> {say('Add a vehicle', 'إضافة سيارة')}</button>}
      </div>
    </div>
  </>;
}
