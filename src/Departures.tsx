import { useEffect, useState } from 'react';
import type { DailyFields } from '../shared/daily.ts';
import { departureCards, LOCATIONS, type DepartureCard } from '../shared/departures.ts';
import type { BoardState } from '../shared/types.ts';
import { drawDepartures } from './departureImage.ts';
import { useT } from './i18n.ts';
import { Icon } from './icons.tsx';
import { OddTimes } from './Panels.tsx';
import { Najaf } from './Najaf.tsx';
import { cx, store } from './util.ts';

const PER_IMAGE = 6; // the picture keeps its shape, so more cards would make the text too small to read in the chat

interface Props {
  board: BoardState; date: string; select: (key: string) => void;
  save: (key: string, fields: DailyFields) => Promise<boolean>; flash: (text: string, bad?: boolean) => void;
}

export function Departures(props: Props) {
  const ar = useT().lang === 'ar';
  const [najaf, setNajaf] = useState(() => store.get('images') === 'najaf');
  const show = (on: boolean) => { setNajaf(on); store.set('images', on ? 'najaf' : 'airport'); };
  return <div>
    <div className="seg dep-tabs" role="group" aria-label={ar ? 'الصور والملفات' : 'Images and PDF'}>
      <button type="button" className={cx(!najaf && 'on')} aria-pressed={!najaf} onClick={() => show(false)}>{ar ? 'صور المطار' : 'Airport images'}</button>
      <button type="button" className={cx(najaf && 'on')} aria-pressed={najaf} onClick={() => show(true)}>{ar ? 'ملف نزول نجف' : 'Najaf PDF'}</button>
    </div>
    {najaf ? <Najaf board={props.board} date={props.date} flash={props.flash} /> : <AirportImages {...props} />}
  </div>;
}

function AirportImages({ board, date, select, save, flash }: Props) {
  const { t, lang } = useT();
  const ar = lang === 'ar';
  const { cards, left, odd } = departureCards(date, board.jobs, board.allocations, board.settings, board.today);
  const [picked, setPicked] = useState<string[]>([]);
  const stale = picked.some(k => !cards.some(c => c.key === k));
  const content = JSON.stringify(stale ? [] : picked.length ? cards.filter(c => picked.includes(c.key)) : cards);
  const [images, setImages] = useState<{ content: string; list: { file: File; url: string }[] }>();
  useEffect(() => {
    let current = true, urls: string[] = [];
    const all: DepartureCard[] = JSON.parse(content), pages: DepartureCard[][] = [];
    const size = Math.ceil(all.length / Math.ceil(all.length / PER_IMAGE)) || 1;
    for (let i = 0; i < all.length; i += size) pages.push(all.slice(i, i + size));
    Promise.all(pages.map(p => drawDepartures(date, p))).then(blobs => {
      if (!current) return;
      const list = blobs.map((b, i) => {
        const file = new File([b], `departures-${date}${blobs.length > 1 ? `-${i + 1}` : ''}.png`, { type: b.type });
        return { file, url: URL.createObjectURL(file) };
      });
      urls = list.map(x => x.url);
      setImages({ content, list });
    }).catch(() => { if (current) flash(ar ? 'تعذّر رسم الصورة' : 'Could not draw the image', true); });
    return () => { current = false; urls.forEach(u => URL.revokeObjectURL(u)); };
  }, [content, date]);
  // an image of older bookings is never offered while the new one is drawn
  const list = images?.content === content ? images.list : [];
  const files = list.map(x => x.file);
  const canShare = files.length > 0 && Boolean(navigator.canShare?.({ files }));
  const share = () => navigator.share({ files }).catch((e: Error) => { if (e.name !== 'AbortError') flash(e.message, true); });
  const copy = async (file: File) => { // one at a time: the clipboard holds a single picture
    try { await navigator.clipboard.write([new ClipboardItem({ [file.type]: file })]); flash(t.copied); }
    catch { flash(ar ? 'تعذّر نسخ الصورة' : 'Could not copy the image', true); }
  };
  const names = (groups: DepartureCard['groups']) => groups.map(([g, pax]) => `${g} ${pax}`).join(', ');
  const jobs = board.jobs.filter(j => j.type === 'departure' && j.date === date && cards.some(c => c.key.startsWith(j.key + '|')));

  return <div>
    <div className="sheet-tools">
      <strong>{t.tabs.departures}</strong>
      <span>{ar ? 'المغادرات المحجوزة لهذا اليوم فقط، بنفس أوقات طلب واتساب.' : 'Only this day\'s booked departures, at the same times as the WhatsApp order.'}</span>
      {canShare && <button className="btn btn-wa" onClick={share}><Icon name="external" size={16} /> {ar ? 'مشاركة' : 'Share'}</button>}
      {list.map((x, i) => <button className="btn btn-primary" key={x.url} onClick={() => copy(x.file)}>
        <Icon name="copy" size={16} /> {ar ? 'نسخ الصورة' : 'Copy image'}{list.length > 1 && ` ${i + 1}`}</button>)}
    </div>
    {cards.length > 1 || picked.length ? <div className="chips card-filter" role="group" aria-label={t.tabs.departures}>
      <button className={cx('chip', !picked.length && 'on')} aria-pressed={!picked.length} onClick={() => setPicked([])}>{ar ? 'الكل' : 'All departures'}</button>
      {cards.map(c => <button key={c.key} className={cx('chip', picked.includes(c.key) && 'on')} aria-pressed={picked.includes(c.key)}
        onClick={() => setPicked(p => p.includes(c.key) ? p.filter(k => k !== c.key) : [...p, c.key])}>
        <bdi>{c.flight || t.noFlight} · {c.time} · {c.vehicle} · {names(c.groups)}</bdi>
      </button>)}
      {stale && <strong className="warn">{ar ? 'تغيّرت المغادرات. أعد الاختيار.' : 'Departures changed. Check your selection.'}</strong>}
    </div> : null}
    <OddTimes odd={odd} title={ar ? 'الوقت يبدو خاطئاً، وليست في الصورة:' : 'The time looks wrong, so not in the image:'} select={select} />
    {left.length > 0 && <div className="notice warn" role="status">
      <Icon name="alert" />
      <div>{ar ? 'غير محجوزة، وليست في الصورة:' : 'Not booked yet, so not in the image:'}
        {left.map(l => <div key={l.key}><button className="btn btn-sm btn-ghost" onClick={() => select(l.key)}><bdi>{l.flight || t.noFlight} · {names(l.groups)}</bdi></button></div>)}
      </div>
    </div>}
    {!cards.length ? <p>{ar ? 'لا توجد مغادرات محجوزة في هذا اليوم.' : 'No departures are booked for this day.'}</p> :
      <div className="dep-page">
        {list.map((x, i) => <img key={x.url} src={x.url} alt={`${t.tabs.departures} ${date} ${i + 1}`} />)}
        <div className="dep-list">
          {jobs.map(j => <div className="field" key={j.key}>
            <span>{ar ? 'مكان الانطلاق' : 'Location'} · <bdi>{j.flight} · {j.groups}</bdi></span>
            <div className="seg" role="group" aria-label={`${ar ? 'مكان الانطلاق' : 'Location'} ${j.flight}`}>
              {LOCATIONS.map(l => {
                const on = cards.every(c => !c.key.startsWith(j.key + '|') || c.location === l);
                return <button type="button" key={l} className={cx(on && 'on')} aria-pressed={on} onClick={() => { if (!on) void save(j.key, { location: l }); }}>{l}</button>;
              })}
            </div>
          </div>)}
        </div>
      </div>}
  </div>;
}
