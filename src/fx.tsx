/**
 * Small motion pieces. The patterns (number ticker, ripple, spotlight card, confetti) follow Magic UI
 * (github.com/magicuidesign/magicui, MIT); lists, drag and exits use Motion (github.com/motiondivision/motion, MIT).
 * Everything here is decoration on a value that is already readable without it, and is still under reduced motion.
 */
import { useState } from 'react';
import { useT } from './i18n.ts';
import { Icon } from './icons.tsx';
import { reduced } from './motion.ts';
import { cx, fmt } from './util.ts';

/** A number whose digits roll like an odometer. Digits are keyed from the right, so thousands stay thousands. */
export function Ticker({ value }: { value: number }) {
  const text = fmt(value);
  return <span className="ticker"><span className="sr-only">{text}</span>
    <span aria-hidden="true" dir="ltr">{[...text].map((c, i) => c === ',' || c === '-' ? <i key={i - text.length}>{c}</i> :
      <span className="tick" key={i - text.length}><b>{c}</b><span style={{ ['--d' as string]: c }}>{[...'0123456789'].map(d => <i key={d}>{d}</i>)}</span></span>)}</span>
  </span>;
}

/** The share of the day that is booked, drawn round its number. */
export function Ring({ part, of, children }: { part: number; of: number; children: React.ReactNode }) {
  return <span className="ring">
    <svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="28" /><circle cx="32" cy="32" r="28" pathLength={1} style={{ ['--p' as string]: of ? part / of : 1 }} /></svg>
    <b>{children}</b>
  </span>;
}

/** A tick that draws itself. */
export const Tick = ({ size = 24 }: { size?: number }) =>
  <svg className="tick-draw" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path pathLength={1} d="m5 12.5 4.5 4.5L19 7.5" /></svg>;

/** Copies text and says so only when it really was copied: the icon turns into a tick. */
export function CopyButton({ text, onDone, flash }: { text: string; onDone?: () => void; flash: (s: string, bad?: boolean) => void }) {
  const { t, lang } = useT();
  const [ok, setOk] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); }
    catch { flash(lang === 'ar' ? 'تعذّر النسخ. حدّد النص وانسخه.' : 'Could not copy. Select the text and copy it.', true); return; }
    setOk(true); setTimeout(() => setOk(false), 1600);
    flash(t.copied); onDone?.();
  };
  return <button type="button" className={cx('btn copy-btn', ok && 'ok')} onClick={copy}>
    {ok ? <Tick size={16} /> : <Icon name="copy" size={16} />} {ok ? t.copied : t.copy}</button>;
}

/** Gold and maroon petals from a point, once, when the whole day is booked. */
export function petals(from: Element) {
  if (reduced()) return;
  const r = from.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  for (let i = 0; i < 26; i++) {
    const el = document.createElement('i'), a = (i / 26) * Math.PI * 2, far = 70 + Math.random() * 130;
    el.className = 'petal';
    el.style.cssText = `left:${x}px;top:${y}px;background:${['#f6c76b', '#ffd99a', '#b8505c', '#f1cdd1'][i % 4]}`;
    document.body.append(el);
    el.animate([
      { transform: 'translate(-50%,-50%) scale(0.2)', opacity: 1 },
      { transform: `translate(${Math.cos(a) * far}px, ${Math.sin(a) * far}px) rotate(${200 + Math.random() * 300}deg) scale(1)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${Math.cos(a) * far * 1.15}px, ${Math.sin(a) * far + 120}px) rotate(${500 + Math.random() * 300}deg) scale(0.7)`, opacity: 0 },
    ], { duration: 1300 + Math.random() * 500, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }).finished.finally(() => el.remove());
  }
}

/** Two listeners for the whole app: a ripple where a control is pressed, and a light that follows the pointer over a card. */
export function pointerEffects() {
  if (reduced()) return;
  document.addEventListener('pointerdown', (e) => {
    const el = (e.target as Element).closest<HTMLElement>('.btn, .nav-item, .date, .chip, .rail-icon, .sync-card');
    if (!el || el.matches(':disabled')) return;
    const r = el.getBoundingClientRect(), size = 2 * Math.max(r.width, r.height);
    const dot = document.createElement('i');
    dot.className = 'ripple';
    dot.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
    const clip = document.createElement('i');
    clip.className = 'ripple-clip';
    clip.append(dot); el.append(clip);
    dot.animate([{ transform: 'scale(0)', opacity: 0.28 }, { transform: 'scale(1)', opacity: 0 }], { duration: 520, easing: 'ease-out' }).finished.finally(() => clip.remove());
  });
  document.addEventListener('pointermove', (e) => {
    const el = (e.target as Element).closest?.<HTMLElement>('.card-face');
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - r.left}px`); el.style.setProperty('--my', `${e.clientY - r.top}px`);
  }, { passive: true });
}
