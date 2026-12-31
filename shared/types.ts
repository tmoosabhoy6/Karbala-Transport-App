import type { DriverId, ProgramId, VehicleId } from './catalog.ts';

/** BA Baghdad airport, NA Najaf airport, SF Safwan border, OT anything else NKERP names. */
export type Port = 'BA' | 'NA' | 'SF' | 'OT';

/** One NKERP row for Karbala (arrival, departure or sub-venue transfer). Times are Iraq local "HH:MM". */
export interface TourRow {
  tourId: number;
  code: string;        // "3879" from NKERP/TOUR/2026/3879
  ref: string;
  office: string;
  group: string;       // Barnamaj group name: "FH MUMBAI", "Hakimi", "Al Husain"
  leader: string;
  pax: number;
  date: string;        // YYYY-MM-DD of the movement
  time: string;        // HH:MM
  flight: string;      // "G9 371", "NA" for no flight
  port: Port;
  transport: boolean;
  moved?: TourSplit['was']; // the desk put it on this flight: where it was before, null when NKERP does not have the tour
}

export type JobType = 'arrival' | 'departure' | 'atrafK' | 'atrafB' | 'musayyab' | 'kn' | 'private';
export type Section = 'airport' | 'atraf' | 'subvenue' | 'private';

export type BookedFlights = Record<string, import('./flights.ts').SelectedFlight & { originalDesk?: string }>;

/** Something that needs vehicles on a day: a consolidated flight, an Atraf, a sub-venue run, a private booking. */
export interface Job {
  bookedFlights?: BookedFlights;
  checks?: Record<string, import("./flights.ts").FlightCheck>;
  typedLegs?: string[];
  daily?: import('./daily.ts').DailyFields;
  flightTimes?: string[];
  flightDays?: string[];
  key: string;
  type: JobType;
  section: Section;
  date: string;          // the day the vehicles work (departures: the day they leave Karbala)
  time?: string;         // HH:MM the vehicles work at (arrivals: landing, departures: leaving Karbala)
  groups: string;        // "FH MUMBAI/Hakimi/Maimoon"
  codes: string;         // "2914/3126/3554"
  pax: number;
  tours: TourRow[];
  route: string;         // accounting route code: K-BA-K, K-NA, K, BAGHDAD, K-N …
  program: ProgramId;    // default price row
  vehicle: VehicleId;    // default vehicle for a new line
  port?: Port;
  flight?: string;
  flightDate?: string;   // departures: the flight's own date
  flightTime?: string;   // selected flight time, independent of any fixed vehicle pickup
  nkerpTimes?: string[]; // distinct NKERP times when they disagree
  needsTime?: boolean;   // Barnamaj "Please check exact flight times online"
  timeTyped?: boolean;   // the flight time was typed in the app
  cancelled?: boolean;   // the desk marked the flight cancelled: it needs no vehicles
  source?: string;       // where the pax came from ("NKERP", "KRB - 25")
}

/** A line of vehicles booked for a job. Price null = list price (Haji Ammar) or still to be typed. */
export interface Allocation {
  bookedFlights?: BookedFlights; // server snapshot, shared by vehicles on the same movement
  noReturn?: boolean;
  returnFare?: boolean; // use one list fare when both sides opt in
  returnQty?: number;   // calculated for confirmed vehicles only
  autoLoad?: boolean;
  faiz?: import('./faiz.ts').Faiz;
  id: string;
  job: string;
  date: string;
  vehicle: VehicleId;
  qty: number;
  driver: DriverId;
  program: ProgramId;
  price: number | null;
  nida: boolean;
  nidaRate?: number | null;
  amir?: boolean;        // مع زيارة الامير: a USD add-on per vehicle on an airport run
  amirRate?: number | null; // typed USD per vehicle when the vehicle has no set rate
  tours?: string[];      // tour codes this line carries; absent = the whole job
  split?: Record<string, number>; // pax of a tour divided between vehicles, by tour code
  pax?: number | null;   // typed pax (Musayyab, private, or a split by hand)
  group?: string;        // private / Musayyab label
  tourText?: string;     // private: optional tour IDs typed
  route?: string;        // typed route (private)
  time?: string;         // private: pickup time; departure: this vehicle's own leaving time, when it is not the flight's
  voucher?: string;
  // Supplier charges can differ from dispatch tariffs, dates and automatic return pairing.
  bill?: { line: number; price: number; date?: string; route?: string; nidaLine?: number; review?: string };
  accountExclusion?: string;
  nidaVoucher?: string;
  amirVoucher?: string;
  note?: string;
  snap?: { groups: string; codes: string; pax: number; route: string; time?: string };
  createdAt: number;
  updatedAt: number;
}

export interface Settings {
  prices: Record<string, Partial<Record<VehicleId, number>>>;
  nida: Partial<Record<VehicleId, number>>;
  amir: Partial<Record<VehicleId, number>>; // مع زيارة الامير, USD per vehicle
  daysAhead: number;
}

export interface SyncEvent { at: number; level: 'info' | 'warn' | 'error'; text: string }

export interface SyncStatus {
  lastRun?: number; lastOk?: number; nkerpOk?: number; krbOk?: number; sheetOk?: number; error?: string; ms?: number;
  running?: boolean; sheetUrl?: string;
}

/** Source date in NKERP and the passengers the desk actually moves that day. */
export interface MovementTotal {
  pax: number;
  dispatch: number;
  safwan?: number;
  dispatchedEarlier?: number;
  dispatchedLater?: number;
  earlierFlights?: number;
  laterFlights?: number;
  cancelled?: number;
  inbound?: number;
  inboundTransport?: number; // Najaf → Karbala pax with Transport = Yes
  noTransport?: number;
}

/** What the desk can move tours on: flights, and transfer = the Karbala → Najaf sub-venue run (flight NA, port OT). */
export type MoveType = 'arrival' | 'departure' | 'transfer';

/** A tour the desk put on other flights than NKERP shows, or added because NKERP does not have it (was: null). */
export interface TourSplit {
  code: string;
  type?: MoveType; // absent on older records = departure
  was: Pick<TourRow, 'date' | 'flight' | 'pax'> | null;
  group?: string; // only for a tour NKERP does not have
  legs: Pick<TourRow, 'date' | 'time' | 'flight' | 'pax' | 'port'>[];
}

/** A flight typed by the desk, with the tours it takes from other flights or adds. */
export interface DeskFlight extends Pick<TourRow, 'date' | 'time' | 'flight' | 'port'> {
  type: MoveType;
  tours: { code: string; pax: number; was: TourSplit['was']; group?: string }[];
}

export type NkerpDay = Partial<Record<'arrival' | 'departure' | 'transfer', MovementTotal>>;

/** Totals from KRB - 25 for one day. */
export interface KrbDay {
  date: string;
  atraf: number;
  baghdad: number;
  atrafTours: { code: string; group: string; leader: string; pax: number }[];
  baghdadTours: { code: string; group: string; leader: string; pax: number }[];
  pehliTours?: KrbDay['atrafTours']; // no vehicles: only for the Tour program page, absent on days read before it
  wadaTours?: KrbDay['atrafTours'];
}

/** One line of the accounting sheet (same columns as the accounts workbook). */
export interface AccountRow {
  faiz?: boolean;
  id: string;            // allocation id, or allocation id + "#nida"
  alloc: string;
  nida: boolean;
  date: string;
  group: string;
  tourIds: string;
  route: string;
  vehicle: string;
  pax: number | null;
  qty: number;
  price: number | null;
  amount: number;
  nidaText: string;
  voucher: string;
  voucherLine?: number;
  review?: string;
  iqd: number;
  usd?: number;          // مع زيارة الامير is charged in USD
  missingPrice: boolean;
}

/** A WhatsApp order the desk edited by hand, and the generated text it was edited from. */
export interface OrderEdit { text: string; base: string; at: number }

/** The order as last copied or opened in WhatsApp, to tell when the driver's copy is out of date. */
export interface OrderSent { text: string; at: number }

export interface BoardState {
  sent?: Record<string, OrderSent>; // same keys as orders; absent while an older Worker answers
  orders: Record<string, OrderEdit>; // "date|lang|driver", plus "|light" for taxis and Tucsons → the edited message
  now: number;
  today: string;
  from: string;
  to: string;
  jobs: Job[];
  allocations: Allocation[];
  times: Record<string, string>;
  nkerp: Record<string, NkerpDay>;
  krb: Record<string, KrbDay>;
  settings: Settings;
  sync: SyncStatus;
  log: SyncEvent[];
}
