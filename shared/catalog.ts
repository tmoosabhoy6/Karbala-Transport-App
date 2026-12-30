/**
 * Vehicles, drivers, programs and Haji Ammar's price list (شركة الروضتين لنقل المسافرين, 2026).
 * Prices are per vehicle in thousands of IQD, exactly as printed on the list. The 55-seat bus and Tahoe are not on it:
 * the desk gave their Baghdad airport fares on 28/12/2026. Every other driver is priced by hand.
 */

export type VehicleId = 'bus55' | 'bus' | 'coaster28' | 'coaster' | 'hiace' | 'staria' | 'tahoe' | 'carnival' | 'tucson' | 'taxi';
export type DriverId = 'faiz' | 'ammar' | 'abuali' | 'ayad' | 'safa' | 'sayyidmuhammad' | 'abuhassan' | 'abuibrahim';
export type ProgramId =
  | 'atraf' | 'musayyab' | 'najafDrop' | 'najafReturn' | 'ziyaratNajafAirport' | 'najafKufa'
  | 'baghdadAirport' | 'baghdadReturn' | 'baghdadProgram' | 'safwan' | 'internal'
  | 'najafCity' | 'najafCityReturn' | 'musayyabReturn' | 'oldCemetery' | 'newCemetery' | 'hurr';

export interface Vehicle { id: VehicleId; en: string; ar: string; seats: number; sheet: string }
export interface Driver { id: DriverId; en: string; ar: string; defaultPrices: boolean }
export interface Program { id: ProgramId; en: string; ar: string }

export const VEHICLES: Vehicle[] = [
  { id: 'bus55', en: 'Bus 55', ar: 'راكب ٥٥', seats: 55, sheet: 'BUS 55' }, // before Bus: seatsOf takes the first name that fits
  { id: 'bus', en: 'Bus', ar: 'باص', seats: 50, sheet: 'BUS' },
  { id: 'coaster28', en: 'Coaster 28', ar: 'كوستر ٢٨', seats: 28, sheet: 'COASTER 28' },
  { id: 'coaster', en: 'Coaster', ar: 'كوستر', seats: 21, sheet: 'COASTER' },
  { id: 'hiace', en: 'HiAce', ar: 'هايس', seats: 14, sheet: 'HIACE' },
  { id: 'staria', en: 'Staria', ar: 'استاركس', seats: 10, sheet: 'STARIA' },
  { id: 'tahoe', en: 'Tahoe', ar: 'تاهو', seats: 7, sheet: 'TAHOE' },
  { id: 'carnival', en: 'Carnival', ar: 'كرنفال', seats: 6, sheet: 'CARNIVAL' },
  { id: 'tucson', en: 'Tucson', ar: 'توكسن', seats: 4, sheet: 'TUCSON' },
  { id: 'taxi', en: 'Taxi', ar: 'تاكسي', seats: 3, sheet: 'TAXI' },
];

// Full luggage on airport runs.
export const LUGGAGE: Record<VehicleId, number> = {
  bus55: 50, bus: 45, coaster28: 18, coaster: 9, hiace: 7, staria: 5, tahoe: 4, carnival: 4, tucson: 3, taxi: 3,
};

export function airportVehicle(pax: number): VehicleId {
  // Taxi is the usual desk order for one or two. The 55-seat bus is only ever chosen by the desk.
  if (pax === 1 || pax === 2) return 'taxi';
  return VEHICLES.findLast(v => v.id !== 'taxi' && v.id !== 'bus55' && LUGGAGE[v.id] >= pax)?.id ?? 'bus';
}

export const DRIVERS: Driver[] = [
  { id: 'ammar', en: 'Haji Ammar', ar: 'حجي عمار', defaultPrices: true },
  { id: 'faiz', en: 'Faiz vehicles', ar: 'سيارات الفيض', defaultPrices: false },
  { id: 'abuali', en: 'Abu Ali', ar: 'أبو علي', defaultPrices: false },
  { id: 'ayad', en: 'Ayad', ar: 'إياد', defaultPrices: false },
  { id: 'safa', en: 'Safa', ar: 'صفاء', defaultPrices: false },
  { id: 'sayyidmuhammad', en: 'Sayyid Muhammad', ar: 'سيد محمد', defaultPrices: false },
  { id: 'abuhassan', en: 'Abu Hassan', ar: 'أبو حسن', defaultPrices: false },
  { id: 'abuibrahim', en: 'Abu Ibrahim', ar: 'أبو إبراهيم', defaultPrices: false },
];

export const PROGRAMS: Program[] = [
  { id: 'atraf', en: 'Atraf', ar: 'اطراف' },
  { id: 'musayyab', en: 'Awlad Muslim (Musayyab)', ar: 'أولاد مسلم' },
  { id: 'najafDrop', en: 'Najaf or airport drop', ar: 'نزول نجف او مطار' },
  { id: 'najafReturn', en: 'Najaf airport return', ar: 'مرجع مطار النجف' },
  { id: 'ziyaratNajafAirport', en: 'Ziyarat + Najaf airport', ar: 'زيارة + مطار النجف' },
  { id: 'najafKufa', en: 'Najaf – Kufa', ar: 'نجف _ كوفه' },
  { id: 'baghdadAirport', en: 'Baghdad airport', ar: 'مطار بغداد' },
  { id: 'baghdadReturn', en: 'Baghdad airport return', ar: 'مرجع مطار بغداد' },
  { id: 'baghdadProgram', en: 'Baghdad program', ar: 'برنامج بغداد' },
  { id: 'safwan', en: 'Safwan', ar: 'سفان' },
  { id: 'najafCity', en: 'Najaf drop', ar: 'نزول نجف' },
  { id: 'najafCityReturn', en: 'Najaf drop, return', ar: 'نزول نجف مرجع' },
  { id: 'musayyabReturn', en: 'Musayyab, return', ar: 'مسيب مرجع' },
  { id: 'oldCemetery', en: 'Old cemetery', ar: 'مقبرة قديم' },
  { id: 'newCemetery', en: 'New cemetery', ar: 'مقبرة جديد' },
  { id: 'hurr', en: 'Al-Hurr only', ar: 'الحر فقط' },
  { id: 'internal', en: 'Internal transport', ar: 'النقل الداخلي' },
];

type PriceRow = Partial<Record<VehicleId, number>>;
const row = (bus: number, coaster28: number, coaster: number, hiace: number, staria: number, carnival: number, tucson: number, taxi?: number): PriceRow =>
  ({ bus, coaster28, coaster, hiace, staria, carnival, tucson, taxi });

/**
 * Haji Ammar's lists, thousands of IQD per vehicle. Taxi and carnival are from his taxi list (أسعار مواصلات التكسي) of
 * 24/12/2026, which has no Baghdad return or Safwan: those carnival fares are still the older list's.
 */
export const AMMAR_PRICES: Record<ProgramId, PriceRow> = {
  atraf: row(100, 60, 55, 50, 50, 30, 35, 25),
  musayyab: row(150, 85, 85, 70, 70, 30, 40, 25),
  najafDrop: row(220, 105, 100, 90, 85, 50, 55, 40),
  najafReturn: row(300, 155, 150, 130, 120, 75, 80, 65),
  ziyaratNajafAirport: row(250, 155, 150, 120, 115, 65, 75, 50),
  najafKufa: row(300, 150, 150, 130, 120, 75, 80, 65),
  baghdadAirport: { ...row(280, 160, 155, 130, 120, 70, 90, 65), bus55: 280, tahoe: 155 },
  baghdadReturn: row(400, 200, 195, 180, 165, 135, 110),
  baghdadProgram: row(300, 160, 150, 135, 130, 110, 115, 100),
  safwan: row(560, 390, 380, 350, 320, 300, 250),
  internal: row(100, 60, 60, 50, 50, 35, 35, 25),
  najafCity: row(220, 105, 100, 90, 85, 50, 55, 30),
  najafCityReturn: { carnival: 70, taxi: 60 },
  musayyabReturn: { carnival: 40, taxi: 35 },
  oldCemetery: { carnival: 15, taxi: 15 },
  newCemetery: { carnival: 25, taxi: 20 },
  hurr: { carnival: 20, taxi: 15 },
};

/** Trips before the taxi list keep the carnival fares they were booked at; taxis had no list price. */
const TAXI_LIST_FROM = '2026-12-24';
const OLD_CARNIVAL: Partial<Record<string, number>> = {
  atraf: 50, musayyab: 60, najafDrop: 75, najafReturn: 110, ziyaratNajafAirport: 110, najafKufa: 110,
  baghdadAirport: 110, baghdadReturn: 135, baghdadProgram: 125, safwan: 300, internal: 50,
};

/** Nida per vehicle, IQD. Buses and coasters are flat; other vehicles take a typed amount. */
export const NIDA: Partial<Record<VehicleId, number>> = { bus55: 200_000, bus: 200_000, coaster28: 180_000, coaster: 180_000 };

/** مع زيارة الامير (Najaf ziyarat on an airport run), USD per vehicle. Other vehicles take a typed amount. */
export const AMIR: Partial<Record<VehicleId, number>> = { bus55: 20, bus: 20, coaster28: 30, coaster: 30 };

export const vehicle = (id: string) => VEHICLES.find((v) => v.id === id) ?? VEHICLES.find((v) => v.id === 'coaster')!;
export const driver = (id: string) => DRIVERS.find((d) => d.id === id) ?? DRIVERS[0];
export const program = (id: string) => PROGRAMS.find((p) => p.id === id) ?? PROGRAMS[PROGRAMS.length - 1];

/** Price per vehicle in IQD from a (possibly edited) price table; null when the driver or vehicle has no list price. */
export function listPrice(table: Record<string, PriceRow>, drv: string, prog: string, veh: string, date: string): number | null {
  if (!driver(drv).defaultPrices) return null;
  const old = date < TAXI_LIST_FROM;
  const k = old && veh === 'taxi' ? null : old && veh === 'carnival' ? OLD_CARNIVAL[prog] : table[prog]?.[veh as VehicleId];
  return typeof k === 'number' && k > 0 ? k * 1000 : null;
}

export const isBigVehicle = (v: string) => v === 'bus55' || v === 'bus' || v === 'coaster' || v === 'coaster28';
