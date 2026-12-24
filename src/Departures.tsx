import { useEffect, useMemo, useState } from 'react';
import type { DailyFields } from '../shared/daily.ts';
import { DEFAULT_LOCATION, departureCards, type DepartureCard } from '../shared/departures.ts';
import type { BoardState } from '../shared/types.ts';
import { drawDepartures } from './departureImage.ts';
import { useT } from './i18n.ts';
import { Icon } from './icons.tsx';

const PER_IMAGE = 6; // WhatsApp shrinks taller pictures until the text cannot be read

export function Departures({ board, date, select, save, flash }: {
  board: BoardState; date: string; select: (key: string) => void;
  save: (key: string, fields: DailyFields) => Promise<boolean>; flash: (text: string, bad?: boolean) => void;
}) {
  const { t, lang } = useT();
  const ar = lang === 'ar';
  const { cards, left } = departureCards(date, board.jobs, board.allocations, board.settings, board.today);
  const content = JSON.stringify(cards); // the board reloads every 20 seconds: redraw only when a card changed
  const [images, setImages] = useState<{ content: string; list: { file: File; url: string }[] }>();
  useEffect(() => {
    let current = true, urls: string[] = [];
    const all: DepartureCard[] = JSON.parse(content), pages: DepartureCard[][] = [];
    const size = Math.ceil(all.length / Math.ceil(all.length / PER_IMAGE)) || 1;
    for (let i = 0; i < all.length; i += size) pages.push(all.slice(i, i + size));
    Promise.all(pages.map(p => drawDepartures(date, p))).then(blobs => {
      if (!current) return;
      const list = blobs.map((b, i) => {
        const file = new File([b], `departures-${date}${blobs.length > 1 ? `-${i + 1}` : ''}.jpg`, { type: b.type });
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
  const canShare = useMemo(() => files.length > 0 && Boolean(navigator.canShare?.({ files })), [images]);
  const share = () => navigator.share({ files }).catch((e: Error) => { if (e.name !== 'AbortError') flash(e.message, true); });
  const download = () => list.forEach(x => {
    const a = document.createElement('a');
    a.href = x.url; a.download = x.file.name; a.click();
  });
  const names = (groups: DepartureCard['groups']) => groups.map(([g, pax]) => `${g} ${pax}`).join(', ');
  const jobs = board.jobs.filter(j => j.type === 'departure' && j.date === date && cards.some(c => c.key.startsWith(j.key + '|')));

  return <div>
    <div className="sheet-tools">
      <strong>{t.tabs.departures}</strong>
      <span>{ar ? 'المغادرات المحجوزة لهذا اليوم فقط، بنفس أوقات طلب واتساب.' : 'Only this day\'s booked departures, at the same times as the WhatsApp order.'}</span>
      {canShare && <button className="btn btn-wa" onClick={share}><Icon name="external" size={16} /> {ar ? 'مشاركة' : 'Share'}</button>}
      <button className="btn btn-primary" disabled={!list.length} onClick={download}>{ar ? 'تنزيل' : 'Download'}{list.length > 1 && ` (${list.length})`}</button>
    </div>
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
          {jobs.map(j => <label className="field" key={j.key}>
            <span>{ar ? 'مكان الانطلاق' : 'Location'} · <bdi>{j.flight} · {j.groups}</bdi></span>
            <input key={j.daily?.location} dir="auto" maxLength={60} placeholder={DEFAULT_LOCATION} defaultValue={j.daily?.location ?? ''}
              onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
              onBlur={async e => {
                const input = e.currentTarget, was = j.daily?.location ?? '';
                if (input.value.trim() !== was && !await save(j.key, { location: input.value })) input.value = was;
              }} />
          </label>)}
        </div>
      </div>}
  </div>;
}
