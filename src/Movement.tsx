import type { Job, MovementTotal } from '../shared/types.ts';
import { dispatchPax } from '../shared/daily.ts';
import { useT } from './i18n.ts';

export function DispatchTotal({ total, jobs }: { total?: MovementTotal; jobs: Job[] }) {
  const { t } = useT();
  // The page and its Durable Object can briefly run different versions during rollout.
  const count = jobs.length ? dispatchPax(jobs) : total?.dispatch;
  return <><b>{count ?? '—'}</b> {t.dispatchPax}</>;
}

export function DispatchBreakdown({ total }: { total?: MovementTotal }) {
  const { lang } = useT();
  if (!total) return null;
  const ar = lang === 'ar';
  const { pax, safwan, dispatchedEarlier, dispatchedLater, earlierFlights, laterFlights, inbound, noTransport, cancelled } = total;
  const parts = [
    safwan && `${safwan} ${ar ? 'سفوان (نقل خارجي)' : 'Saffan (external)'}`,
    cancelled && `${cancelled} ${ar ? 'رحلات ملغاة' : 'on cancelled flights'}`,
    dispatchedEarlier && `${dispatchedEarlier} ${ar ? 'خرجوا في اليوم السابق' : 'dispatched the day before'}`,
    dispatchedLater && `${dispatchedLater} ${ar ? 'نقل في اليوم التالي' : 'moved to the next day'}`,
    earlierFlights && `${earlierFlights} ${ar ? 'من رحلات اليوم السابق' : 'from previous-day flights'}`,
    laterFlights && `${laterFlights} ${ar ? 'لرحلات اليوم التالي' : 'added for next-day flights'}`,
    inbound && `${inbound} ${ar ? 'من النجف' : 'from Najaf'}`,
    noTransport && `${noTransport} ${ar ? 'إلى النجف بدون نقل' : 'to Najaf without transport'}`,
  ].filter(Boolean);
  if (!parts.length && inbound == null) return null;
  return <p className="dispatch-breakdown" dir={ar ? 'rtl' : 'ltr'}>
    <strong>NKERP · {pax}</strong>
    {parts.map(part => <span key={part}> · {part}</span>)}
  </p>;
}
