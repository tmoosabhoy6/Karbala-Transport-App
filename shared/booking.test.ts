import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountRows, orderChanges, whatsapp } from './accounts.ts';
import { buildJobs, DEFAULT_SETTINGS, lineView } from './barnamaj.ts';
import { canSplit, reviewKey, splitTours, suggested, suggestions } from './booking.ts';
import { firstPickup, remainingSeats } from './daily.ts';
import { departureCards } from './departures.ts';
import { followUp } from './followup.ts';
import { canMuraja } from './subvenue.ts';
import type { BoardState, Job, TourRow } from './types.ts';

const day='2026-12-31', s=DEFAULT_SETTINGS;
const row=(code:string,group:string,pax:number):TourRow=>({ code,group,pax,flight:'G9 374',time:'14:45',port:'NA',
  date:day,transport:true,ref:code,office:'',tourId:1,leader:'' });
const [j]=buildJobs({arrival:[],transfer:[],departure:[row('1','A',14),row('2','A',9),row('3','B',2)]},{},{},[],day,day);
const board={jobs:[j],today:day,now:Date.parse(day),allocations:[],settings:s} as unknown as BoardState;

test('booking preview uses the ordinary fleet, excludes conflicts, skips booked trips and catches stale previews',()=>{
  const [r]=suggestions(board,day);
  const [bus]=r.lines;
  assert.equal(r.reason,undefined);
  assert.equal(bus.vehicle,'bus');
  assert.equal(bus.noReturn,true);
  assert.equal(r.amount,220000);
  assert.equal(suggestions({...board,allocations:[bus]},day).length,0);
  assert.equal(suggestions({...board,allocations:[suggested(j,'taxi',1)]},day)[0].reason,'partial');
  assert.equal(suggestions({...board,jobs:[{...j,cancelled:true}]},day).length,0);
  assert.equal(suggestions({...board,jobs:[{...j,needsTime:true}]},day)[0].reason,'check');
  assert.equal(suggestions({...board,jobs:[{...j,checks:{[j.key]:{scheduled:'15:05',checked:1,source:'test'}}}]},day)[0].reason,'check');
  assert.equal(suggestions({...board,now:Date.parse(day+'T14:00Z')},day)[0].reason,'past');
  assert.notEqual(r.review,reviewKey(j,[bus],s));
  assert.notEqual(r.review,reviewKey({...j,pax:30},[],s));
  assert.notEqual(r.review,reviewKey(j,[],{...s,prices:{...s.prices,najafDrop:{bus:270}}}));
});

test('a ziyarat bus and a taxi stay separate in the order, images, accounts and completion list',()=>{
  const [a,b]=splitTours(j,{3:2})!;
  const taxi={...suggested(j,'taxi',1),autoLoad:false,id:'taxi',time:'10:30',tours:a.tours};
  const bus={...suggested(j,'bus',1),autoLoad:false,id:'bus',time:'07:00',amir:true,tours:b.tours};
  const all=[taxi,bus];
  assert.ok(canSplit(j,all));
  assert.ok(!canSplit(j,[{...bus,voucher:'paid'},taxi]));
  assert.equal(remainingSeats(j,[bus]),2);
  assert.equal(remainingSeats(j,all),0);
  assert.equal(firstPickup(j,all),'07:00');
  assert.equal(lineView(bus,j,s).amirAmount,20);
  assert.equal(lineView(taxi,j,s).amirAmount,0);
  assert.deepEqual(departureCards(day,[j],all,s,day).cards.map(c=>[c.time,c.groups]),[['7:00 AM',[['A',23]]],['10:30 AM',[['B',2]]]]);
  const booked = {...j,daily:{completedPickups:[day+'T07:00']}};
  assert.deepEqual(followUp({...board,jobs:[booked],allocations:all},day).rows.map(r=>[r.time,r.done]),[['10:30',false],['07:00',true]]);
  assert.match(whatsapp(day,[j],all,s,'ar'),/7:00.*زيارة الامير/);
  assert.match(whatsapp(day,[j],all,s,'en',undefined,true),/10:30 AM/);
});

test('split passengers conserve the manifest and reopen exactly when one vehicle is removed',()=>{
  const parts=splitTours(j,{1:4})!;
  const lines=parts.map((p,i)=>({...suggested(j,'bus',1),id:String(i),tours:p.tours,split:p.split,autoLoad:false}));
  assert.deepEqual(lines.map(a=>lineView(a,j,s).pax),[4,21]);
  assert.equal(remainingSeats(j,[lines[1]]),4);
  const image=departureCards(day,[j],lines,s,day);
  assert.equal(image.cards.flatMap(c=>c.groups).reduce((n,g)=>n+g[1],0),25);
  assert.equal(image.left.length,0);
  for (const n of [-1,0,1.5,15]) assert.equal(splitTours(j,{1:n}),undefined);
});

test('a hired Najaf return never falls back to a one-way price and the message uses مرجع once',()=>{
  const kn={...j,key:'kn|'+day,section:'subvenue',type:'kn',route:'K-N',program:'najafCity'} as Job;
  const line={...suggested(kn,'coaster',1),program:'najafCityReturn' as const};
  assert.ok(canMuraja('ammar','coaster28'));
  assert.ok(!canMuraja('faiz','coaster'));
  assert.ok(!canMuraja('ammar','bus'));
  const [hire]=accountRows([line],[kn],s,day,day);
  assert.equal(hire.route,'K-N-K');
  assert.equal(hire.missingPrice,true);
  assert.equal(lineView({...line,price:123000},kn,s).amount,123000);
  for(const note of ['', 'مرجع']) assert.equal(whatsapp(day,[kn],[{...line,note}],s,'ar').match(/مرجع/g)?.length,1);
  assert.deepEqual(orderChanges('Bus','Nothing booked for this day yet.'),{added:[],removed:['Bus']});
});
