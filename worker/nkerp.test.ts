import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Nkerp, NkerpError, rowsFromList } from './nkerp.ts';

const date = '2026-11-01', at = date + 'T04:20:00';
const tour = { TourId: 1, TourReferenceNo: 'TEST/1', OfficeName: 'Example', NoOfPax: 4, Transport: false };
const arrival = { ...tour, ArrivalTimeWithTimeZone: at, SubVenue: 'KARBALA', ArrivalPort: 'Saffan' };
const departure = { ...tour, DepartureTimeWithTimeZone: at, SubVenue: 'KARBALA', DeparturePort: 'Najaf Airport' };
const transfer = { ...tour, ArrivalDepartureTime: at, SubVenueFrom: 'KARBALA', SubVenueTo: 'NAJAF' };

test('preserves distinct split rows, external passengers and Transport = No', () => {
  const rows = rowsFromList('arrival', date, [arrival, { ...arrival, NoOfPax: 2 }]).arrival!;
  assert.deepEqual(rows.map(t => [t.port, t.pax, t.transport]), [['SF', 4, false], ['SF', 2, false]]);
  assert.equal(rowsFromList('departure', date, [departure]).departure![0].time, '04:20');
  assert.equal(rowsFromList('transfer', date, [transfer]).transfer![0].transport, false);
  assert.deepEqual(rowsFromList('arrival', date, []), { arrival: [] });
});

test('a trip NKERP lists twice counts once', () => {
  const rows = rowsFromList('transfer', date, [transfer, { ...transfer, TourId: 2 }, { ...transfer }]).transfer!;
  assert.deepEqual(rows.map(t => [t.tourId, t.pax]), [[1, 4], [2, 4]]);
});

test('one invalid row rejects the list instead of silently changing its total', () => {
  for (const patch of [
    { TourId: 0 }, { OfficeName: ' ' }, { TourReferenceNo: null }, { Transport: 'false' },
    { NoOfPax: null }, { NoOfPax: -1 }, { NoOfPax: 1.5 }, { NoOfPax: 'x' },
    { PaxRequiredAcc: 2, PaxNotRequiredAcc: 1 }, { ArrivalPort: null }, { SubVenue: 'NAJAF' },
    { ArrivalTimeWithTimeZone: date + 'T25:20' }, { ArrivalTimeWithTimeZone: '2026-11-02T04:20' },
  ]) assert.throws(() => rowsFromList('arrival', date, [arrival, { ...arrival, ...patch }]), NkerpError);
  assert.throws(() => rowsFromList('departure', date, [{ ...departure, DepartureTimeWithTimeZone: null }]), NkerpError);
  assert.throws(() => rowsFromList('transfer', date, [{ ...transfer, SubVenueTo: 'KARBALA' }]), NkerpError);
  assert.throws(() => rowsFromList('transfer', date, [{ ...transfer, ArrivalDepartureTime: null, DepartureTime: at }]), NkerpError);
});

test('accepts unset pagination counters, rejects partial lists and signs in once more on 403', async t => {
  const client = new Nkerp(() => ({ id: 'test', password: 'test' }));
  let logins = 0, denied = true;
  const reply = { ReturnStatus: true, arrivalRequest: [arrival], TotalPages: 0, TotalRows: 0 };
  let body = {};
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/Login')) {
      logins++;
      return Response.json({ ReturnStatus: true, IsAuthenicated: true, Role: '73', UserId: 1 });
    }
    if (url.includes('GetSectionIdByGroupId')) return Response.json({});
    if (denied) { denied = false; return new Response(null, { status: 403 }); }
    return Response.json({ ...reply, ...body });
  });
  assert.deepEqual(await client.list('arrival', date), [arrival]);
  assert.equal(logins, 2);
  body = { ReturnMessage: ['Access Denied'] };
  await assert.rejects(client.list('arrival', date), NkerpError);
  assert.equal(logins, 3);
  for (const patch of [{ TotalRows: 2 }, { TotalPages: 2 }, { arrivalRequest: Array(500).fill(arrival) }, { arrivalRequest: null }]) {
    body = patch;
    await assert.rejects(client.list('arrival', date), NkerpError);
  }
});

test('parallel lists share one retry after a login 500 and discard failed cookies', async t => {
  const client = new Nkerp(() => ({ id: 'test', password: 'test' }));
  let logins = 0;
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/Login')) {
      if (++logins === 1) return new Response(null, { status: 500, headers: { 'Set-Cookie': 'sid=bad' } });
      assert.equal(new Headers(init.headers).has('Cookie'), false);
      return Response.json({ ReturnStatus: true, IsAuthenicated: true, Role: '73', UserId: 1 });
    }
    if (url.includes('GetSectionIdByGroupId')) return Response.json({});
    return Response.json({ ReturnStatus: true, arrivalRequest: [arrival], departureRequest: [departure] });
  });
  assert.deepEqual(await Promise.all([client.list('arrival', date), client.list('departure', date)]), [[arrival], [departure]]);
  assert.equal(logins, 2);
});

test('a persistent login error surfaces after one retry and a 401 is never retried', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  for (const status of [500, 401]) {
    const client = new Nkerp(() => ({ id: 'test', password: 'test' }));
    let response = status;
    const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: response }));
    const message = `NKERP HTTP ${status} on api/accounts/Login`;
    await assert.rejects(client.list('arrival', date), { message });
    await assert.rejects(client.list('transfer', date), { message });
    assert.equal(fetch.mock.callCount(), status === 500 ? 2 : 1);
    now += 60_000;
    response = 403;
    await assert.rejects(client.list('arrival', date), /HTTP 403/);
    fetch.mock.restore();
  }
});
