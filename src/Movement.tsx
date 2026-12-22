import type { MovementTotal } from '../shared/types.ts';
import { useT } from './i18n.ts';

export function DispatchTotal({ total }: { total?: MovementTotal }) {
  const { t } = useT();
  return <><b>{total?.dispatch ?? '—'}</b> {t.dispatchPax}</>;
}

export function DispatchBreakdown({ total }: { total?: MovementTotal }) {
  const { lang } = useT();
  if (!total) return null;
  const ar = lang === 'ar';
  const { pax, safwan, dispatchedEarlier, laterFlights, inbound, noTransport } = total;
  const parts = [
    safwan && `${safwan} ${ar ? 'سفوان (نقل خارجي)' : 'Saffan (external)'}`,
    dispatchedEarlier && `${dispatchedEarlier} ${ar ? 'خرجوا في اليوم السابق' : 'dispatched the day before'}`,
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
