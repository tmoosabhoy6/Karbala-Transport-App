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

test('one invalid or duplicate row rejects the list instead of silently changing its total', () => {
  for (const patch of [
    {}, { TourId: 0 }, { OfficeName: ' ' }, { TourReferenceNo: null }, { Transport: 'false' },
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
