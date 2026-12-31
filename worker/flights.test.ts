import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flightLegs } from '../shared/flights.ts';
import type { Job } from '../shared/types.ts';
import { refreshFlights, statusTimes, timetable } from './flights.ts';

const today = '2026-12-30', key = 'departure|2026-12-31|BA|RJ 819';
const job = { section:'airport', key, date:today, flightTime:'04:55', groups:'office only', codes:'12345' } as Job;
const [leg] = flightLegs(job);
const schedule = `<meta itemprop='departureTime' content='2026-12-30T04:20:00+3:00'/>
<table id='ArrTbl'><tr><td>Thu, 31 Dec</td><td>RJ819</td><td>Baghdad (<a>BGW</a>)</td>
<td>Amman (AMM)</td><td>04:20 +03</td><td>06:00 +03</td></tr></table>`;
const live = `<h1>Royal Jordanian RJ819 Flight Status</h1><b class="a1_sn">Delayed</b>
<span class="a2_at">Departure</span>IATA: <a>BGW</a>
<span>Scheduled</span><b>04:20</b> 31 December 2026
<span>Estimated</span><b>05:10</b> 31 December 2026
<span class="a2_at">Arrival</span>IATA: <a>AMM</a>Scheduled <b>06:00</b> 31 December 2026`;

test('timetable requires the right flight, airport, local day, direction and half-day',()=>{
  assert.deepEqual(timetable(schedule,leg),{scheduled:'04:20'});
  for (const change of [{port:'NA'},{type:'arrival'},{flight:'RJ 818'},{flight:'RJ 819 EVE'},{date:today}]) {
    assert.equal(timetable(schedule,{...leg,...change}),undefined);
  }
  assert.equal(timetable(schedule.replace('2026','2025'),leg),undefined);
  assert.equal(timetable(schedule.replace('04:20 +03','28:20 +03'),leg),undefined);
  assert.equal(timetable(schedule.replace('06:00','00:30').replace('04:20 +03','23:10 +03').replace('AMM','NJF'),
    {...leg,date:'2027-01-01',port:'NA',type:'arrival'})?.scheduled,'00:30');
});

test('estimated and actual times stay tied to the dated local airport event',()=>{
  assert.equal(statusTimes(live,leg)?.estimate,'05:10');
  assert.equal(statusTimes(live,leg)?.status,'delayed');
  assert.equal(statusTimes(live.replace('Delayed','Cancelled'),leg)?.status,'cancelled');
  assert.equal(statusTimes(live.replace('Estimated','Actual').replace('05:10</b> 31 December 2026','00:10</b> 1 January 2027'),leg)?.day,'2027-01-01');
  assert.equal(statusTimes(live.replace('RJ819','RJ8190'),leg),undefined);
  assert.equal(statusTimes(live,{...leg,date:today}),undefined);
  assert.equal(statusTimes(live,{...leg,type:'arrival'}),undefined);
  assert.equal(statusTimes(live.replace('AMM','NJF'),{...leg,port:'NA',type:'arrival'})?.scheduled,'06:00');
});

test('joined leg matched independently, duplicate requests coalesced and failure never advances last match',async()=>{
  const calls: string[] = [], now = Date.parse(today);
  const get = async (url: RequestInfo | URL, init?: RequestInit) => {
    if (init?.redirect !== 'manual') throw new Error('Worker needs manual redirect handling');
    calls.push(String(url));
    return new Response(schedule,{headers:{'Content-Type':'text/html'}});
  };
  const joined = {...job,key:key.replace('RJ 819','MS 628'),flightTimes:['04:55','04:55'],daily:{joined:[key]}};
  const result = await refreshFlights([joined,job,{...job,cancelled:true}],today,now,{attempts:{},checks:{}},get);
  assert.deepEqual(calls.sort(),['https://www.planemapper.com/flights/MS628','https://www.planemapper.com/flights/RJ819']);
  assert.deepEqual(Object.keys(result.checks),[key]);
  assert.ok(flightLegs({...joined,checks:result.checks}).some(l=>l.changed));
  assert.deepEqual(result.selected?.[key], {time:'04:20'});
  const cached = await refreshFlights([job],today,now+60000,result,get);
  assert.equal(calls.length,2);
  const stale = await refreshFlights([job],today,now+31*60000,cached,async()=>{throw Error('offline')});
  assert.equal(stale.checks[key].checked,now);
  assert.equal(stale.checks[key].scheduled,'04:20');
  assert.deepEqual(stale.selected?.[key], {time:'04:20'});
  assert.equal(job.flightTime,'04:55');
});

test('only scheduled times drive planning, even when estimates and actuals change',async()=>{
  const day = '2026-12-31', now = Date.parse(day+'T00:00Z');
  const get = (html:string) => async () => new Response(html,{headers:{'Content-Type':'text/html'}});
  const bus = {...job,type:'departure' as const,time:'22:20'};
  const estimate = await refreshFlights([bus],day,now,{checks:{},attempts:{}},get(live));
  assert.deepEqual(estimate.selected?.[key],{time:'04:20'});
  assert.equal(estimate.checks[key].estimate,'05:10');
  const actual = await refreshFlights([bus],day,now+9*60000,estimate,get(live.replace('Estimated','Actual').replace('05:10','05:18')));
  assert.equal(actual.selected?.[key]?.time,'04:20');
  assert.equal(actual.checks[key].actual,'05:18');
  const cancelled = await refreshFlights([bus],day,now+9*60000,estimate,get(live.replace('Delayed','Cancelled')));
  assert.equal(cancelled.checks[key].status,'cancelled');
  assert.deepEqual(cancelled.selected,estimate.selected);
});

test('same-day backup supplies a dated estimate only if primary status is unavailable',async()=>{
  const day = '2026-12-31', now = Date.parse(day);
  const table = schedule.replace('<tr>', '<th>Estimated</th><tr>').replace('</tr>', '<td></td><td>05:55 +03</td><td>07:30 +03</td></tr>');
  const get = async () => new Response(table,{headers:{'Content-Type':'text/html'}});
  const miss = await refreshFlights([job],day,now,{attempts:{},checks:{}},get);
  assert.equal(miss.checks[key],undefined);
  const recovered = await refreshFlights([job],day,now+60000,miss,get);
  assert.equal(recovered.checks[key].estimate,'05:55');
  assert.equal(recovered.selected?.[key]?.time,'04:20');
  const status = await refreshFlights([job],day,now+10*60000,recovered,async u=>
    new Response(String(u).includes('flight-status') ? live : table,{headers:{'Content-Type':'text/html'}}));
  assert.equal(status.selected?.[key]?.time,'04:20');
  const offline = await refreshFlights([job],day,now+90*60000,
    { ...recovered, selected: { [key]: { time:'05:55' } } },async () => new Response('', {status:503}));
  assert.deepEqual(offline.selected?.[key],{time:'04:20'});
  assert.deepEqual(timetable(table.replace('05:55','23:55'),leg),{scheduled:'04:20'});
});

test('background queue is bounded, rotates and never looks up a placeholder',async()=>{
  const jobs = ['NA','G9 123','RJ 819','QR 444','MS 627','TK 803','FZ 221 MOR','FZ 221 EVE'].map(flight=>({...job,key:key.replace('RJ 819',flight)}));
  const calls: string[] = [];
  const get = async (url:RequestInfo|URL)=>{ calls.push(String(url)); return new Response('no data'); };
  const now = Date.parse(today), first = await refreshFlights(jobs,today,now,{attempts:{},checks:{}},get);
  assert.equal(calls.length,4);
  await refreshFlights(jobs,today,now+60000,first,get);
  assert.equal(calls.length,6);
  assert.equal(new Set(calls).size,6);
});
