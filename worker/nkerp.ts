/**
 * Read-only NKERP client (https://to.najafkarbala.com/NKERPApi/) for the Karbala sub-venue's Transport lists:
 * Arrivals, Departures and Sub-venue transfers. Only the read endpoints below can be called; this app never
 * writes to NKERP. The session lives in the Durable Object's memory and logs in again once on HTTP 401/403.
 */
import { groupName, portOf, tourCode } from '../shared/barnamaj.ts';
import type { Lists } from '../shared/barnamaj.ts';
import type { TourRow } from '../shared/types.ts';

const BASE = 'https://to.najafkarbala.com/NKERPApi/';
const ORIGIN = 'https://to.najafkarbala.com';
/** Roles that can read the Transport lists, best first (74 Tour and Accomodation Admin, 73 Transport). */
const ROLES = ['74', '73', '67', '12'];
const VENUE = 2;    // IRAQ
const KARBALA = 4;  // KARBALA sub-venue

const LISTS = {
  arrival: { path: 'api/vehicle/getArrivals', field: 'arrivalRequest', sort: 'ArrivalTime' },
  departure: { path: 'api/vehicle/getDepartures', field: 'departureRequest', sort: 'DepartureTime' },
  transfer: { path: 'api/vehicle/getSubVenueTransfers', field: 'subVenueTransferRequest', sort: 'DepartureTime' },
} as const;
export type ListName = keyof typeof LISTS;
export const LIST_NAMES = Object.keys(LISTS) as ListName[];

const READS = new Set<string>(['api/accounts/Login', ...Object.values(LISTS).map((l) => l.path)]);
const allowed = (p: string) => READS.has(p) || /^api\/user\/GetSectionIdByGroupId\/\d+$/.test(p);

type Rec = Record<string, any>;

export class NkerpError extends Error {
  constructor(message: string, readonly status?: number) { super(message); }
}

export class Nkerp {
  private cookies = new Map<string, string>();
  private ready = false;
  private loggingIn: Promise<void> | null = null;
  private loginFailure?: { error: NkerpError; until: number };

  constructor(private readonly login: () => { id: string; password: string }) {}

  private async req(path: string, body?: unknown): Promise<Rec> {
    if (!allowed(path)) throw new NkerpError(`Blocked NKERP call ${path}`);
    const headers: Record<string, string> = { Accept: 'application/json', 'Content-Type': 'application/json', Origin: ORIGIN, Referer: `${ORIGIN}/` };
    if (this.cookies.size) headers.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(BASE + path, {
      method: body === undefined ? 'GET' : 'POST', headers,
      body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30_000),
    });
    for (const line of res.headers.getSetCookie?.() ?? []) {
      const pair = line.split(';')[0];
      const eq = pair.indexOf('=');
      if (eq > 0) this.cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
    if (res.status >= 400) throw new NkerpError(`NKERP HTTP ${res.status} on ${path}`, res.status);
    const obj = await res.json().catch(() => null) as Rec | null;
    // An expired session can also come back as HTTP 200 with an access-denied message.
    if (/access denied/i.test(String(obj?.ReturnMessage))) throw new NkerpError(`NKERP denied ${path}`, 403);
    if (!obj || typeof obj !== 'object' || obj.IsError) throw new NkerpError(`NKERP refused ${path}`);
    return obj;
  }

  private async signIn() {
    if (this.ready) return;
    // Don't start another login for every queued list while NKERP is down.
    if (this.loginFailure && Date.now() < this.loginFailure.until) throw this.loginFailure.error;
    this.loggingIn ??= (async () => {
      const { id, password } = this.login();
      if (!id || !password) throw new NkerpError('NKERP login is not set on the Worker');
      const login = () => {
        this.cookies.clear();
        return this.req('api/accounts/Login', { LocalUTCTime: new Date().toISOString(), LoginId: id, Password: password });
      };
      const r = await login().catch(async err => {
        if (!(err instanceof NkerpError && err.status && err.status >= 500)) throw err;
        await new Promise(resolve => setTimeout(resolve, 1500));
        return login();
      });
      const roles = String(r.Role ?? '').split(',').map((x) => x.trim());
      const role = ROLES.find((x) => roles.includes(x)) ?? roles[0];
      if (!(r.ReturnStatus && r.IsAuthenicated) || !role) throw new NkerpError('NKERP login failed');
      await this.req(`api/user/GetSectionIdByGroupId/${role}`);
      this.cookies.set('GroupId', role);
      this.cookies.set('UserId', String(r.UserId));
      this.ready = true;
    })().catch(err => {
      if (err instanceof NkerpError) this.loginFailure = { error: err, until: Date.now() + 30_000 };
      throw err;
    }).finally(() => { this.loggingIn = null; });
    return this.loggingIn;
  }

  private async read(path: string, body?: unknown): Promise<Rec> {
    for (let attempt = 0; ; attempt++) {
      await this.signIn();
      try { return await this.req(path, body); }
      catch (err) {
        if (err instanceof NkerpError && (err.status === 401 || err.status === 403) && attempt === 0) { this.ready = false; continue; }
        if (attempt < 1 && !(err instanceof NkerpError)) { await new Promise((r) => setTimeout(r, 1500)); continue; }
        throw err;
      }
    }
  }

  /** One day of one Transport list for Karbala. */
  async list(list: ListName, date: string): Promise<Rec[]> {
    const l = LISTS[list];
    const itemsPerPage = 500;
    const r = await this.read(l.path, {
      Date: `${date}T00:00:00.000Z`, VenueId: VENUE, SubVenueId: KARBALA, TimeZone: null, Timezone: 3,
      itemsPerPage, maxSize: 10, totalItems: 0, currentPage: 1, reverse: false,
      IsForRoomAccomDashboard: false, EntryPort: null, ExitPort: null, sortBy: l.sort,
      ...(list === 'transfer' ? {} : { TransportCode: null }),
    });
    const rows = r[l.field];
    if (r.ReturnStatus !== true || !Array.isArray(rows)) throw new NkerpError(`Unexpected NKERP ${list} list for ${date}`);
    // NKERP normally sends zero for both counters even on a populated day.
    if (![0, 1].includes(r.TotalPages ?? 0) || ![0, rows.length].includes(r.TotalRows ?? 0)
      || (rows.length >= itemsPerPage && !r.TotalRows)) {
      throw new NkerpError(`Incomplete NKERP ${list} list for ${date}`);
    }
    return rows;
  }
}

/* ---------------- NKERP rows → tour rows ---------------- */

const str = (v: unknown) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
const count = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;

/** The request already selects Karbala and the local date. A bad row invalidates the list. */
export function rowsFromList(list: ListName, date: string, rows: Rec[]): Partial<Lists> {
  const arriving = list === 'arrival';
  const out: TourRow[] = [];
  const transfers: Lists['transfer'] = [];
  const seen = new Set<string>();
  for (const [i, r] of rows.entries()) {
    const invalid = (field: string) => new NkerpError(`NKERP ${list} ${date} row ${i + 1}: ${field}`);
    if (!r || !count(r.TourId) || !r.TourId) throw invalid('invalid TourId');
    const ref = str(r.TourReferenceNo), office = str(r.OfficeName);
    if (!ref || !office) throw invalid('missing tour reference or office');
    if (typeof r.Transport !== 'boolean') throw invalid('invalid Transport');
    if (!count(r.NoOfPax) || !r.NoOfPax) throw invalid('invalid NoOfPax');
    const { PaxRequiredAcc: required, PaxNotRequiredAcc: other } = r;
    if (required != null && other != null && (!count(required) || !count(other) || required + other !== r.NoOfPax)) {
      throw invalid('passenger counts disagree');
    }
    const at = list === 'transfer' ? r.ArrivalDepartureTime : arriving ? r.ArrivalTimeWithTimeZone : r.DepartureTimeWithTimeZone;
    if (typeof at !== 'string' || at.slice(0, 10) !== date || !/^T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?$/.test(at.slice(10))) {
      throw invalid('invalid local date or time');
    }
    const key = JSON.stringify(r, Object.keys(r).sort());
    if (seen.has(key)) continue; // NKERP sometimes lists the same trip twice, every field equal: count it once
    seen.add(key);
    const leader = r.GroupLeaderName ?? r.GroupLeadName;
    if (leader != null && typeof leader !== 'string') throw invalid('invalid group leader');
    const tour = {
      tourId: r.TourId, code: tourCode(ref), ref, office, group: groupName(office), leader: str(leader),
      pax: r.NoOfPax, date, time: at.slice(11, 16), transport: r.Transport,
    };
    if (list === 'transfer') {
      const from = str(r.SubVenueFrom).toUpperCase(), to = str(r.SubVenueTo).toUpperCase();
      if (![from, to].includes('KARBALA') || ![from, to].includes('NAJAF')) throw invalid('invalid transfer direction');
      transfers.push({ ...tour, flight: 'NA', port: 'OT', from, to });
    } else {
      if (str(r.SubVenue).toUpperCase() !== 'KARBALA') throw invalid('unexpected sub-venue');
      const place = str(arriving ? r.ArrivalPort : r.DeparturePort);
      if (!place) throw invalid('missing port');
      if (r.FlightCode != null && typeof r.FlightCode !== 'string') throw invalid('invalid FlightCode');
      out.push({ ...tour, flight: str(r.FlightCode).toUpperCase() || 'NA', port: portOf(place) });
    }
  }
  if (list === 'transfer') return { transfer: transfers };
  return arriving ? { arrival: out } : { departure: out };
}
