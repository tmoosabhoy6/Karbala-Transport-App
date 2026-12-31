import { test } from 'node:test';
import assert from 'node:assert/strict';
import { airportPlan, fleet, returnQuantities } from './airport.ts';
import { accountRows, returnTag, whatsapp } from './accounts.ts';
import { buildJobs, DEFAULT_SETTINGS, lineView } from './barnamaj.ts';
import { LUGGAGE, VEHICLES } from './catalog.ts';
import { dailyJobs, remainingSeats, seats } from './daily.ts';
import { seatsOf } from './najaf.ts';
import { departureCards } from './departures.ts';
import { followUp } from './followup.ts';
import { flightList, pinFlights } from './flights.ts';
import type { Allocation, Job, TourRow } from './types.ts';

const day = '2026-12-17', next = '2026-12-18';
const row = (flight:string, time:string, pax=7, port:TourRow['port']='NA', date=day):TourRow =>
  ({flight,time,pax,port,date,group:flight,code:flight,office:'',ref:'',leader:'',tourId:1,transport:true});
const jobs = (departure:TourRow[],arrival:TourRow[]=[]) =>
  buildJobs({arrival,departure,transfer:[]},{},{},[],day,next);
const book = (j:Job, qty=1):Allocation => ({id:j.key,job:j.key,date:j.date,driver:'ammar',vehicle:j.vehicle,
  program:j.program,qty,price:null,nida:false,createdAt:1,updatedAt:1});

test('earliest flight anchors an inclusive 30-minute window by airport across midnight',()=>{
  const raw = jobs([row('C','05:11',4,'NA',next),row('B','05:10',2,'NA',next),
    row('A','04:40',3,'NA',next),row('D','06:40',2,'BA',next)]);
  const grouped = dailyJobs(raw,{});
  assert.equal(grouped.length,3);
  const first = grouped.find(j=>j.flight==='A/B')!;
  assert.deepEqual([first.date,first.time,first.pax,first.codes,first.vehicle],[day,'23:40',5,'A/B','staria']);
  assert.deepEqual(first.flightTimes,['04:40','05:10']);
  assert.equal(first.tours.length,2);
  assert.equal(dailyJobs(raw,{[first.key]:{joined:[]} }).some(j=>j.flight==='A'),true);
  assert.equal(dailyJobs(raw,{[first.key]:first.daily!},[book(first)]).find(j=>j.key===first.key)?.pax,5);
  assert.equal(dailyJobs(raw,{},[book(first)]).find(j=>j.key===first.key)?.pax,3);
});

test('unresolved times and unknown airports do not produce joins or returns',()=>{
  const raw = jobs([row('X','10:00'),row('X','10:10'),row('Y','10:05'),
    row('A','10:00',3,'OT'),row('B','10:05',2,'OT')],[row('C','10:05',3,'OT')]);
  assert.equal(dailyJobs(raw,{}).length,5);
  assert.equal(airportPlan(raw,[]).pairs.length,0);
});

test('a correction before booking leads the shared departure and keeps typed pickups',()=>{
  const d = '2026-12-31', prev = '2026-12-30';
  const a = 'departure|'+d+'|BA|MS 628', b = 'departure|'+d+'|BA|RJ 819';
  const lists = {arrival:[], departure:[row('MS 628','06:10',5,'BA',d),row('RJ 819','06:20',2,'BA',d)],transfer:[]};
  const raw = buildJobs(lists,{},{[b]:'06:25'},[],prev,d,prev,{[b]:{time:'04:20'}});
  const line = book(raw.find(j=>j.key===a)!);
  const [j] = dailyJobs(raw,{[a]:{joined:[b]}},[line]);
  assert.deepEqual([j.key,j.date,j.time,j.flightTimes,j.pax],[a,prev,'22:20',['06:10','04:20'],7]);
  assert.equal(lineView(line,j,DEFAULT_SETTINGS).time,'22:20');
  assert.equal(lineView({...line,time:'19:00'},j,DEFAULT_SETTINGS).time,'19:00');
  const matched = {...j,checks:{[b]:{scheduled:'04:20',desk:'06:25',checked:1,source:'test'}}};
  for (const date of [prev,d]) {
    const {legs, alerts} = flightList([matched],date,date);
    assert.deepEqual(legs.map(l=>l.key),[a,b]);
    assert.deepEqual(alerts.map(l=>l.key),[b]);
    assert.equal(alerts[0].review,true);
  }
});

test('luggage is limited to arrivals and departures and fleet covers each threshold',()=>{
  const raw = jobs([row('X','10:00')],[row('Y','10:00')]);
  for (const j of raw) {
    assert.deepEqual(VEHICLES.map(v=>seats({...j,date:'2026-12-31'},v.id)),[50,45,18,9,7,5,4,4,3,3]);
    assert.deepEqual(VEHICLES.map(v=>seats({...j,date:'2026-12-30'},v.id)),[55,50,18,9,7,5,4,4,3,3],'worked days keep their loads');
  }
  assert.deepEqual(VEHICLES.map(v=>seats({...raw[0],type:'atrafK'},v.id)),VEHICLES.map(v=>v.seats));
  assert.deepEqual([3,4,5,7,9,18,19,45].map(n=>fleet(n)[0].vehicle),
    ['tucson','carnival','staria','hiace','coaster','coaster28','bus','bus']);
  assert.deepEqual(fleet(97),[{vehicle:'bus',qty:2},{vehicle:'hiace',qty:1}]);
  assert.deepEqual(fleet(90),[{vehicle:'bus',qty:2}]);
});

test('a 55-seat bus takes 50, is priced for Baghdad airport like Tahoe, and is never suggested',()=>{
  const [job] = jobs([],[row('G9 368','10:15',52,'BA')]);
  const line = {...book(job),vehicle:'bus55' as const};
  const open = (date: string) => (['bus','bus55'] as const).map(vehicle=>remainingSeats({...job,date},[{...line,vehicle}]));
  assert.deepEqual([open('2026-12-31'),open('2026-12-30')],[[7,2],[2,0]]);
  assert.match(whatsapp(day,[job],[line],DEFAULT_SETTINGS,'ar'),/^راكب ٥٥ استلام من مطار بغداد الساعة 10:00 صباحا$/m);
  const view = lineView(line,job,DEFAULT_SETTINGS);
  assert.deepEqual([view.price,view.amount],[280000,280000]);
  assert.equal(lineView({...line,nida:true},job,DEFAULT_SETTINGS).nidaAmount,200000);
  assert.equal(lineView({...line,vehicle:'tahoe'},job,DEFAULT_SETTINGS).price,155000);
  assert.equal(lineView({...line,program:'najafDrop'},job,DEFAULT_SETTINGS).price,null,'other routes are still typed');
  assert.equal(job.vehicle,'bus');
  assert.equal(seatsOf('#BUS 55-1'),55);
  assert.equal(seatsOf('#BUS-1'),45);
});

test('desk choices for small parties and mixed fleets still cover full luggage',()=>{
  assert.deepEqual([1,2,3,4,5,6,7].map(n=>fleet(n)[0].vehicle),
    ['taxi','taxi','tucson','carnival','staria','hiace','hiace']);
  assert.deepEqual(fleet(53),[{vehicle:'bus',qty:1},{vehicle:'coaster',qty:1}]);
  for (const n of [55,58,63]) assert.deepEqual(fleet(n),[{vehicle:'bus',qty:2}]);
  for (let n=0;n<=250;n++) {
    assert.ok(fleet(n).reduce((sum,l)=>sum+l.qty*LUGGAGE[l.vehicle],0)>=n);
  }
});

test('a possible return never changes either fleet, even with one leg booked',()=>{
  for (const [d,a] of [[2,41],[41,2],[9,4],[4,9],[2,2]]) {
    const raw = jobs([row('D','10:00',d)],[row('A','09:00',a)]);
    const plan = airportPlan(raw,[]);
    assert.deepEqual(plan.defaults.get(raw[0].key),fleet(d));
    assert.deepEqual(plan.defaults.get(raw[1].key),fleet(a));
    assert.equal(plan.pairs.length,0);
    for (const j of raw) assert.equal(airportPlan(raw,[book(j)]).pairs.length,0);
  }
});

test('only the bus returns overnight, leaving the extra coaster and separate car independent',()=>{
  const raw = jobs([row('D','04:20',54,'BA',next)],
    [row('A','03:05',3,'BA',next),row('B','03:20',46,'BA',next)]);
  raw[0].daily = {pickup:'22:00'};
  const plan = airportPlan(raw,[]);
  assert.deepEqual(plan.pairs.map(p=>[p.back.job.flight,p.vehicle,p.qty,p.wait]),[['B','bus',1,170]]);
  assert.deepEqual(plan.defaults.get(raw[0].key),fleet(54));
  assert.deepEqual(plan.defaults.get(raw[2].key),fleet(46));
  const out = {...book(raw[0]),noReturn:true};
  assert.deepEqual(airportPlan(raw,[out]).pairs.map(p=>Boolean(p.back.booking)),[false]);
  assert.equal(airportPlan(raw,[out,book(raw[2])]).pairs.length,0);
  assert.doesNotMatch(whatsapp(day,raw,[out,book(raw[2])],DEFAULT_SETTINGS,'ar'),/مرجع/);
});

test('desk windows use actual dispatch, favor the shorter wait and skip afternoon coincidences',()=>{
  for (const [port,early,start,end,late] of [['NA','06:29','06:30','11:00','11:01'],['BA','07:29','07:30','12:00','12:01']] as const) {
    for (const [landing,n] of [[early,0],[start,1],[end,1],[late,0]] as const) {
      const raw = jobs([row('D','13:00',9,port)],[row('A',landing,9,port)]);
      raw.find(j=>j.type==='departure')!.daily = {pickup:'05:00'};
      assert.equal(airportPlan(raw,[]).pairs.length,n);
    }
  }
  const raw = jobs([row('D1','09:00'),row('D2','10:00')],[row('A','09:00')]);
  assert.equal(airportPlan(raw,[]).pairs[0].out.job.flight,'D2');
  const afternoon = jobs([row('D','21:00',34)],[row('A','20:00',40)]);
  assert.equal(airportPlan(afternoon,[]).pairs.length,0);
  assert.equal(airportPlan(afternoon,afternoon.map(j=>book(j))).pairs.length,1);
});

test('booked vehicles still allow zero to five hours after estimated drop-off',()=>{
  for (const [port,early,start,end,late] of [['NA','06:29','06:30','11:30','11:31'],['BA','07:29','07:30','12:30','12:31']] as const) {
    for (const [landing,n] of [[early,0],[start,1],[end,1],[late,0]] as const) {
      const raw = jobs([row('D','15:00',9,port)],[row('A',landing,9,port)]);
      raw.find(j=>j.type==='departure')!.daily = {pickup:'05:00'};
      assert.equal(airportPlan(raw,raw.map(j=>book(j))).pairs.length,n);
    }
  }
});

test('last night\'s booked bus is offered to the 3 AM landing, and tonight\'s only to the next one',()=>{
  // 25-27/12/2026: the bus that left at 22:30 on the 25th went unseen and a second one was hired for the 26th
  const raw = buildJobs({departure:[row('MS 628','04:55',50,'BA','2026-12-26'),row('MS 628','04:20',24,'BA','2026-12-27')],
    arrival:[row('MS 627','03:20',35,'BA','2026-12-26'),row('MS 627','03:20',20,'BA','2026-12-27')],transfer:[]},{},{},[],'2026-12-25','2026-12-27');
  const deps = raw.filter(j=>j.type==='departure').sort((a,b)=>a.date.localeCompare(b.date));
  deps[0].daily = {pickup:'22:30'};
  deps[1].daily = {pickup:'22:15'};
  for (const driver of ['ammar','safa'] as const) {
    const lines = deps.map(j=>({...book(j),vehicle:'bus' as const,driver,noReturn:true}));
    assert.deepEqual(airportPlan(raw,lines).pairs.map(p=>[p.out.job.date,p.back.job.date,p.wait]),
      [['2026-12-25','2026-12-26',140],['2026-12-26','2026-12-27',155]]);
    assert.equal(airportPlan(raw,lines,false).pairs.length,0);
    const landing = {...book(raw.find(j=>j.type==='arrival' && j.date==='2026-12-26')!),vehicle:'bus' as const,driver};
    const order = (out:Allocation) => whatsapp('2026-12-26',raw,[out,landing],DEFAULT_SETTINGS,'ar',driver);
    // the return is on the 25th's order only, with what the landing's own line would have said; the 26th has nothing left to send
    const out = {...lines[0],noReturn:false};
    assert.equal(order(out),'لا يوجد حجز لهذا اليوم بعد.');
    assert.match(whatsapp('2026-12-25',raw,[out,{...landing,note:'VIP'}],DEFAULT_SETTINGS,'ar',driver),/ومرجع الساعة 3:00 صباحا 26\/12 \(VIP\)$/);
    assert.match(order(lines[0]),/باص استلام من مطار بغداد الساعة 3:00 صباحا$/);
    assert.deepEqual(airportPlan(raw,[lines[1]]).pairs.filter(p=>p.out.booking).map(p=>p.back.job.date),['2026-12-27']);
  }
});

test('an overnight return uses each booked vehicle once, honors opt-outs and supplier changes',()=>{
  const raw = jobs([row('D','03:00',7,'NA',next)],
    [row('A','00:00',7,'NA',next),row('B','02:00',7,'NA',next),row('C','04:00',7,'NA',next)]);
  const [out,...backs] = raw.map(j=>book(j));
  out.qty = 2;
  const plan = airportPlan(raw,[out,...backs]);
  assert.deepEqual(plan.pairs.map(p=>p.wait),[30,150]);
  assert.equal(airportPlan(raw,[{...out,noReturn:true},...backs]).pairs.length,0);
  assert.equal(airportPlan(raw,[{...out,driver:'safa'},...backs]).pairs.length,0);
  const msg = whatsapp(day,raw,[out,...backs],DEFAULT_SETTINGS,'en');
  assert.match(msg,/return at 12:00 AM 18\/12 \(1\/2\)/);
  assert.doesNotMatch(msg,/4:00 AM/);
});

test('one return fare per confirmed pair, with unmatched quantities and manual fares preserved',()=>{
  const raw = jobs([row('D','10:00')],[row('A','09:00')]);
  const lines = raw.map(j=>({...book(j),returnFare:true}));
  lines[0].qty = 2;
  function amounts() {
    const counts = returnQuantities(raw,lines,DEFAULT_SETTINGS);
    return lines.map((a,i)=>lineView({...a,returnQty:counts.get(a.id)},raw[i],DEFAULT_SETTINGS).amount);
  }
  assert.deepEqual(amounts(),[130000+90000,0]);
  lines[1].returnFare = false;
  assert.deepEqual(amounts(),[180000,90000]);
  lines[1].returnFare = true;
  lines[1].price = 60000;
  assert.deepEqual(amounts(),[180000,60000]);
  lines[1].price = null;
  raw[1].time = '12:01';
  assert.deepEqual(amounts(),[180000,90000]);
});

test('missing flight numbers do not lump unrelated groups into one movement',()=>{
  const rows = ['10:00','10:30','12:00'].map(time=>({...row('NA',time),code:time}));
  const grouped = dailyJobs(jobs(rows,rows),{});
  assert.deepEqual(grouped.filter(j=>j.type==='departure').map(j=>j.pax),[14,7]);
  assert.equal(grouped.filter(j=>j.type==='arrival').length,3);
});

test('Arabic return tag shows the paired quantity, pickup override and exact landing',()=>{
  const raw = jobs([row('D','13:00',9,'BA')],[row('A','11:00',9,'BA')]);
  raw[0].daily = {pickup:'05:00',accommodation:'Hotel'};
  raw[1].daily = {tags:'Keep'};
  const lines = [book(raw[0],2),book(raw[1])];
  assert.deepEqual(airportPlan(raw,lines).pairs.map(returnTag),
    ['1 كوستر مغادرة مطار بغداد الساعة 5 صباحا ومرجع الساعة 11:00 صباحا']);
  raw[1].time = '11:17';
  assert.match(returnTag(airportPlan(raw,lines).pairs[0]),/11:17 صباحا/);
  assert.equal(raw[0].daily.accommodation,'Hotel');
  assert.equal(raw[1].daily.tags,'Keep');
});

test('overnight return tag identifies the next day',()=>{
  const raw = jobs([row('D','03:15',7,'NA',next)],[row('A','01:10',7,'NA',next)]);
  assert.deepEqual(airportPlan(raw,[]).pairs.map(returnTag),
    ['1 هايس مغادرة مطار النجف الساعة 10:15 ليلا ومرجع الساعة 1:10 صباحا من اليوم التالي 18/12']);
});

test('a typed pickup goes on the order for arrivals and Atraf, exactly as typed',()=>{
  const krb = {[day]:{date:day,atraf:40,baghdad:0,atrafTours:[],baghdadTours:[]}};
  const raw = buildJobs({arrival:[row('A','15:05',10)],departure:[],transfer:[]},krb,{},[],day,day);
  const lines = raw.map(j=>book(j));
  assert.match(whatsapp(day,raw,lines,DEFAULT_SETTINGS,'ar',undefined),/استلام من مطار النجف الساعة 3:00 عصرا/);
  assert.doesNotMatch(whatsapp(day,raw,lines,DEFAULT_SETTINGS,'ar'),/اطراف كربلاء الساعة/);
  const typed = dailyJobs(raw,{[raw.find(j=>j.type==='arrival')!.key]:{pickup:'15:40'},['atrafK|'+day]:{pickup:'06:45'}});
  const msg = whatsapp(day,typed,lines,DEFAULT_SETTINGS,'ar');
  assert.match(msg,/استلام من مطار النجف الساعة 3:40 عصرا/);
  assert.match(msg,/اطراف كربلاء الساعة 6:45 صباحا/);
});

test('مع زيارة الامير adds USD per vehicle beside the dinar fare and is written on the order once',()=>{
  const raw = jobs([row('D','16:10',60)],[row('A','20:00',10)]);
  const [dep,arr] = ['departure','arrival'].map(type=>raw.find(j=>j.type===type)!);
  const bus = {...book(dep,2),vehicle:'bus' as const,amir:true,noReturn:true};
  const view = lineView(bus,dep,DEFAULT_SETTINGS);
  assert.deepEqual([view.amount,view.amirRate,view.amirAmount],[440000,20,40]);
  assert.equal(lineView({...bus,vehicle:'coaster',qty:1},dep,DEFAULT_SETTINGS).amirAmount,30);
  assert.equal(lineView({...bus,vehicle:'coaster28',qty:1},arr,DEFAULT_SETTINGS).amirAmount,30);
  assert.equal(lineView({...bus,vehicle:'hiace',qty:3,amirRate:15},dep,DEFAULT_SETTINGS).amirAmount,45);
  assert.equal(lineView({...bus,vehicle:'hiace'},dep,DEFAULT_SETTINGS).amirAmount,0);
  assert.equal(lineView({...bus,amir:false},dep,DEFAULT_SETTINGS).amirAmount,0);
  assert.equal(lineView({...bus,driver:'faiz'},dep,DEFAULT_SETTINGS).amirAmount,0);
  const rows = accountRows([bus],raw,DEFAULT_SETTINGS,day,next);
  assert.deepEqual(rows.map(r=>[r.id,r.group,r.iqd,r.usd]),[[bus.id,'D',440000,undefined],[bus.id+'#amir','ZIYARAT AL-AMIR',0,40]]);
  const coaster = {...book(arr),vehicle:'coaster' as const,amir:true,noReturn:true};
  const msg = whatsapp(day,raw,[bus,coaster],DEFAULT_SETTINGS,'ar','ammar');
  assert.match(msg,/كوستر استلام من مطار النجف الساعة 8:00 ليلا · مع زيارة الامير$/m);
  assert.match(msg,/2 باص مغادرة الى مطار النجف الساعة 11:00 صباحا · مع زيارة الامير$/m);
  const noted = whatsapp(day,raw,[{...bus,note:'مع زيارة الامير'}],DEFAULT_SETTINGS,'ar','ammar');
  assert.equal(noted.match(/زيارة الامير/g)?.length,1);
  assert.match(whatsapp(day,raw,[bus],DEFAULT_SETTINGS,'en','ammar'),/with Ziyarat al-Amir/);
});

test('an online change after booking cannot move the order, announcement, bags or follow-up', () => {
  const d = '2027-01-02', key = 'departure|' + d + '|NA|XX 101';
  const schedule = (lines: Allocation[], time: string) => buildJobs({
    arrival: [], departure: [row('XX 101','09:00',7,'NA',d)], transfer: [],
  }, {}, {}, lines, d, d, d, { [key]: { time } });
  const jobs = schedule([], '09:30'), line = book(jobs[0]), lines = [line];
  assert.equal(jobs[0].time, '05:30');
  assert.ok(pinFlights(jobs,lines));
  const later = schedule(lines, '10:30');
  later[0].checks = { [key]: { scheduled:'10:30', estimate:'11:15', checked:1, source:'test' } };
  assert.deepEqual(flightList(later,d,d).alerts.map(l => [l.booked?.time,l.latest]), [['09:30','11:15']]);
  assert.equal(whatsapp(d,later,lines,DEFAULT_SETTINGS,'en'),whatsapp(d,jobs,lines,DEFAULT_SETTINGS,'en'));
  assert.match(whatsapp(d,later,lines,DEFAULT_SETTINGS,'en'), /5:30 AM/);
  const [card] = departureCards(d,later,lines,DEFAULT_SETTINGS,d).cards;
  assert.deepEqual([card.time,card.bags,card.flies],['5:30 AM','4:30 AM','9:30 AM']);
  assert.equal(followUp({jobs:later, allocations:lines, now:0},d).rows[0].time,'05:30');
  const second = book(later[0]);
  pinFlights(later,[line,second]);
  assert.equal(schedule([second],'11:00')[0].time,'05:30');
  assert.equal(schedule([],'10:30')[0].time,'06:30');
});

test('a joined leg cannot pull the booked vehicle across midnight and a changed NKERP time alerts offline', () => {
  const d = '2027-01-02', prev = '2027-01-01';
  const lists = {arrival:[], departure:[row('XX 1','06:10',3,'BA',d),row('XX 2','06:20',2,'BA',d)],transfer:[]};
  const [j] = dailyJobs(buildJobs(lists,{},{},[],prev,d),{});
  const lines = [book(j)], second = j.daily!.joined![0];
  pinFlights([j],lines);
  lists.departure[1].time = '04:20';
  const [after] = dailyJobs(buildJobs(lists,{},{},lines,prev,d,d,{[second]:{time:'04:20'}}),{[j.key]:j.daily!},lines);
  assert.deepEqual([after.date,after.time,after.flightTimes],[d,'00:10',['06:10','06:20']]);
  assert.deepEqual(flightList([after],d,d).alerts.map(l=>[l.key,l.desk]),[[second,'04:20']]);
});

test('an arrival delayed to tomorrow keeps its original car, including when a lookup finishes during booking', () => {
  const lists = {departure:[], transfer:[], arrival:[row('XX 3','23:50')]};
  const [j] = buildJobs(lists,{},{},[],day,next);
  const lines = [book(j)];
  pinFlights([j], lines);
  const [after] = buildJobs(lists,{},{},lines,day,next,day,{[j.key]:{time:'00:40', day:next}});
  after.checks = { [j.key]: {scheduled:'23:50', estimate:'00:40', day:next, checked:1, source:'test'} };
  assert.deepEqual([after.date,after.time],[day,'23:50']);
  assert.equal(flightList([after],day,day).alerts.length,1);
  assert.equal(flightList([after],next,next).alerts.length,1);
});
