import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountRows, whatsapp } from './accounts.ts';
import { buildJobs, DEFAULT_SETTINGS, lineView } from './barnamaj.ts';
import { assignLoads, canJoin, dailyJobs, remainingSeats, seats, transferPlan, transferLoads } from './daily.ts';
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

test('20 seats per Najaf coaster only, partial loads and cancellations reopen a run',()=>{
  assert.equal(seats({...a,type:'kn'},'coaster'),20);
  assert.equal(seats({...a,type:'atrafK'},'coaster'),21);
  const plan = transferPlan({...a,pax:41,tours:[{...tour,pax:12},{...tour,pax:29}]});
  assert.deepEqual(plan.map(x=>x.groups.map(g=>g.pax)),[[12,8],[20],[1]]);
  assert.deepEqual(transferLoads(41),[20,20,1]);
  assert.deepEqual(transferLoads(40),[20,20]);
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
