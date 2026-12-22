import type { MovementTotal } from '../shared/types.ts';
import { useT } from './i18n.ts';

export function SourceTotal({ total }: { total?: MovementTotal }) {
  const { t } = useT();
  return <><b>{total?.pax ?? '—'}</b> {t.pax} · NKERP</>;
}

export function DispatchBreakdown({ total }: { total?: MovementTotal }) {
  const { lang, t } = useT();
  if (!total) return null;
  const ar = lang === 'ar';
  const { dispatch, safwan, dispatchedEarlier, laterFlights, inbound, noTransport } = total;
  const parts = [
    safwan && `${safwan} ${ar ? 'سفوان (نقل خارجي)' : 'Safwan (external)'}`,
    dispatchedEarlier && `${dispatchedEarlier} ${ar ? 'خرجوا في اليوم السابق' : 'dispatched the day before'}`,
    laterFlights && `${ar ? 'منهم' : 'including'} ${laterFlights} ${ar ? 'لرحلات اليوم التالي' : 'for next-day flights'}`,
    inbound && `${inbound} ${ar ? 'من النجف' : 'from Najaf'}`,
    noTransport && `${noTransport} ${ar ? 'إلى النجف بدون نقل' : 'to Najaf without transport'}`,
  ].filter(Boolean);
  if (!parts.length && inbound == null) return null;
  return <p className="dispatch-breakdown" dir={ar ? 'rtl' : 'ltr'}>
    <strong>{dispatch} {inbound == null ? (ar ? t.dispatchPax : 'for dispatch') : t.kn}</strong>
    {parts.map(part => <span key={part}> · {part}</span>)}
  </p>;
}
