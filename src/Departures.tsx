import { useEffect, useState } from 'react';
import type { DailyFields } from '../shared/daily.ts';
import { departureCards, LOCATIONS, type DepartureCard } from '../shared/departures.ts';
import type { BoardState } from '../shared/types.ts';
import { caption, notices, summary, usual, type Notice } from '../shared/notices.ts';
import { drawNotice } from './departureImage.ts';
import { useT } from './i18n.ts';
import { Icon } from './icons.tsx';
import { FlightAlerts } from './Job.tsx';
import { OddTimes } from './Panels.tsx';
import { Najaf } from './Najaf.tsx';
import { cx, store } from './util.ts';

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
      <button type="button" className={cx(!najaf && 'on')} aria-pressed={!najaf} onClick={() => show(false)}>{ar ? 'الإعلانات' : 'Announcements'}</button>
      <button type="button" className={cx(najaf && 'on')} aria-pressed={najaf} onClick={() => show(true)}>{ar ? 'ملف نزول نجف' : 'Najaf PDF'}</button>
    </div>
    {najaf ? <Najaf board={props.board} date={props.date} flash={props.flash} /> : <Announcements {...props} />}
  </div>;
}

function Announcements({ board, date, select, save, flash }: Props) {
  const { t, lang } = useT();
  const ar = lang === 'ar';
  const { cards, left, odd } = departureCards(date, board.jobs, board.allocations, board.settings, board.today);
  const [picked, setPicked] = useState<string[]>([]);
  const stale = picked.some(k => !cards.some(c => c.key === k));
  const say = (en: string, arabic: string) => ar ? arabic : en;
  const transfer = board.jobs.find(j => j.type === 'kn' && j.date === date && !j.cancelled);
  const [include, setInclude] = useState({ tags: !!transfer || !!cards.length, najaf: !!transfer, airport: true, baghdad: false, karbala: false });
  const [times, setTimes] = useState(() => ({
    ...usual, bus: transfer && board.allocations.some(a => a.job === transfer.key && a.vehicle.startsWith('bus')) ? 'Al Emarah Hotel' : '',
  }));
  const [afterZikr, setAfterZikr] = useState(true);
  const [update, setUpdate] = useState(false);
  const choices = {
    tags: say('Bag tags', 'بطاقات الأمتعة'), najaf: say('Najaf subvenue', 'نزول النجف'), airport: say('Airport', 'المطار'),
    baghdad: say('Baghdad Atraaf', 'أطراف بغداد'), karbala: say('Karbala Atraaf', 'أطراف كربلاء'),
  };
  const field = (key: keyof typeof usual, en: string, arabic: string) => {
    const stop = key === 'bus' || key === 'coaster';
    return <label className="field"><span>{say(en, arabic)}</span>
      <input dir="ltr" type={stop ? 'text' : 'time'} maxLength={22} required={key !== 'bus'} value={times[key]}
        onChange={e => setTimes({ ...times, [key]: e.target.value })} />
    </label>;
  };
  const invalid = (include.tags && (!times.start || !times.end || times.start >= times.end))
    || ((include.tags || include.najaf) && !times.bags)
    || (include.najaf && (!times.board || !times.leave || times.board >= times.leave || !times.coaster.trim()))
    || (include.baghdad && !times.baghdad) || (include.karbala && !(afterZikr ? times.zikr : times.karbala));
  const chosen = !include.airport || stale ? [] : picked.length ? cards.filter(c => picked.includes(c.key)) : cards;
  const posts = invalid || (include.airport && stale) ? [] : notices(date, times, afterZikr, chosen, update)
    .filter(n => n.cards || include[n.id as keyof typeof include]);
  const content = JSON.stringify(posts);
  const [images, setImages] = useState<{ content: string; list: { file: File; url: string }[] }>();
  useEffect(() => {
    let current = true, urls: string[] = [];
    setImages(undefined);
    if (content === '[]') return;
    // Let edits settle before encoding a full set of high-resolution PNGs.
    const timer = setTimeout(() => {
      const batch: Notice[] = JSON.parse(content);
      Promise.all(batch.map(drawNotice)).then(blobs => {
        if (!current) return;
        const list = blobs.map((b, i) => {
          const file = new File([b], `${i + 1}-${batch[i].id}-${date}.png`, { type: b.type });
          return { file, url: URL.createObjectURL(file) };
        });
        urls = list.map(x => x.url);
        setImages({ content, list });
      }).catch(() => {
        if (current) setImages({ content, list: [] });
      });
    }, 150);
    return () => { current = false; clearTimeout(timer); urls.forEach(u => URL.revokeObjectURL(u)); };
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
  const copyText = async (message: string) => {
    try { await navigator.clipboard.writeText(message); flash(t.copied); }
    catch { flash(say('Could not copy caption', 'تعذّر نسخ النص'), true); }
  };
  const names = (groups: DepartureCard['groups']) => groups.map(([g, pax]) => `${g} ${pax}`).join(', ');
  const jobs = board.jobs.filter(j => j.type === 'departure' && j.date === date && cards.some(c => c.key.startsWith(j.key + '|')));

  return <div>
    <div className="sheet-tools">
      <strong>{say('Transport announcements', 'إعلانات النقل')}</strong>
      <span>{say('Choose the travel date above. Tags and Najaf bags are the day before. Confirm times and stops before sharing. Edits reset when you leave.', 'اختر تاريخ السفر أعلاه. البطاقات وأمتعة النجف في اليوم السابق. تحقق من الأوقات والمواقع قبل المشاركة. التعديلات مؤقتة.')}</span>
    </div>
    <div className="chips card-filter">
      {(Object.keys(choices) as (keyof typeof choices)[]).map(k =>
        <button key={k} className={cx('chip', include[k] && 'on')} aria-pressed={include[k]}
          onClick={() => setInclude({ ...include, [k]: !include[k] })}>{choices[k]}</button>)}
    </div>
    <div className="sheet-tools">
      {include.tags && <>{field('start', 'Tags from', 'بداية توزيع البطاقات')}{field('end', 'Tags until', 'نهاية التوزيع')}</>}
      {(include.tags || include.najaf) && field('bags', 'Najaf bags', 'أمتعة النجف')}
      {include.najaf && <>{field('board', 'Board Najaf', 'صعود النجف')}{field('leave', 'Leave for Najaf', 'مغادرة النجف')}
        {field('coaster', times.bus.trim() ? 'Najaf coaster stop' : 'Najaf boarding point', 'موقف النجف')}{field('bus', 'Bus stop if different', 'موقف الباص إن اختلف')}</>}
      {include.baghdad && field('baghdad', 'Baghdad buses', 'باصات بغداد')}
      {include.karbala && <><label><input type="checkbox" checked={afterZikr} onChange={e => setAfterZikr(e.target.checked)} /> {say('Leave after zikr', 'الانطلاق بعد الذكر')}</label>
        {afterZikr ? field('zikr', 'Zikr starts', 'بداية الذكر') : field('karbala', 'Coasters leave', 'تحرك الكوسترات')}</>}
      {include.airport && cards.length > 0 && <label><input type="checkbox" checked={update} onChange={e => setUpdate(e.target.checked)} /> {say('Label airport update', 'تمييز تحديث المطار')}</label>}
    </div>
    {invalid && <p className="warn" role="alert">{say('Fill all fields. Tag collection must end after it starts and boarding must precede departure.', 'أكمل الحقول وتحقق من ترتيب أوقات التوزيع والصعود والمغادرة.')}</p>}
    {include.airport && <>
      <p>{say("Only this day's booked airport departures, at the times on the WhatsApp order.", 'مغادرات المطار المحجوزة لهذا اليوم فقط، بنفس أوقات طلب واتساب.')}</p>
      {cards.length > 1 || picked.length ? <div className="chips card-filter" role="group" aria-label={t.tabs.departures}>
        <button className={cx('chip', !picked.length && 'on')} aria-pressed={!picked.length} onClick={() => setPicked([])}>{ar ? 'الكل' : 'All departures'}</button>
        {cards.map(c => <button key={c.key} className={cx('chip', picked.includes(c.key) && 'on')} aria-pressed={picked.includes(c.key)}
          onClick={() => setPicked(p => p.includes(c.key) ? p.filter(k => k !== c.key) : [...p, c.key])}>
          <bdi>{c.flight || t.noFlight} · {c.time} · {c.vehicle} · {names(c.groups)}</bdi>
        </button>)}
        {stale && <strong className="warn">{ar ? 'تغيّرت المغادرات. أعد الاختيار.' : 'Departures changed. Check your selection.'}</strong>}
      </div> : null}
      <div aria-live="polite">{jobs.map(job => <FlightAlerts key={job.key} job={job} />)}</div>
      <OddTimes odd={odd} title={ar ? 'الوقت يبدو خاطئاً، وليست في الصورة:' : 'The time looks wrong, so not in the image:'} select={select} />
      {left.length > 0 && <div className="notice warn" role="status">
        <Icon name="alert" />
        <div>{ar ? 'غير محجوزة، وليست في الصورة:' : 'Not booked yet, so not in the image:'}
          {left.map(l => <div key={l.key}><button className="btn btn-sm btn-ghost" onClick={() => select(l.key)}><bdi>{l.flight || t.noFlight} · {names(l.groups)}</bdi></button></div>)}
        </div>
      </div>}
      {!cards.length && <p>{ar ? 'لا توجد مغادرات محجوزة في هذا اليوم.' : 'No departures are booked for this day.'}</p>}
      {!!jobs.length && <details className="dep-page">
        <summary>{say('Edit airport boarding points', 'تعديل مواقع الانطلاق للمطار')}</summary>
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
      </details>}
    </>}
    <div className="sheet-tools">
      {posts.length > 0 && !list.length && <span role="status">{images?.content === content
        ? say('Could not draw the images. Reselect the notices to retry.', 'تعذّر رسم الصور. أعد اختيار الإعلانات للمحاولة مجدداً.')
        : say('Preparing images…', 'جارٍ إعداد الصور…')}</span>}
      {canShare && <button className="btn btn-wa" onClick={share}><Icon name="external" size={16} /> {say('Share selected', 'شارك المحدد')} ({files.length})</button>}
      {files.length > 1 && <button className="btn" onClick={() => copyText(summary(posts))}>{say('Copy summary', 'نسخ الملخص')}</button>}
      {!invalid && !stale && !posts.length && <span>{say('Select a notice to preview it.', 'اختر إعلاناً للمعاينة.')}</span>}
    </div>
    <div className="dep-page">
      {list.map(({ file, url }, i) => {
        const message = caption(posts[i]);
        return <div className="notice-image" key={url}>
          <img src={url} alt={message} />
          <div className="sheet-tools">
            <button className="btn btn-primary btn-sm" onClick={() => copy(file)}>{say('Copy image', 'نسخ الصورة')}</button>
            <button className="btn btn-sm" onClick={() => copyText(message)}>{say('Copy caption', 'نسخ النص')}</button>
            <a className="btn btn-sm" href={url} download={file.name}>{say('Save PNG', 'حفظ الصورة')}</a>
          </div>
        </div>;
      })}
    </div>
  </div>;
}
