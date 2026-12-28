import { InlineField } from './InlineField.tsx';
import { Signatures } from './Signatures.tsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { sheetDate, voucheredHires } from '../shared/accounts.ts';
import { addDays } from '../shared/barnamaj.ts';
import type { AccountRow, BoardState } from '../shared/types.ts';
import { api, type RangeData } from './api.ts';
import logo from './assets/logo.png';
import { useT } from './i18n.ts';
import { Ticker } from './fx.tsx';
import { Icon } from './icons.tsx';
import { Band } from './Panels.tsx';
import { cx, dayMonth, fmt, weekday } from './util.ts';

export function Accounts({ board, flash, voucherFrom, voucherTo }: {
  board: BoardState; flash: (s: string, bad?: boolean) => void; voucherFrom?: string; voucherTo?: string;
}) {
  const { t, lang } = useT();
  const [from, setFrom] = useState(() => voucherFrom ?? addDays(board.today, -6));
  const [to, setTo] = useState(voucherTo ?? voucherFrom ?? board.today);
  const [data, setData] = useState<RangeData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const request = useRef(0);
  useEffect(() => {
    const id = ++request.current;
    if (!from || !to || from > to) { setLoading(false); return; }
    setLoading(true);
    api.range(from, to).then(next => {
      if (id === request.current) { setData(next); setErr(null); }
    }).catch(e => { if (id === request.current) setErr(e.message); })
      .finally(() => { if (id === request.current) setLoading(false); });
  }, [from, to, board.allocations]);

  const setVoucher = async (ids: string[], v: string) => {
    const id = ++request.current;
    setLoading(true);
    try {
      const next = await api.voucher(ids, v, from, to);
      if (request.current === id) { setData(next); setErr(null); }
      flash(t.saved);
      return true;
    } catch (e) { flash(t.errorSave + (e as Error).message, true); return false; }
    finally { if (request.current === id) setLoading(false); }
  };

  const [scope,setScope] = useState(voucherFrom ? 'voucher' : 'all');
  const rows = useMemo(() => {
    if (!data || data.from !== from || data.to !== to || err) return [];
    if (scope === 'voucher') return voucheredHires(data.rows);
    return data.rows.filter(r => scope === 'all' || Boolean(r.faiz) === (scope === 'faiz'));
  }, [data,from,to,err,scope]);
  const labels = {all:t.accountsTitle,faiz:t.tabs.faiz,hire:lang==='ar'?'السيارات المؤجرة':'Hired vehicles',
    voucher:lang==='ar'?'حسابات الوصولات':'Vouchered hires'};
  const voucherView = scope === 'voucher';
  const help = voucherView ? (lang === 'ar' ? 'تظهر فقط أجور النقل التي لها رقم وصل. تبقى الحجوزات المستبعدة في البرنامج اليومي.'
    : 'Only hired charges with a voucher number are included. Excluded bookings stay on the day plan.') : t.accountsHelp;
  const byDay = useMemo(() => {
    const m = new Map<string, AccountRow[]>();
    for (const r of rows) (m.get(r.date) ?? m.set(r.date, []).get(r.date)!).push(r);
    return m;
  }, [rows]);
  const total = rows.reduce((s, r) => s + r.iqd, 0);
  const missing = rows.filter((r) => r.missingPrice).length;

  const vouchered = rows.filter((r) => r.voucher).length;
  const days = [...byDay].map(([d, list]) => ({ d, sum: list.reduce((s, r) => s + r.iqd, 0), n: list.length }));
  const maxDay = Math.max(1, ...days.map((x) => x.sum));
  const byVehicle = useMemo(() => {
    const m = new Map<string, { qty: number; iqd: number }>();
    for (const r of rows) { if (r.nida) continue; const x = m.get(r.vehicle) ?? { qty: 0, iqd: 0 }; x.qty += r.qty; x.iqd += r.iqd; m.set(r.vehicle, x); }
    return [...m].sort((x, y) => y[1].iqd - x[1].iqd);
  }, [rows]);
  const nida = rows.filter((r) => r.nida).reduce((s, r) => s + r.iqd, 0);
  const usd = rows.reduce((s, r) => s + (r.usd ?? 0), 0);
  const vouchers = new Map<string, {date: string; voucher: string; hire: number; nida: number; usd: number}>();
  if (voucherView) for (const r of rows) {
    const key = r.date + '|' + r.voucher;
    const item = vouchers.get(key) ?? { date: r.date, voucher: r.voucher, hire: 0, nida: 0, usd: 0 };
    item[r.nida ? 'nida' : 'hire'] += r.iqd;
    item.usd += r.usd ?? 0;
    vouchers.set(key, item);
  }
  const cover = vouchers.size > 1;

  return (
    <div className="accounts">
      <header className="hero acc-hero no-print">
        <div className="hero-top">
          <div className="hero-date">
            <h1>{t.accountsTitle}</h1>
            <span className="hero-rel">{sheetDate(from)} — {sheetDate(to)}</span>
          </div>
          <dl className="hero-stats">
            <div><dt>{t.rows}</dt><dd><Ticker value={rows.length} /></dd></div>
            <div><dt>{t.voucherPh}</dt><dd>{vouchered}/{rows.length}</dd></div>
            <div className="iqd"><dt>{t.grandTotal}</dt><dd><Ticker value={total} /></dd></div>
          </dl>
          <div className="acc-tools">
            <label className="field"><span>{t.vehicle}</span><select value={scope} onChange={e=>setScope(e.target.value)}>
              {Object.entries(labels).map(([k,v])=><option key={k} value={k}>{k !== 'all' ? v : lang === 'ar' ? 'كل المركبات' : 'All vehicles'}</option>)}
            </select></label>
            <label className="field"><span>{t.from}</span><input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
            <label className="field"><span>{t.to}</span><input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
            <button type="button" className="btn btn-light" onClick={() => window.print()} disabled={loading || !rows.length}><Icon name="print" size={17} /> {t.print}</button>
          </div>
        </div>
        <Band dark height={18} drift className="hero-band" />
      </header>

      <div className="work acc-work">
        <div className="board-wrap acc-main">
          {err && <div className="notice bad no-print"><Icon name="alert" /> {err}</div>}
          {missing > 0 && <div className="notice warn no-print"><Icon name="alert" /> {t.missingPrices(missing)}</div>}
          <div className="print-area">
            <div className="print-head print-only">
              <img src={logo} alt="" />
              <div>
                <b>Karbala Transport · {labels[scope as keyof typeof labels]}</b>
                <span>{sheetDate(from)}{from !== to && ' — ' + sheetDate(to)}</span>
              </div>
            </div>
            <Band className="band-thin print-only" height={14} />

            {cover && <section className="print-only voucher-summary" dir="ltr">
              <table className="ledger">
                <thead><tr><th>DATE</th><th>VOUCHER NO.</th><th>HIRE &amp; FEES</th><th>NIDA</th><th>TOTAL IQD</th>{usd > 0 && <th>USD</th>}</tr></thead>
                <tbody>{[...vouchers].map(([key, v]) => <tr key={key}>
                  <td className="c">{sheetDate(v.date)}</td><td className="c strong">{v.voucher}</td>
                  <td className="num">{fmt(v.hire)}</td><td className="num">{fmt(v.nida)}</td>
                  <td className="num strong">{fmt(v.hire + v.nida)}</td>{usd > 0 && <td className="num">{fmt(v.usd)}</td>}
                </tr>)}</tbody>
                <tfoot><tr><td colSpan={2} className="r">{t.grandTotal}</td><td className="num">{fmt(total-nida)}</td>
                  <td className="num">{fmt(nida)}</td><td className="num total">{fmt(total)}</td>{usd > 0 && <td className="num">{fmt(usd)}</td>}</tr></tfoot>
              </table>
              {rows.filter(r => r.review).map(r => <p key={r.id}><b>Voucher {r.voucher} · Line {r.voucherLine} · {fmt(r.iqd)} IQD</b> · {r.review}</p>)}
              <Signatures/>
            </section>}

            {loading && !rows.length ? <div className="skeleton"><div className="sk sk-row" /><div className="sk sk-row" /><div className="sk sk-row" /></div> : !rows.length ? (
              <div className="acc-empty">
                <img src={logo} alt="" />
                <div><h2>{t.noRows}</h2><p>{help}</p></div>
              </div>
            ) : (
              <div className="table-scroll">
                <table className="ledger" dir="ltr">
                  <thead>
                    <tr>
                      <th className="print-only">DATE</th><th>GROUP</th><th>TOUR ID</th><th>ROUTE</th><th>VEHICLE</th><th>PAX</th><th>QTY</th>
                      <th>PRICE</th><th className="print-only">AMOUNT</th><th className="print-only">NIDA</th><th>VOUCHER NO.</th>
                      {voucherView && <th className="print-only">LINE</th>}<th>IQD</th><th>USD</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...byDay].map(([d, list]) => (
                      <DayRows key={d} date={d} rows={list} showLines={voucherView} onVoucher={setVoucher} dayLabel={`${weekday(d, lang, 'long')} ${dayMonth(d, lang, 'long')}`} />
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={voucherView ? 12 : 11} className="r print-only">{t.grandTotal} · {rows.length} {t.rows}</td><td colSpan={8} className="r no-print">{t.grandTotal} · {rows.length} {t.rows}</td>
                      <td className="num total">{fmt(total)}</td><td className="num total">{usd ? fmt(usd) : ''}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
            {voucherView && !cover && rows.filter(r => r.review).map(r => <p key={r.id} className="print-only" dir="ltr"><b>Line {r.voucherLine} · {fmt(r.iqd)} IQD</b> · {r.review}</p>)}
            <Signatures/>
          </div>
        </div>
        <aside className="inspector acc-side no-print">
          <div className="insp-panel">
            <div className="summary">
              <div className="sum-sec">
                <h3>{t.byDay}</h3>
                {days.length === 0 && <p className="dim small">{t.noRows}</p>}
                {days.map((x, i) => (
                  <div key={x.d} className="bar-row" style={{ ['--i' as string]: i, ['--w' as string]: x.sum / maxDay }}>
                    <span>{weekday(x.d, lang)} {dayMonth(x.d, lang)}</span>
                    <i aria-hidden="true"><em /></i>
                    <b>{fmt(x.sum)}</b>
                  </div>
                ))}
              </div>
              {byVehicle.length > 0 && (
                <div className="sum-sec">
                  <h3>{t.vehicle}</h3>
                  {byVehicle.map(([v, x]) => <div key={v} className="sum-row static"><b>{v}</b><span>× {x.qty}</span><i className="money-i">{fmt(x.iqd)}</i></div>)}
                  {nida > 0 && <div className="sum-row static"><b>NIDA</b><span /><i className="money-i">{fmt(nida)}</i></div>}
                  {usd > 0 && <div className="sum-row static wide-b"><b>ZIYARAT AL-AMIR</b><span /><i className="money-i">${fmt(usd)}</i></div>}
                </div>
              )}
              <p className="help">{help}</p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function DayRows({ date, rows, showLines, onVoucher, dayLabel }: { date: string; rows: AccountRow[]; showLines: boolean; onVoucher: (ids: string[], v: string) => Promise<boolean>; dayLabel: string }) {
  const { t } = useT();
  const [all, setAll] = useState('');
  // a voucher typed on a line is never replaced by the one for the whole day
  const blank = rows.filter((r) => !r.voucher).map((r) => r.id);
  const sub = rows.reduce((s, r) => s + r.iqd, 0);
  return (
    <>
      <tr className="day-row no-print">
        <td colSpan={10}>
          <span className="day-label">{dayLabel}</span>
          <form className="day-voucher" onSubmit={async e => { e.preventDefault(); if (all.trim() && await onVoucher(blank, all.trim())) setAll(v => v === all ? '' : v); }}>
            <input value={all} onChange={(e) => setAll(e.target.value)} placeholder={t.voucherAll} aria-label={t.voucherAll} disabled={!blank.length} />
            <button type="submit" className="btn btn-sm" disabled={!all.trim() || !blank.length}>{t.apply}{blank.length > 0 && ` · ${blank.length}`}</button>
          </form>
          <span className="day-sub">{fmt(sub)} IQD</span>
        </td>
      </tr>
      {rows.map((r) => (
        <tr key={r.id} className={cx(r.nida && 'nida-row', r.missingPrice && 'missing')}>
          <td className="nowrap print-only">{sheetDate(date)}</td>
          <td className="grp">{r.group}</td>
          <td className="ids">{r.tourIds.split('/').join('/\u200b')}</td>
          <td className="c">{r.route}</td>
          <td className="c">{r.vehicle}</td>
          <td className="num">{r.pax ?? ''}</td>
          <td className="num">{r.qty}</td>
          <td className="num">{r.price != null ? fmt(r.price) : r.nida ? '' : <em className="warn">{t.priceMissing}</em>}</td>
          <td className="num print-only">{fmt(r.amount)}</td>
          <td className="c print-only">{r.nidaText}</td>
          <td className="c voucher"><InlineField className="no-print" value={r.voucher} placeholder={t.voucherPh} aria-label={t.voucherPh}
            maxLength={40} save={v => onVoucher([r.id], v)} /><span className="print-only">{r.voucher}</span></td>
          {showLines && <td className="c print-only">{r.voucherLine}</td>}
          <td className="num strong">{r.usd ? '' : fmt(r.iqd)}</td>
          <td className="num strong">{r.usd ? fmt(r.usd) : ''}</td>
        </tr>
      ))}
    </>
  );
}
