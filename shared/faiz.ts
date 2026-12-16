import type { Allocation } from './types.ts';

export const costs = {
  cash: ['Petrol cash', 'وقود نقداً'], card: ['Petrol card', 'وقود بالبطاقة'],
  meal: ['Meal', 'طعام'], wash: ['Wash', 'غسل'], parking: ['Parking', 'موقف'],
  entry: ['Dukhuliya', 'دخولية'], night: ['Mabeet · 9pm–morning', 'مبيت من ٩ مساءً للصباح'],
  overtime: ['Overtime · 4–8pm', 'إضافي ٤–٨ مساءً'], puncture: ['Arabana / puncture', 'عربانة / بنچر'],
  nida: ['Nida', 'نداء'], misc: ['Raseed / misc', 'رصيد / متفرقات'], taxi: ['Taxi', 'تاكسي'],
};
export const costKeys = Object.keys(costs) as (keyof typeof costs)[];
export interface Faiz {
  department?: string;
  driver?: string;
  car?: string;
  remarks?: string;
  credit?: number;
  balance?: number;
  expenses?: Partial<Record<keyof typeof costs, number>>;
}

export function validFaiz(f: Faiz) {
  return f && typeof f === 'object' && [f.department, f.driver, f.car, f.remarks].every(x => x === undefined || typeof x === 'string')
    && [f.credit, f.balance, ...costKeys.map(k => f.expenses?.[k])].every(x => x === undefined || Number.isSafeInteger(x))
    && costKeys.every(k => (f.expenses?.[k] ?? 0) >= 0);
}

// These amounts are per ledger entry, irrespective of the vehicle quantity.
export function faizTotal(f?: Faiz) {
  return costKeys.reduce((sum, key) => sum + (f?.expenses?.[key] ?? 0), 0);
}

export const faizHeaders = ['DATE','GROUP','DEPARTMENT','ROUTE','DRIVER NAME','VEHICLE NO./NAME',
  ...costKeys.slice(0,-1).map(k => costs[k][0].toUpperCase()), 'REMARKS','TAXI','GR.TOTAL','CREDIT','BALANCE','TOUR ID'];

export function faizCells(a: Allocation, v: { groups: string; route: string; codes: string }, car: string) {
  const f = a.faiz ?? {};
  return [a.date, v.groups, f.department, v.route, f.driver, f.car || car,
    ...costKeys.slice(0,-1).map(k => f.expenses?.[k]), f.remarks, f.expenses?.taxi, faizTotal(f),
    f.credit, f.balance, v.codes].map(x => x ?? '');
}
