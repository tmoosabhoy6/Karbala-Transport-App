import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_SETTINGS } from '../shared/barnamaj.ts';
import type { Allocation } from '../shared/types.ts';
import type { Sheets } from './google.ts';
import { ensureLayout, writeAll } from './sheet.ts';

test('adds a dedicated Faiz tab and exports standalone expenses without creating bookings',async()=>{
  const values = new Map<string,unknown[][]>();
  const sheets = {
    meta:async()=>({sheets:['Accounts','Bookings'].map((title,sheetId)=>({properties:{title,sheetId}}))}),
    batch:async(requests:any[])=>({replies:requests.filter(r=>r.addSheet).map(r=>({addSheet:{properties:{...r.addSheet.properties,sheetId:2}}}))}),
    clear:async()=>{},
    write:async(data:any[])=>{ for(const d of data) values.set(d.range,d.values); },
  } as unknown as Sheets;
  const mem = {ready:true,ids:{Accounts:0,Bookings:1},hash:{}};
  await ensureLayout(sheets,mem);
  const line: Allocation = {id:'L',job:'faiz|L',date:'2026-12-17',driver:'faiz',price:0,qty:1,vehicle:'taxi',
    group:'Office',nida:false,program:'internal',createdAt:1,updatedAt:1,faiz:{expenses:{wash:5000}}};
  await writeAll(sheets,mem,[line],[],DEFAULT_SETTINGS,false);
  assert.equal(values.get("'Accounts'!A1")![1][11],5000);
  assert.equal(values.get("'Bookings'!A1")!.length,1);
  assert.equal(values.get("'FAIZ VEHICLES'!A1")![1][19],5000);
  values.clear();
  await writeAll(sheets,mem,[line],[],DEFAULT_SETTINGS,false);
  assert.equal(values.size,0);
  const fee: Allocation = {id:'F',job:'voucher|F',date:line.date,driver:'ammar',price:15000,qty:1,vehicle:'bus',
    voucher:'102',group:'Cancellation',nida:false,program:'internal',createdAt:2,updatedAt:2};
  await writeAll(sheets,mem,[line,fee],[],DEFAULT_SETTINGS,false);
  assert.deepEqual([...values.keys()],["'Accounts'!A1"]);
  assert.equal(values.get("'Accounts'!A1")![2][1],'Voucher only · Cancellation');
  assert.equal(values.get("'Accounts'!A1")![2][11],15000);
});
