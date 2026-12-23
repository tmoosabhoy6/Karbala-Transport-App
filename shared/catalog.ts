/**
 * Vehicles, drivers, programs and Haji Ammar's price list (شركة الروضتين لنقل المسافرين, 2026).
 * Prices are per vehicle in thousands of IQD, exactly as printed on the list. Every other driver is priced by hand.
 */

export type VehicleId = 'bus' | 'coaster28' | 'coaster' | 'hiace' | 'staria' | 'carnival' | 'tucson' | 'taxi';
export type DriverId = 'faiz' | 'ammar' | 'abuali' | 'ayad' | 'safa' | 'sayyidmuhammad' | 'abuhassan' | 'abuibrahim';
export type ProgramId =
  | 'atraf' | 'musayyab' | 'najafDrop' | 'najafReturn' | 'ziyaratNajafAirport' | 'najafKufa'
  | 'baghdadAirport' | 'baghdadReturn' | 'baghdadProgram' | 'safwan' | 'internal';

export interface Vehicle { id: VehicleId; en: string; ar: string; seats: number; sheet: string }
export interface Driver { id: DriverId; en: string; ar: string; defaultPrices: boolean }
export interface Program { id: ProgramId; en: string; ar: string }

export const VEHICLES: Vehicle[] = [
  { id: 'bus', en: 'Bus', ar: 'باص', seats: 50, sheet: 'BUS' },
  { id: 'coaster28', en: 'Coaster 28', ar: 'كوستر ٢٨', seats: 28, sheet: 'COASTER 28' },
  { id: 'coaster', en: 'Coaster', ar: 'كوستر', seats: 21, sheet: 'COASTER' },
  { id: 'hiace', en: 'HiAce', ar: 'هايس', seats: 14, sheet: 'HIACE' },
  { id: 'staria', en: 'Staria', ar: 'استاركس', seats: 10, sheet: 'STARIA' },
  { id: 'carnival', en: 'Carnival', ar: 'كرنفال', seats: 6, sheet: 'CARNIVAL' },
  { id: 'tucson', en: 'Tucson', ar: 'توكسن', seats: 4, sheet: 'TUCSON' },
  { id: 'taxi', en: 'Taxi', ar: 'تاكسي', seats: 3, sheet: 'TAXI' },
];

// Full luggage on airport runs.
export const LUGGAGE: Record<VehicleId, number> = {
  bus: 50, coaster28: 18, coaster: 9, hiace: 7, staria: 5, carnival: 4, tucson: 3, taxi: 3,
};

export function airportVehicle(pax: number): VehicleId {
  // Taxi is the usual desk order for one or two. Its fare is entered by hand.
  if (pax === 1 || pax === 2) return 'taxi';
  return VEHICLES.findLast(v => v.id !== 'taxi' && LUGGAGE[v.id] >= pax)?.id ?? 'bus';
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
  { id: 'internal', en: 'Internal transport', ar: 'النقل الداخلي' },
];

type PriceRow = Partial<Record<VehicleId, number>>;
const row = (bus: number, coaster28: number, coaster: number, hiace: number, staria: number, carnival: number, tucson: number): PriceRow =>
  ({ bus, coaster28, coaster, hiace, staria, carnival, tucson });

/** Haji Ammar's list, thousands of IQD per vehicle. Taxi is not on it. */
export const AMMAR_PRICES: Record<ProgramId, PriceRow> = {
  atraf: row(100, 60, 55, 50, 50, 50, 35),
  musayyab: row(150, 85, 85, 70, 70, 60, 40),
  najafDrop: row(220, 105, 100, 90, 85, 75, 55),
  najafReturn: row(300, 155, 150, 130, 120, 110, 80),
  ziyaratNajafAirport: row(250, 155, 150, 120, 115, 110, 75),
  najafKufa: row(300, 150, 150, 130, 120, 110, 80),
  baghdadAirport: row(280, 160, 155, 130, 120, 110, 90),
  baghdadReturn: row(400, 200, 195, 180, 165, 135, 110),
  baghdadProgram: row(300, 160, 150, 135, 130, 125, 115),
  safwan: row(560, 390, 380, 350, 320, 300, 250),
  internal: row(100, 60, 60, 50, 50, 50, 35),
};

/** Nida per vehicle, IQD. Buses and coasters are flat; other vehicles take a typed amount. */
export const NIDA: Partial<Record<VehicleId, number>> = { bus: 200_000, coaster28: 180_000, coaster: 180_000 };

/** مع زيارة الامير (Najaf ziyarat on an airport run), USD per vehicle. Other vehicles take a typed amount. */
export const AMIR: Partial<Record<VehicleId, number>> = { bus: 20, coaster28: 30, coaster: 30 };

export const vehicle = (id: string) => VEHICLES.find((v) => v.id === id) ?? VEHICLES[2];
export const driver = (id: string) => DRIVERS.find((d) => d.id === id) ?? DRIVERS[0];
export const program = (id: string) => PROGRAMS.find((p) => p.id === id) ?? PROGRAMS[PROGRAMS.length - 1];

/** Price per vehicle in IQD from a (possibly edited) price table; null when the driver or vehicle has no list price. */
export function listPrice(table: Record<string, PriceRow>, drv: string, prog: string, veh: string): number | null {
  if (!driver(drv).defaultPrices) return null;
  const k = table[prog]?.[veh as VehicleId];
  return typeof k === 'number' && k > 0 ? k * 1000 : null;
}

export const isBigVehicle = (v: string) => v === 'bus' || v === 'coaster' || v === 'coaster28';
