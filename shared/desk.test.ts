import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountRows, whatsapp } from './accounts.ts';
import { airportRun } from './airport.ts';
import { buildJobs, DEFAULT_SETTINGS, lineView } from './barnamaj.ts';
import { assignLoads, canJoin, dailyJobs, dispatchPax, followDeparture, openTours, remainingSeats, seats } from './daily.ts';
import { faizCells, faizHeaders, faizTotal, validFaiz } from './faiz.ts';
import type { Allocation, TourRow } from './types.ts';

const date = '2026-12-17';
const tour: TourRow = { date, time:'12:00', port:'BA', flight:'IA 41', pax:50, code:'41', group:'A',
  office:'', ref:'', leader:'', tourId:41, transport:true };
function sample() {
  return buildJobs({arrival:[tour,{...tour,flight:'IA 42',code:'42',group:'B',pax:20},{...tour,port:'SF'}],
    departure:[tour,{...tour,port:'SF'}],transfer:[]}, {}, {}, [], date,date);
}
const [dep,a,b] = sample();
const bus: Allocation = {job:a.key,date,qty:1,vehicle:'bus',id:'a',driver:'ammar',price:null,
  program:'baghdadAirport',nida:true,autoLoad:true,createdAt:1,updatedAt:1};
const faiz: Allocation = {...bus,id:'b',vehicle:'coaster28',driver:'faiz',faiz:{car:'KRB',credit:3,balance:9,
  expenses:{cash:35000,night:10000,nida:2000,taxi:5000}}};

test('Daily excludes Safwan and keeps arrivals separate even with a legacy unbooked join',()=>{
  assert.equal(sample().length,3);
  assert.ok(!canJoin(dep,a));
  assert.ok(!canJoin(a,{...b,port:'NA'}));
  const jobs = dailyJobs(sample(),{[a.key]:{joined:[b.key]},[dep.key]:{pickup:'04:30'}});
  assert.equal(jobs.length,3);
  assert.ok(!canJoin(a,b));
  const legacy = dailyJobs(sample(),{[a.key]:{joined:[b.key]}},[bus]);
  assert.deepEqual([legacy[1].groups,legacy[1].codes,legacy[1].pax,legacy[1].flight],['A/B','41/42',70,'IA 41/IA 42']);
  assert.equal(lineView({...bus,job:dep.key},jobs[0],DEFAULT_SETTINGS).time,'04:30');
  assert.equal(dailyJobs(sample(),{[a.key]:{joined:[]}}).length,3);
});

test('overlapping saved departure joins count each tour once in either order',()=>{
  const departure = [2,3,5].map(pax => ({...tour,pax,flight:'IA '+pax,code:String(pax)}));
  const [first,second,third] = buildJobs({arrival:[],departure,transfer:[]},{},{},[],date,date);
  const fields = {[first.key]:{joined:[second.key,second.key]},[second.key]:{joined:[third.key]}};
  for (const jobs of [[first,second,third],[third,second,first]]) {
    const grouped = dailyJobs(jobs,fields);
    assert.equal(grouped.reduce((sum,j)=>sum+j.pax,0),10);
    assert.deepEqual(grouped.flatMap(j=>j.tours.map(t=>t.code)).sort(),['2','3','5']);
    const booked = dailyJobs(jobs,fields,[{...bus,job:first.key}]);
    assert.equal(booked.find(j=>j.key===first.key)?.pax,5);
  }
});

test('a cancelled flight needs nothing, leaves its set and comes back when undone',()=>{
  const departure = [2,3].map(pax => ({...tour,pax,flight:'IA '+pax,code:String(pax)}));
  const jobs = buildJobs({arrival:[],departure,transfer:[]},{},{},[],date,date), [first,second] = jobs;
  assert.deepEqual(dailyJobs(jobs,{}).map(j=>j.pax),[5]);
  for (const [gone,left] of [[first,second],[second,first]]) {
    const fields = {[first.key]:{joined:[second.key]},[gone.key]:{cancelled:true,...gone===first && {joined:[second.key]}}};
    const day = dailyJobs(jobs,fields), off = day.find(j=>j.cancelled)!;
    assert.deepEqual(day.map(j=>[j.key,j.pax]).sort(),[first,second].map(j=>[j.key,j.pax]).sort());
    assert.deepEqual([off.key,remainingSeats(off,[]),dispatchPax(day)],[gone.key,0,left.pax]);
  }
  const booked = dailyJobs(jobs,{[first.key]:{cancelled:true,joined:[]}},[{...bus,job:first.key}]);
  assert.ok(!booked.some(j=>j.cancelled),'a flight with vehicles stays in sight');
});

test('Najaf bookings that name their tours leave open only the people nobody carries',()=>{
  const job = {...a,type:'kn' as const,pax:60,tours:[{...tour,code:'1',pax:38},{...tour,code:'2',pax:22}]};
  const line = (codes:string[],split?:Record<string,number>) => ({...bus,job:job.key,pax:null,tours:codes,split});
  const both = [line(['1'],{1:21}),line(['1','2'],{1:17})];
  assert.equal(remainingSeats(job,both),0);
  assert.equal(lineView(both[1],job,DEFAULT_SETTINGS).pax,39);
  assert.deepEqual(openTours(job,both.slice(0,1))!.map(t=>[t.code,t.pax]),[['1',17],['2',22]]);
  assert.equal(remainingSeats({...job,pax:63,tours:[job.tours[0],{...job.tours[1],pax:25}]},[line(['1','2'])]),13,'before 29/12/2026 a bus took 50');
  assert.equal(remainingSeats({...job,date:'2026-12-29'},[line(['1','2'])]),15,'a sub-venue bus takes 45');
  assert.equal(openTours(job,[{...bus,job:job.key,tours:[]}]),undefined);
});

test('21 seats per Najaf coaster, partial loads and cancellations reopen a run',()=>{
  assert.equal(seats({...a,type:'kn'},'coaster'),21);
  assert.deepEqual(([['kn','2026-12-28'],['kn','2026-12-29'],['arrival','2026-12-30'],['arrival','2026-12-31']] as const).map(([type,date])=>{
    const saved = [{...bus,pax:50}];
    assignLoads({...a,type,date,pax:50},saved);
    return saved[0].pax;
  }),[50,45,50,45],'a sync never rewrites the loads of earlier days');
  const job = {...a,pax:70};
  const lines = [{...bus},{...faiz}];
  assignLoads(job,lines);
  assert.deepEqual(lines.map(l=>l.pax),[50,18]);
  assert.equal(remainingSeats(job,lines),2);
  lines.shift();
  assignLoads(job,lines);
  assert.equal(lines[0].pax,18);
  assert.equal(remainingSeats(job,lines),52);
});

test('booked vehicles move with a departure whose flight time moves it to another day',()=>{
  const early = {...tour,date:'2026-12-18',flight:'TK 803',time:'06:10'};
  const leaving = (time:string) => buildJobs({arrival:[],departure:[{...early,time}],transfer:[]},{},{},[],'2026-12-16','2026-12-18')[0];
  const before = leaving('06:10'), later = leaving('09:10');
  assert.deepEqual([before.date,before.time,later.date,later.time],['2026-12-17','23:10','2026-12-18','02:10']);
  const line = {...bus,job:before.key,date:before.date};
  const other = {...bus,id:'c'};
  const lines = [line,other];
  assert.equal(followDeparture(before,lines,'2026-12-16'),false,'nothing to move');
  assert.equal(followDeparture(later,lines,'2026-12-16'),true);
  assert.deepEqual(lines.map(l=>l.date),['2026-12-18',date],'only this departure\'s vehicles move');
  // the order goes out on the day they leave, and on no other
  assert.match(whatsapp('2026-12-18',[later],lines,DEFAULT_SETTINGS,'en'),/2:00 AM/);
  assert.doesNotMatch(whatsapp('2026-12-17',[later],[line],DEFAULT_SETTINGS,'en'),/Baghdad/);
  assert.equal(followDeparture(before,lines,'2026-12-18'),true,'back again while one of the days is still open');
  assert.equal(followDeparture(later,lines,'2026-12-19'),false,'accounts of days already worked stay put');
  assert.equal(line.date,'2026-12-17');
  assert.equal(followDeparture({...a,date:'2026-12-18'},[other],date),false,'arrivals and other jobs keep their day');
});

test('a pickup typed before midnight puts a departure worked out for after it on the evening before',()=>{
  const flight = (name:string,time:string) => ({...tour,date:'2026-12-31',flight:name,time});
  const raw = buildJobs({arrival:[],departure:[flight('RJ 819','06:20'),flight('TK 803','06:30')],transfer:[]},{},{},[],'2026-12-30','2026-12-31');
  const [rj,tk] = raw, apart = {[tk.key]:{joined:[]}};
  const on = (pickup:string) => dailyJobs(raw,{...apart,[rj.key]:{joined:[],pickup}}).find(j=>j.key===rj.key)!;
  assert.deepEqual([rj.date,rj.time],['2026-12-31','00:20']);
  assert.deepEqual(['','00:45','23:30'].map(p=>on(p).date),['2026-12-31','2026-12-31','2026-12-30']);
  assert.equal(airportRun(on('23:30'))!.spare,260); // 23:30 + 2.5 h, flight 06:20
  assert.ok(canJoin(on('23:30'),tk),'it can still travel with a flight ten minutes later');
  const line = {...bus,job:rj.key,date:rj.date};
  assert.equal(followDeparture(on('23:30'),[line],'2026-12-27'),true);
  assert.match(whatsapp('2026-12-30',[on('23:30')],[line],DEFAULT_SETTINGS,'en'),/11:30 PM/);
});

test('Faiz has zero hire and charges operating costs exactly once including Nida and taxi',()=>{
  const line = {...faiz,qty:2,price:100000};
  const v = lineView(line,a,DEFAULT_SETTINGS);
  assert.deepEqual([v.price,v.amount,v.nidaAmount],[0,0,0]);
  assert.equal(faizTotal(line.faiz),52000);
  assert.ok(!validFaiz({expenses:{night:-1}}));
  const cells = faizCells(line,v,'COASTER');
  assert.equal(cells.length,faizHeaders.length);
  assert.deepEqual(cells.slice(18),[5000,52000,3,9,'41']);
  const rows = accountRows([bus,line],sample(),DEFAULT_SETTINGS,date,date);
  assert.deepEqual(rows.map(r=>r.iqd),[280000,200000,52000]);
  assert.equal(rows[2].missingPrice,false);
  assert.equal(whatsapp(date,[],[{...line,job:'faiz|expense'}],DEFAULT_SETTINGS,'en'),'Nothing booked for this day yet.');
});
